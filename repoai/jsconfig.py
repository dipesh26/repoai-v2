"""Read tsconfig.json and jsconfig.json (comments allowed) so path aliases like `@/components/x` can be resolved."""
import json
import posixpath
import re


def strip_jsonc(text):
    """Remove // and /* */ comments (outside strings) and trailing commas."""
    out, i, n, in_str = [], 0, len(text), False
    while i < n:
        c = text[i]
        if in_str:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 1
            elif c == '"':
                in_str = False
        elif c == '"':
            in_str = True
            out.append(c)
        elif c == "/" and i + 1 < n and text[i + 1] == "/":
            while i < n and text[i] != "\n":
                i += 1
            continue
        elif c == "/" and i + 1 < n and text[i + 1] == "*":
            i += 2
            while i + 1 < n and not (text[i] == "*" and text[i + 1] == "/"):
                i += 1
            i += 1
        else:
            out.append(c)
        i += 1
    return re.sub(r",(\s*[}\]])", r"\1", "".join(out))


def parse_jsonc(text):
    try:
        obj = json.loads(strip_jsonc(text.lstrip("\ufeff")))
    except (ValueError, TypeError):
        return None
    return obj if isinstance(obj, dict) else None


class TsConfig:
    def __init__(self, directory, base_url=None, paths=None):
        self.dir = directory
        self.base_url = base_url          # repo-relative directory or None
        self.paths = paths or {}          # pattern -> list of repo-relative target templates


def _norm(p):
    p = posixpath.normpath(p)
    return "" if p == "." else p


def _load(path, texts, depth=0):
    """Return (base_url, paths) for one config file, following relative `extends`."""
    obj = parse_jsonc(texts.get(path, ""))
    if obj is None:
        return None, {}
    directory = posixpath.dirname(path)
    base_url, paths = None, {}
    ext = obj.get("extends")
    for parent in ([ext] if isinstance(ext, str) else ext if isinstance(ext, list) else []):
        if depth < 3 and isinstance(parent, str) and parent.startswith("."):
            cand = _norm(posixpath.join(directory, parent))
            for c in (cand, cand + ".json"):
                if c in texts:
                    pb, pp = _load(c, texts, depth + 1)
                    base_url = pb if pb is not None else base_url
                    paths = pp or paths
                    break
    opts = obj.get("compilerOptions") if isinstance(obj.get("compilerOptions"), dict) else {}
    if isinstance(opts.get("baseUrl"), str):
        base_url = _norm(posixpath.join(directory, opts["baseUrl"]))
    if isinstance(opts.get("paths"), dict):
        root = base_url if base_url is not None else directory
        paths = {pat: [_norm(posixpath.join(root, t)) for t in targets if isinstance(t, str)]
                 for pat, targets in opts["paths"].items() if isinstance(targets, list)}
    return base_url, paths


def build_tsconfigs(texts):
    """texts: {repo path: file text}. Returns {directory: TsConfig} for every tsconfig.json or jsconfig.json."""
    out = {}
    for path in sorted(texts):
        name = posixpath.basename(path)
        if name not in ("tsconfig.json", "jsconfig.json"):
            continue
        d = posixpath.dirname(path)
        if d in out and name == "jsconfig.json":
            continue
        base_url, paths = _load(path, texts)
        out[d] = TsConfig(d, base_url, paths)
    return out
