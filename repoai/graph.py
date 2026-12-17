"""Summaries computed from the facts: key files, languages, directories."""
import math
import os
from collections import Counter

from .config import ENTRY_NAMES, KEY_FILES, LANG_BY_EXT, LOW_PRIORITY_DIRS, MANIFESTS, OTHER_LANGS


def readme_present(paths):
    return any("/" not in p and p.lower().startswith("readme") for p in paths)


def rank_key_files(paths, edges, limit=KEY_FILES):
    indeg = Counter(dst for _, dst in edges)
    scored = []
    for p in paths:
        base = os.path.basename(p).lower()
        depth = p.count("/")
        reasons, score = [], 0.0
        if base in MANIFESTS and depth <= 1:
            score += 100 if depth == 0 else 40
            reasons.append("manifest or project file")
        if base in ENTRY_NAMES:
            score += 40
            reasons.append("entry-point name")
        n = indeg.get(p, 0)
        if n:
            score += min(60.0, 10 * math.log2(1 + n))
            reasons.append(f"imported by {n} file" + ("s" if n != 1 else ""))
        if score <= 0:
            continue
        parts = p.split("/")[:-1]
        if any(d in LOW_PRIORITY_DIRS for d in parts):
            score -= 30
            reasons.append("in a tests, docs or examples folder")
        score -= depth * 2
        scored.append((score, p, reasons))
    scored.sort(key=lambda t: (-t[0], t[1]))
    return [{"path": p, "score": round(s, 1), "reasons": r} for s, p, r in scored[:limit]]


def language_counts(paths):
    counts = Counter()
    for p in paths:
        lang = LANG_BY_EXT.get(os.path.splitext(p)[1].lower())
        if lang:
            counts[lang] += 1
    return dict(counts)


def top_dirs(paths, limit=15):
    counts = Counter(p.split("/", 1)[0] for p in paths if "/" in p)
    return [[name, n] for name, n in counts.most_common(limit)]


def unsupported_counts(paths):
    """Files in code languages RepoAI does not read yet, by language name, largest first."""
    counts = Counter()
    for p in paths:
        name = OTHER_LANGS.get(os.path.splitext(p)[1].lower())
        if name:
            counts[name] += 1
    return dict(counts.most_common())
