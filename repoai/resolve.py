"""Turn raw import statements into edges between files of the repository.
The git file list is the authority for which files exist."""
import json
import posixpath
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from .jsconfig import build_tsconfigs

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
    def __init__(self, paths, config=None, sizes=None):
        """config: {repo path: text} for tsconfig.json, jsconfig.json and package.json files (optional)."""
        self.paths = paths
        self.set = set(paths)
        self.top_dirs = {p.split("/", 1)[0] for p in paths if "/" in p}
        self.py_modules = defaultdict(list)
        self.internal_tops = set()
        self._build_python()
        config = config or {}
        self._build_go(config, sizes or {})
        self.tsconfigs = build_tsconfigs(config)
        self._cfg_cache = {}
        self.workspaces, self.pkg_entries = {}, {}
        for p, text in config.items():
            if posixpath.basename(p) != "package.json" or "node_modules/" in p:
                continue
            try:
                obj = json.loads(text)
            except ValueError:
                continue
            name = obj.get("name") if isinstance(obj, dict) else None
            if isinstance(name, str) and name and name not in self.workspaces:
                self.workspaces[name] = posixpath.dirname(p)
                self.pkg_entries[name] = [obj[k] for k in ("source", "module", "main", "types") if isinstance(obj.get(k), str)]

    # ------------------------------------------------------------ go
    def _build_go(self, config, sizes):
        """A Go import names a package (a folder). Each edge points to one main file of that folder."""
        self.go_modules, self.go_dirs, self.go_sizes = {}, defaultdict(list), sizes
        for p in self.paths:
            if p.endswith(".go") and not p.endswith("_test.go"):
                self.go_dirs[posixpath.dirname(p)].append(p)
        mods = sorted((p for p in config if posixpath.basename(p) == "go.mod" and "vendor/" not in p),
                      key=lambda p: (p.count("/"), p))
        for p in mods:
            m = re.search(r'^module\s+"?([^\s"]+)', config[p], re.M)
            if m:
                self.go_modules.setdefault(m.group(1), posixpath.dirname(p))
        for p in mods:          # replace directives that point to a folder in this repository
            for name, target in re.findall(r"^\s*(?:replace\s+)?([\w./~-]+)(?:\s+v[\w.+-]+)?\s+=>\s+(\.{1,2}/\S*)", config[p], re.M):
                d = posixpath.normpath(posixpath.join(posixpath.dirname(p), target))
                if not d.startswith(".."):
                    self.go_modules.setdefault(name, "" if d == "." else d)

    def _go_main_file(self, directory):
        files = self.go_dirs.get(directory)
        if not files:
            return None
        base = posixpath.basename(directory)
        for name in (base + ".go", "types.go"):
            if posixpath.join(directory, name) in files:
                return posixpath.join(directory, name)

        def plain(p):
            n = posixpath.basename(p)
            return not (n == "doc.go" or n.startswith("zz_") or n.endswith((".pb.go", "_generated.go")))

        return sorted([p for p in files if plain(p)] or files, key=lambda p: (-self.go_sizes.get(p, 0), p))[0]

    def resolve_go(self, src, spec):
        if spec == "C":
            return []
        for name in sorted(self.go_modules, key=len, reverse=True):
            if spec == name or spec.startswith(name + "/"):
                directory = posixpath.join(self.go_modules[name], spec[len(name):].lstrip("/")).rstrip("/")
                hit = self._go_main_file(directory)
                if hit:
                    return [("internal", hit)] if hit != src else []
                return [("unresolved", "go package not found in file list")]
        parts = spec.split("/")
        if "." not in parts[0]:
            return [("stdlib", parts[0])]
        return [("external", "/".join(parts[:3 if parts[0] in ("github.com", "gitlab.com", "bitbucket.org", "golang.org") else 2]))]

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
    def _find_js(self, base):
        base = posixpath.normpath(base)
        if base.startswith("..") or base == ".":
            return None
        cands = [base] + [base + e for e in JS_EXTS] + [posixpath.join(base, "index" + e) for e in JS_EXTS]
        ext = posixpath.splitext(base)[1]
        for alt in JS_SWAP.get(ext, []):
            cands.append(base[: -len(ext)] + alt)
        for c in cands:
            if c in self.set:
                return c
        return None

    def _nearest_cfg(self, directory):
        if directory in self._cfg_cache:
            return self._cfg_cache[directory]
        d, found = directory, None
        while True:
            if d in self.tsconfigs:
                found = self.tsconfigs[d]
                break
            if not d:
                break
            d = posixpath.dirname(d)
        self._cfg_cache[directory] = found
        return found

    def _alias(self, src, spec):
        cfg = self._nearest_cfg(posixpath.dirname(src))
        if cfg is None:
            return None
        for pattern, targets in cfg.paths.items():
            if "*" in pattern:
                pre, post = pattern.split("*", 1)
                if spec.startswith(pre) and spec.endswith(post) and len(spec) >= len(pre) + len(post):
                    mid = spec[len(pre): len(spec) - len(post)]
                    for t in targets:
                        hit = self._find_js(t.replace("*", mid, 1))
                        if hit:
                            return hit
            elif spec == pattern:
                for t in targets:
                    hit = self._find_js(t)
                    if hit:
                        return hit
        if cfg.base_url is not None:
            return self._find_js(posixpath.join(cfg.base_url, spec))
        return None

    def _workspace(self, spec):
        parts = spec.split("/")
        name = "/".join(parts[:2]) if spec.startswith("@") else parts[0]
        if name not in self.workspaces:
            return None
        d, sub = self.workspaces[name], spec[len(name):].lstrip("/")
        if sub:
            for base in (posixpath.join(d, sub), posixpath.join(d, "src", sub)):
                hit = self._find_js(base)
                if hit:
                    return hit
        else:
            for entry in self.pkg_entries.get(name, []):
                hit = self._find_js(posixpath.join(d, entry))
                if hit:
                    return hit
            for rel in ("src/index", "index", "lib/index", "src/main"):
                hit = self._find_js(posixpath.join(d, rel))
                if hit:
                    return hit
        pj = posixpath.join(d, "package.json")
        return pj if pj in self.set else None

    def resolve_js(self, src, spec):
        if spec.startswith("."):
            base = posixpath.normpath(posixpath.join(posixpath.dirname(src), spec))
            if base.startswith(".."):
                return [("unresolved", "path leaves the repository")]
            hit = self._find_js(base)
            if hit:
                return [("internal", hit)] if hit != src else []
            return [("unresolved", "relative import not found")]
        if spec.startswith("node:"):
            return [("stdlib", spec[5:].split("/")[0])]
        first = spec.split("/")[0]
        hit = self._alias(src, spec) or self._workspace(spec)
        if hit:
            return [("internal", hit)] if hit != src else []
        if spec.startswith(("@/", "~/", "#", "/")):
            return [("unresolved", "path alias (needs tsconfig)")]
        if first in NODE_BUILTINS:
            return [("stdlib", first)]
        if first in self.top_dirs and not spec.startswith("@"):
            return [("unresolved", "path alias (needs tsconfig)")]
        name = "/".join(spec.split("/")[:2]) if spec.startswith("@") else first
        return [("external", name)]


