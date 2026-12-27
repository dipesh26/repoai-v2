"""Tech debt checks that need the whole repository: import loops, broken imports, file-list facts.
Output items use the frontend's TechDebtItem shape."""
import os
import posixpath
from collections import defaultdict

from .config import LANG_BY_EXT, OTHER_LANGS
from .jsconfig import parse_jsonc

LOCKFILES = {"package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock"}
TEST_MARKERS = (".test.", ".spec.", "__tests__/", "/tests/", "/test/", "src/test/")
SKIP_DIRS = ("node_modules/", "dist/", "build/", "vendor/", ".min.")


def strongly_connected(nodes, adj):
    """Iterative Tarjan. Returns components with more than one node."""
    index, low, on, stack, out, counter = {}, {}, set(), [], [], [0]
    for root in nodes:
        if root in index:
            continue
        work = [(root, iter(adj.get(root, ())))]
        index[root] = low[root] = counter[0]
        counter[0] += 1
        stack.append(root)
        on.add(root)
        while work:
            v, it = work[-1]
            advanced = False
            for w in it:
                if w not in index:
                    index[w] = low[w] = counter[0]
                    counter[0] += 1
                    stack.append(w)
                    on.add(w)
                    work.append((w, iter(adj.get(w, ()))))
                    advanced = True
                    break
                if w in on:
                    low[v] = min(low[v], index[w])
            if advanced:
                continue
            work.pop()
            if work:
                low[work[-1][0]] = min(low[work[-1][0]], low[v])
            if low[v] == index[v]:
                comp = []
                while True:
                    w = stack.pop()
                    on.discard(w)
                    comp.append(w)
                    if w == v:
                        break
                if len(comp) > 1:
                    out.append(sorted(comp))
    return out


def build_items(paths, sizes, edges, broken, config_text, partial=False):
    """Return (items, checks). edges: set of (src_path, dst_path). broken: {path: [(line, spec)]}."""
    items, checks = [], []
    scope = " This is based on the files that were read, which is not the whole repository." if partial else ""

    # 1. circular imports
    checks.append("Circular imports")
    adj = defaultdict(list)
    nodes = set()
    for s, d in edges:
        adj[s].append(d)
        nodes.update((s, d))
    loops = sorted(strongly_connected(sorted(nodes), adj), key=lambda c: (-len(c), c[0]))
    if loops:
        affected = []
        for comp in loops[:3]:
            for p in comp[:4]:
                affected.append({"path": p, "detail": f"in an import loop of {len(comp)} files"})
        items.append({"id": "td-circular", "severity": "warning",
                      "title": f"{len(loops)} circular import group{'s' if len(loops) != 1 else ''}",
                      "description": f"Files that import each other in a loop, largest group {len(loops[0])} files. "
                                     "Loops make code harder to test and can cause load-order bugs." + scope,
                      "file": loops[0][0], "affectedFiles": affected})

    # 2. broken relative imports
    checks.append("Broken relative imports")
    flat = [(p, ln, spec) for p, lst in sorted(broken.items()) for ln, spec in lst]
    if flat:
        items.append({"id": "td-broken-imports", "severity": "warning",
                      "title": f"{len(flat)} relative import{'s' if len(flat) != 1 else ''} that point to missing files",
                      "description": "The imported file is not in the repository. It may be generated at build time." + scope,
                      "file": flat[0][0],
                      "affectedFiles": [{"path": p, "line": ln, "detail": f"imports '{spec}'"} for p, ln, spec in flat[:20]]})

    # 3. missing lockfile
    checks.append("Missing lockfile")
    root = {p for p in paths if "/" not in p}
    if "package.json" in root and not (root & LOCKFILES):
        items.append({"id": "td-lockfile", "severity": "warning", "title": "No lockfile for package.json",
                      "description": "Without a lockfile, installs can pick different versions on different machines.",
                      "file": "package.json"})

    # 4. oversized source files
    checks.append("Oversized source files")
    code_ext = set(LANG_BY_EXT) | set(OTHER_LANGS)
    big = sorted(((sizes.get(p, 0), p) for p in paths
                  if os.path.splitext(p)[1].lower() in code_ext and sizes.get(p, 0) > 100 * 1024
                  and not any(m in p for m in SKIP_DIRS)), reverse=True)
    if big:
        items.append({"id": "td-oversized", "severity": "info",
                      "title": f"{len(big)} source file{'s' if len(big) != 1 else ''} over 100 KB",
                      "description": "Very large files are hard to read and review. Consider splitting them.",
                      "file": big[0][1],
                      "affectedFiles": [{"path": p, "size": s} for s, p in big[:10]]})

    # 5. missing tests
    checks.append("Missing automated tests")
    has_tests = any(any(m in "/" + p for m in TEST_MARKERS) or os.path.basename(p).startswith("test_")
                    or p.endswith(("_test.py", "_test.go")) for p in paths)
    if not has_tests and any(os.path.splitext(p)[1].lower() in code_ext for p in paths):
        items.append({"id": "td-no-tests", "severity": "warning", "title": "No automated tests found",
                      "description": "No test files or test folders were found in the repository."})

    # 6. TypeScript strict mode
    checks.append("TypeScript strict mode")
    text = config_text.get("tsconfig.json")
    if text:
        obj = parse_jsonc(text) or {}
        opts = obj.get("compilerOptions") if isinstance(obj.get("compilerOptions"), dict) else {}
        if opts.get("strict") is False:
            items.append({"id": "td-strict", "severity": "info", "title": "TypeScript strict mode is off",
                          "description": 'tsconfig.json sets "strict": false, so many type errors go unnoticed.',
                          "file": "tsconfig.json"})
    return items, checks


def to_markdown(items):
    if not items:
        return "No technical debt issues detected."
    lines = []
    for it in items:
        lines.append(f"- **{it['title']}** ({it['severity']}): {it['description']}")
    return "\n".join(lines)
