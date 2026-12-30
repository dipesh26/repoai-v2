"""Summary and README draft for a local folder, from the file names and a few files the browser sends.

The contents are used for this answer only: nothing is cached, stored or logged.
"""
import posixpath
from collections import Counter

from . import readme
from .ai import summary
from .chat import may_send
from .config import ENTRY_NAMES, LANG_BY_EXT, OTHER_LANGS

SKIP_DIRS = {"node_modules", ".git", "dist", "build", "vendor", "__pycache__", ".venv"}


def _strip_wrapper(paths):
    """A folder picked one level too high has everything under one directory: drop it."""
    tops = {p.split("/")[0] for p in paths}
    if len(tops) == 1 and all("/" in p for p in paths):
        return len(next(iter(tops))) + 1
    return 0


def build(name, paths, files, extractor, router):
    """files: {path: content}. Returns {"summary": [...], "readme": str} or raises."""
    paths = [p for p in dict.fromkeys(paths + list(files)) if not SKIP_DIRS & set(p.split("/")[:-1])]
    cut = _strip_wrapper(paths)
    paths = [p[cut:] for p in paths]
    files = {p[cut:]: c for p, c in files.items() if p[cut:] in set(paths) and c.strip() and may_send(p, c)}
    if not files:
        raise ValueError("no usable files")
    names = {**OTHER_LANGS, **{".py": "Python", ".js": "JavaScript", ".jsx": "JavaScript", ".ts": "TypeScript",
                               ".tsx": "TypeScript", ".go": "Go", ".mjs": "JavaScript", ".cjs": "JavaScript"}}
    langs = Counter(names[e] for p in paths if (e := posixpath.splitext(p)[1].lower()) in names)
    total = sum(langs.values()) or 1
    folders = Counter(p.split("/")[0] for p in paths if "/" in p)
    facts = {p: extractor.extract(LANG_BY_EXT[e], files[p].encode())
             for p in files if (e := posixpath.splitext(p)[1].lower()) in LANG_BY_EXT}
    repo_obj = {"topFolders": [{"name": n, "fileCount": c} for n, c in folders.most_common(8)],
                "languageBreakdown": [{"language": n, "share": round(100 * c / total)} for n, c in langs.most_common(5)]}
    ordered = sorted(facts, key=lambda p: (posixpath.basename(p).lower() not in ENTRY_NAMES, p.count("/"), p))
    ctx = {"repo": name, "paths": paths, "read": lambda p: files.get(p, "").encode() or None, "facts": facts,
           "external": {}, "key_files": [{"path": p} for p in ordered]}
    sections, _ = summary.write(router, repo_obj, ctx)
    own = next((p for p in sorted(files) if "/" not in p and p.lower().startswith("readme")), None)
    has_own = any("/" not in p and p.lower().startswith("readme") for p in paths)
    # offer the draft when there is no README, or the one sent is very short
    return {"summary": sections, "readme": readme.build(name, sections, paths, ctx["read"]),
            "readmeIsShort": not has_own or (own is not None and readme.is_short(files[own]))}