@dataclass
class LinkResult:
    edges: set = field(default_factory=set)
    ext_by_file: dict = field(default_factory=lambda: defaultdict(set))
    externals: Counter = field(default_factory=Counter)
    stdlib: Counter = field(default_factory=Counter)
    unresolved: Counter = field(default_factory=Counter)
    broken: dict = field(default_factory=lambda: defaultdict(list))      # path -> [(line, specifier)]


def link(index, facts_by_path, lang_by_path):
    """Return edges (set of (src, dst) paths), externals per file, and counters."""
    r = link_detailed(index, facts_by_path, lang_by_path)
    return r.edges, r.ext_by_file, r.externals, r.stdlib, r.unresolved


def link_detailed(index, facts_by_path, lang_by_path):
    res = LinkResult()
    edges, ext_by_file, externals, stdlib, unresolved = res.edges, res.ext_by_file, res.externals, res.stdlib, res.unresolved
    for src, facts in facts_by_path.items():
        lang = lang_by_path[src]
        seen_ext, seen_std = set(), set()
        for ref in facts.imports:
            if lang == "python":
                results = index.resolve_python(src, ref)
            elif lang == "go":
                results = index.resolve_go(src, ref.module)
            else:
                results = index.resolve_js(src, ref.module)
            for kind, value in results:
                if kind == "internal":
                    edges.add((src, value))
                elif kind == "external":
                    seen_ext.add(value)
                elif kind == "stdlib":
                    seen_std.add(value)
                else:
                    unresolved[value] += 1
                    if value == "relative import not found":
                        res.broken[src].append((ref.line, ("." * ref.level + ref.module) if lang == "python" else ref.module))
        for name in seen_ext:
            externals[name] += 1
            ext_by_file[src].add(name)
        for name in seen_std:
            stdlib[name] += 1
    return res
