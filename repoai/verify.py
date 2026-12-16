"""Claim checking. A claim is only shown to a user if it is verified against the repository facts.
Verified means: the named things exist in the code. It does not mean the description is correct."""
import posixpath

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
