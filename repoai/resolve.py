"""Turn raw import statements into edges between files of the repository.
The git file list is the authority for which files exist."""
import posixpath
import sys
from collections import Counter, defaultdict

JS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".json"]
JS_SWAP = {".js": [".ts", ".tsx"], ".jsx": [".tsx"], ".mjs": [".mts"], ".cjs": [".cts"]}
NODE_BUILTINS = {
    "assert", "async_hooks", "buffer", "child_process", "cluster", "console", "constants", "crypto", "dgram",
    "dns", "domain", "events", "fs", "http", "http2", "https", "inspector", "module", "net", "os", "path",
    "perf_hooks", "process", "punycode", "querystring", "readline", "repl", "stream", "string_decoder",
    "timers", "tls", "tty", "url", "util", "v8", "vm", "worker_threads", "zlib",
}
STDLIB = set(getattr(sys, "stdlib_module_names", ()))


class PathIndex:
    def __init__(self, paths):
        self.paths = paths
        self.set = set(paths)
        self.top_dirs = {p.split("/", 1)[0] for p in paths if "/" in p}
        self.py_modules = defaultdict(list)
        self.internal_tops = set()
        self._build_python()

    def _register(self, dotted, path):
        if dotted and path not in self.py_modules[dotted]:
            self.py_modules[dotted].append(path)
            self.internal_tops.add(dotted.split(".")[0])

    def _build_python(self):
        for p in self.paths:
            if not p.endswith(".py"):
                continue
            parts = p[:-3].split("/")
            is_init = parts[-1] == "__init__"
            k = len(parts) - 1
            while k > 0 and "/".join(parts[:k]) + "/__init__.py" in self.set:
                k -= 1
            rules = [parts[k:], parts]
            if "src" in parts[:-1]:
                j = len(parts) - 2 - parts[:-1][::-1].index("src")
                rules.append(parts[j + 1:])
            for rule in rules:
                chunk = rule[:-1] if is_init else rule
                self._register(".".join(chunk), p)

    # ------------------------------------------------------------ python
    def _py_path(self, target):
        for cand in (target + ".py", posixpath.join(target, "__init__.py")):
            if cand in self.set:
                return cand
        return None

    @staticmethod
    def _pick(cands, src):
        def score(c):
            a, b = c.split("/"), src.split("/")
            common = 0
            for x, y in zip(a, b):
                if x != y:
                    break
                common += 1
            return (-common, len(c))
        return sorted(cands, key=score)[0]

    def resolve_python(self, src, ref):
        """Return a list of ("internal", path) / ("external", name) / ("stdlib", name) / ("unresolved", reason)."""
        if ref.level > 0:
            base = posixpath.dirname(src)
            for _ in range(ref.level - 1):
                base = posixpath.dirname(base)
            out = []
            if ref.module:
                target = posixpath.join(base, ref.module.replace(".", "/"))
                hit = self._py_path(target)
                if not hit:
                    return [("unresolved", "relative import not found")]
                subs = [s for s in (self._py_path(posixpath.join(target, n)) for n in ref.names) if s]
                out = subs or [hit]
            else:
                out = [s for s in (self._py_path(posixpath.join(base, n)) for n in ref.names) if s]
                init = posixpath.join(base, "__init__.py")
                if not out and init in self.set:
                    out = [init]
            return [("internal", o) for o in out if o != src] or [("unresolved", "relative import not found")]
        mod = ref.module
        targets = []
        for n in ref.names:
            hit = self.py_modules.get(f"{mod}.{n}")
            if hit:
                targets.append(self._pick(hit, src))
        if not targets:
            parts = mod.split(".")
            for i in range(len(parts), 0, -1):
                hit = self.py_modules.get(".".join(parts[:i]))
                if hit:
                    targets.append(self._pick(hit, src))
                    break
        targets = [t for t in dict.fromkeys(targets) if t != src]
        if targets:
            return [("internal", t) for t in targets]
        top = mod.split(".")[0]
        if top in STDLIB:
            return [("stdlib", top)]
        if top in self.internal_tops:
            return [("unresolved", "internal module not found in file list")]
        return [("external", top)]

    # ------------------------------------------------------------ javascript and typescript
    def resolve_js(self, src, spec):
        if spec.startswith("."):
            base = posixpath.normpath(posixpath.join(posixpath.dirname(src), spec))
            if base.startswith(".."):
                return [("unresolved", "path leaves the repository")]
            cands = [base] + [base + e for e in JS_EXTS] + [posixpath.join(base, "index" + e) for e in JS_EXTS]
            ext = posixpath.splitext(base)[1]
            for alt in JS_SWAP.get(ext, []):
                cands.append(base[: -len(ext)] + alt)
            for c in cands:
                if c in self.set:
                    return [("internal", c)] if c != src else []
            return [("unresolved", "relative import not found")]
        if spec.startswith("node:"):
            return [("stdlib", spec[5:].split("/")[0])]
        first = spec.split("/")[0]
        if spec.startswith(("@/", "~/", "#", "/")):
            return [("unresolved", "path alias (needs tsconfig)")]
        if first in NODE_BUILTINS:
            return [("stdlib", first)]
        if first in self.top_dirs and not spec.startswith("@"):
            return [("unresolved", "path alias (needs tsconfig)")]
        name = "/".join(spec.split("/")[:2]) if spec.startswith("@") else first
        return [("external", name)]


def link(index, facts_by_path, lang_by_path):
    """Return edges (set of (src, dst) paths), externals per file, and counters."""
    edges, ext_by_file = set(), defaultdict(set)
    externals, stdlib, unresolved = Counter(), Counter(), Counter()
    for src, facts in facts_by_path.items():
        lang = lang_by_path[src]
        seen_ext, seen_std = set(), set()
        for ref in facts.imports:
            results = index.resolve_python(src, ref) if lang == "python" else index.resolve_js(src, ref.module)
            for kind, value in results:
                if kind == "internal":
                    edges.add((src, value))
                elif kind == "external":
                    seen_ext.add(value)
                elif kind == "stdlib":
                    seen_std.add(value)
                else:
                    unresolved[value] += 1
        for name in seen_ext:
            externals[name] += 1
            ext_by_file[src].add(name)
        for name in seen_std:
            stdlib[name] += 1
    return edges, ext_by_file, externals, stdlib, unresolved
