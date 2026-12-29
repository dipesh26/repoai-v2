"""Code search for chat: rank files by path and by the functions and classes they define, then follow imports.

The index is built from the analysis (names and import links only, no file contents). File contents are
searched afterwards, inside the files this picks.
"""
import math
import posixpath
import re

from .config import LOW_PRIORITY_DIRS

NAMES_PER_FILE = 40
LINKS_PER_FILE = 15


def build_index(facts, edges):
    links = {}
    for source, target in edges:
        links.setdefault(source, []).append(target)
    return {"s": {p: list(dict.fromkeys(s.name for s in f.symbols))[:NAMES_PER_FILE] for p, f in facts.items() if f.symbols},
            "e": {p: sorted(set(v))[:LINKS_PER_FILE] for p, v in links.items()}}


def words_of(name):
    """loginUser, login_user and LoginUser all hold the words login and user."""
    return [w.lower() for w in re.findall(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+", name)]


def _low_priority(path):
    return any(d in LOW_PRIORITY_DIRS or d == "vendor" for d in path.split("/")[:-1])


def symbol_scores(index, terms):
    """{path: score}. A word that few files use counts for more than one found everywhere."""
    names = (index or {}).get("s") or {}
    if not names:
        return {}
    hits = {}                                   # term -> {path: strength}
    wanted = set(terms)
    for path, symbols in names.items():
        for name in symbols:
            low, parts = name.lower(), None
            for t in wanted:
                if low == t:
                    strength = 30
                elif len(t) > 3 and t in low:
                    parts = parts if parts is not None else words_of(name)
                    strength = 8 if any(w.startswith(t) for w in parts) else 3
                else:
                    continue
                found = hits.setdefault(t, {})
                found[path] = max(found.get(path, 0), strength)
    scores = {}
    for found in hits.values():
        rare = math.log(1 + len(names) / len(found))
        for path, strength in found.items():
            scores[path] = scores.get(path, 0) + strength * rare / (4 if _low_priority(path) else 2 if "debug" in path.lower() or "legacy" in path.lower() else 1)
    return scores


def neighbours(index, paths, limit=2):
    """Files the best matches import, then files that import them."""
    links = (index or {}).get("e") or {}
    out = [t for p in paths for t in links.get(p, [])[:limit]]
    out += [s for s, targets in links.items() if any(p in targets for p in paths) and not _low_priority(s)][:limit]
    return [p for p in dict.fromkeys(out) if p not in paths and posixpath.basename(p) != "__init__.py"]
