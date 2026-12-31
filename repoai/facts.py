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
           ("architecture", r"\b(architecture|overview|structured?|organi[sz]ed)\b"
                            r"|\b(explain|describe|summari[sz]e|what (is|does))\b.{0,20}\b(repo|repository|project|codebase)\b")]
CHECK_IDS = {"Circular imports": "td-circular", "Broken relative imports": "td-broken-imports",
             "Missing lockfile": "td-lockfile", "Oversized source files": "td-oversized",
             "Missing automated tests": "td-no-tests", "TypeScript strict mode": "td-strict",
             "Secret-looking strings": "td-secrets", "TODO and debug leftovers": "td-todos",
             "Unused npm dependencies": "td-unused-deps"}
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


def written(kind, entry):
    """The two list questions, written straight from the app's own data, so nothing can be invented.

    Returns (paragraphs and bullets, places to cite as (path, line or text to find)), or None.
    """
    repo = (entry or {}).get("repo") or {}
    out, cite = [], []
    if kind == "issues" and repo.get("techDebtChecks"):
        items = repo.get("techDebtItems") or []
        out.append(("text", f"I found {len(items)} thing{'s' if len(items) != 1 else ''} worth a look in this repository."
                            if items else "The checks that ran found no problems."))
        for item in items:
            examples = []
            for f in (item.get("affectedFiles") or [])[:3]:
                examples.append(f"`{f['path']}`" + (f" (line {f['line']})" if f.get("line") else ""))
                if f.get("line"):
                    cite.append((f["path"], f["line"]))
            out.append(("bullet", f"- **{item['title']}.** {item.get('description', '')}"
                                  + (f" For example: {', '.join(examples)}." if examples else "")))
        found = {item.get("id") for item in items}
        clean = [c.lower() for c in repo["techDebtChecks"] if CHECK_IDS.get(c) not in found and not (c == "TODO and debug leftovers" and "td-debug" in found)]
        if clean:
            out.append(("text", f"Also checked, with nothing found: {', '.join(clean)}."))
        out.append(("text", "Secrets and leftovers are looked for only in the code files that were read. Secret values are never shown."
                            if "Secret-looking strings" in repo["techDebtChecks"]
                            else "Secrets, TODO comments and unused dependencies were not checked for this saved result."))
    elif kind == "dependencies" and repo.get("mainPackages"):
        out.append(("text", "These are the main external packages the code imports:"))
        for p in repo["mainPackages"]:
            used = ", ".join(f"`{u}`" for u in p["usedIn"][:2])
            out.append(("bullet", f"- `{p['name']}`, imported {p['importCount']:,} time{'s' if p['importCount'] != 1 else ''}"
                                  + (f", for example in {used}" if used else "") + "."))
            if p["usedIn"]:
                cite.append((p["usedIn"][0], p["name"]))
        out.append(("text", "The Summary and Setup tabs show the full list."))
    return (out, cite[:4]) if out else None
