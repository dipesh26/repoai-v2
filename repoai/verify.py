"""Claim checking. A claim is only shown to a user if it is verified against the repository facts.
Verified means: the named things exist in the code. It does not mean the description is correct."""
import os
import posixpath
import re

from .resolve import STDLIB

IDENT = re.compile(r"^[A-Za-z_$][\w$]*$")
PATHLIKE = re.compile(r"^[\w.@\-]+(?:/[\w.@\-]+)*/$|^[\w.@\-]+(?:/[\w.@\-]+)+$|^[\w\-]+\.[A-Za-z0-9]{1,5}$")
FILE_EXTS = {"py", "pyi", "js", "jsx", "mjs", "cjs", "ts", "tsx", "json", "md", "rst", "toml", "yml", "yaml", "txt", "cfg",
             "ini", "html", "css", "sql", "sh", "lock", "xml", "csv"}
COMMON_WORDS = {"None", "True", "False", "self", "cls", "null", "undefined", "true", "false", "this", "async", "await",
                "int", "str", "list", "dict", "bool", "float", "string", "number", "object", "array", "void", "any",
                "id", "url", "json", "api", "cli", "html", "css", "sql", "http", "https"}
KIND_CODES = {"function": "f", "class": "c", "method": "m", "interface": "i", "type": "t", "enum": "e"}
CODE_KINDS = {v: k for k, v in KIND_CODES.items()}


def normalize_path(p):
    if not isinstance(p, str):
        return ""
    p = p.strip().replace("\\", "/")
    while p.startswith("./"):
        p = p[2:]
    p = p.lstrip("/")
    return posixpath.normpath(p) if p else ""


def encode_symbol(sym):
    name = f"{sym.parent}.{sym.name}" if sym.parent else sym.name
    return f"{KIND_CODES.get(sym.kind, '?')}:{name}:{sym.line}"


class RepoIndex:
    """What the checker needs: file list, symbols per file, import edges, external packages per file."""

    def __init__(self, paths, symbols_by_path, edges, ext_by_path):
        self.paths = set(paths)
        self.symbols = symbols_by_path      # path -> list of (kind, qualified_name, line)
        self.edges = set(edges)             # (src_path, dst_path)
        self.ext = ext_by_path              # path -> set of package names
        self.dirs = set()
        for p in self.paths:
            parts = p.split("/")[:-1]
            for i in range(1, len(parts) + 1):
                self.dirs.add("/".join(parts[:i]))
        self._names = None

    @classmethod
    def from_facts(cls, paths, facts_by_path, edges, ext_by_file):
        syms = {p: [(s.kind, f"{s.parent}.{s.name}" if s.parent else s.name, s.line) for s in f.symbols]
                for p, f in facts_by_path.items() if f.symbols}
        return cls(paths, syms, edges, ext_by_file)

    def _name_sets(self):
        if self._names is None:
            base = {os.path.basename(p) for p in self.paths}
            stems = {os.path.splitext(b)[0] for b in base}
            symbols = {q.split(".")[-1] for items in self.symbols.values() for _, q, _ in items}
            packages = set().union(*self.ext.values()) if self.ext else set()
            dir_names = {d.split("/")[-1] for d in self.dirs}
            self._names = (base, stems, symbols, packages, dir_names)
        return self._names

    def path_or_dir_exists(self, p):
        n = normalize_path(p).rstrip("/")
        return bool(n) and (n in self.paths or n in self.dirs)

    def token_status(self, token):
        """Check a name an AI wrote in backticks. verified, rejected, or ignored (not a checkable name)."""
        t = token.strip().strip("\"'")
        if t.endswith("()"):
            t = t[:-2]
        if not t or len(t) > 120 or t in COMMON_WORDS:
            return "ignored"
        base, stems, symbols, packages, dir_names = self._name_sets()
        looks_like_file = "/" in t or t.rsplit(".", 1)[-1].lower() in FILE_EXTS
        if PATHLIKE.match(t) and looks_like_file:
            if self.path_or_dir_exists(t):
                return "verified"
            if "/" not in t and t in base:
                return "verified"
            return "rejected"
        parts = t.split(".")
        if all(IDENT.match(x) for x in parts):
            if len(parts) == 1:
                ok = t in symbols or t in stems or t in packages or t in STDLIB or t in dir_names
            else:
                ok = parts[-1] in symbols or parts[-1] in stems or parts[0] in packages or parts[0] in STDLIB
            return "verified" if ok else "rejected"
        return "ignored"

    def clean_text(self, text):
        """Drop every sentence that names something that does not exist. Returns (kept_text, stats)."""
        stats = {"names_verified": 0, "names_rejected": 0, "sentences_removed": 0}
        kept = []
        for sentence in re.split(r"(?<=[.!?])\s+", str(text or "").strip()):
            if not sentence:
                continue
            bad = False
            for tok in re.findall(r"`([^`\n]+)`", sentence):
                s = self.token_status(tok)
                if s == "verified":
                    stats["names_verified"] += 1
                elif s == "rejected":
                    stats["names_rejected"] += 1
                    bad = True
            if bad:
                stats["sentences_removed"] += 1
            else:
                kept.append(sentence)
        return " ".join(kept), stats

    @classmethod
    def from_result(cls, result):
        paths = result["paths"]
        syms = {}
        for idx, items in result.get("symbols", {}).items():
            out = []
            for s in items:
                code, name, line = s.split(":", 2)
                out.append((CODE_KINDS.get(code, "?"), name, int(line)))
            syms[paths[int(idx)]] = out
        edges = {(paths[s], paths[d]) for s, d in result.get("edges", [])}
        ext = {paths[int(i)]: set(v) for i, v in result.get("ext_by_file", {}).items()}
        return cls(paths, syms, edges, ext)


def verify_claim(claim, index):
    """Return (status, reason). status is verified, rejected or unchecked."""
    if not isinstance(claim, dict):
        return "unchecked", "claim is not an object"
    t = claim.get("type")
    if t == "file_exists":
        path = normalize_path(claim.get("path"))
        if path in index.paths:
            return "verified", "file is in the git file list"
        return "rejected", "no such file in the repository"
    if t == "symbol_exists":
        path = normalize_path(claim.get("path"))
        name = claim.get("name")
        if path not in index.paths:
            return "rejected", "no such file in the repository"
        if not isinstance(name, str) or not name:
            return "unchecked", "missing symbol name"
        kind = claim.get("kind")
        for k, qname, _ in index.symbols.get(path, []):
            if (qname == name or qname.split(".")[-1] == name) and (not kind or kind == k):
                return "verified", f"{k} found in the file"
        return "rejected", "no such function, class or method in that file"
    if t == "dir_exists":
        path = normalize_path(claim.get("path")).rstrip("/")
        if path in index.dirs:
            return "verified", "folder has files in the git file list"
        return "rejected", "no such folder in the repository"
    if t == "imports":
        src = normalize_path(claim.get("src"))
        target = claim.get("target")
        if src not in index.paths:
            return "rejected", "source file does not exist"
        if not isinstance(target, str) or not target:
            return "unchecked", "missing import target"
        tpath = normalize_path(target)
        if tpath in index.paths:
            if (src, tpath) in index.edges:
                return "verified", "import found"
            return "rejected", "that file does not import the target"
        if target in index.ext.get(src, set()):
            return "verified", "external package import found"
        return "rejected", "no such import found in that file"
    return "unchecked", "unknown claim type"


def verify_all(claims, index):
    out = []
    for c in claims:
        status, reason = verify_claim(c, index)
        out.append({"claim": c, "status": status, "reason": reason})
    return out
