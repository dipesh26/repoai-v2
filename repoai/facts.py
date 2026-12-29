"""Facts for the quick questions, taken from the saved analysis of the same commit.

The model is given what the app itself computed (summary, code map links, tech debt findings, dependencies),
so an answer to a chip can be checked against the tabs.
"""
import posixpath
import re

from .config import LANG_BY_EXT, LOW_PRIORITY_DIRS

INTENTS = [("improve", r"\b(improve|improvements?|refactor|better code)\b"),
           ("issues", r"\b(tech(nical)? debt|issues?|problems?|code smells?)\b"),
           ("dependencies", r"\b(dependenc\w+|libraries|library|packages?)\b"),
           ("architecture", r"\b(architecture|overview|structured?|organi[sz]ed)\b")]
MANIFESTS = ("package.json", "go.mod", "requirements.txt", "pyproject.toml", "pom.xml")
MAX_CHARS = 6000


def intent(message):
    """Which quick question this is, typed or clicked. Short questions only: longer ones are searched."""
    if len(message.split()) > 8:
        return None
    return next((name for name, rx in INTENTS if re.search(rx, message, re.I)), None)


def _main_code(path):
    return (posixpath.splitext(path)[1].lower() in LANG_BY_EXT
            and not any(d in LOW_PRIORITY_DIRS or d == "vendor" for d in path.split("/")[:-1]))


def build(kind, entry, attached=None):
    """Return (facts text, files worth reading). Empty when nothing was saved for this commit."""
    repo = (entry or {}).get("repo") or {}
    if not kind or not repo:
        return "", []
    out, focus = [], []
    findings = repo.get("techDebtItems") or []
    packages = repo.get("mainPackages") or []
    start = [s["path"] for s in repo.get("startHere") or []]
    if kind == "architecture":
        for s in (entry.get("insights") or {}).get("summary") or []:
            if s["title"] in ("What it is", "How it works", "How it is organised"):
                out.append(f"{s['title']}: " + " ".join(s["items"]))
        out.append("Top folders: " + ", ".join(f"{f['name']} ({f['fileCount']} files)" for f in repo.get("topFolders") or []))
        links = (repo.get("graphData") or {}).get("links") or []
        out.append("Import links between key files (from the Code Map):\n"
                   + "\n".join(f"- {x['source']} imports {x['target']}" for x in links[:25]))
        focus = [p for p in start if _main_code(p)]
    elif kind == "dependencies":
        for p in packages:
            out.append(f"- {p['name']}: imported {p['importCount']} times, for example in {', '.join(p['usedIn'][:3])}")
            focus += p["usedIn"][:1]
        for path, text in (repo.get("rawFiles") or {}).items():
            if path in MANIFESTS:
                out.append(f"{path}:\n{text[:1500]}")
    elif kind == "issues":
        out.append("Only these checks were run: " + ", ".join(repo.get("techDebtChecks") or [])
                   + ". Secrets, TODO comments and unused dependencies were not checked.")
        if not findings:
            out.append("These checks found nothing.")
        for item in findings:
            out.append(f"- {item.get('severity')}: {item.get('title')}. {item.get('description', '')}")
            for f in (item.get("affectedFiles") or [])[:4]:
                out.append(f"    {f.get('path')}" + (f" line {f['line']}" if f.get("line") else "")
                           + (f": {f['detail']}" if f.get("detail") else ""))
                focus.append(f.get("path"))
    elif kind == "improve":
        target = attached or next((p for p in start if _main_code(p)), None)
        if not target:
            return "", []
        out.append(f"Suggest improvements for the file `{target}` only. Say clearly that they are suggestions to "
                   "consider, not confirmed bugs, and tie each one to something in that file.")
        out += [f"- A check reported for this file: {i.get('title')}" for i in findings
                if any(f.get("path") == target for f in i.get("affectedFiles") or [])]
        focus = [target]
    return "\n".join(out)[:MAX_CHARS], list(dict.fromkeys(p for p in focus if p))[:5]
