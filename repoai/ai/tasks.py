"""AI tasks. The model writes; the code decides what may be shown.

Rule: any sentence that names a file, folder, function, class or package (in backticks) which does not exist in
the repository is removed. Lists of paths are cut down to the ones that exist. Components with no existing path
are dropped. So what reaches the page has its names checked. The wording itself is written by an AI model.
"""
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

from ..config import LANG_BY_EXT, MANIFESTS
from .providers import AuthFailed
from .router import AllModelsUnavailable

ROLES = {"entry point", "core logic", "configuration", "utility", "data model", "interface", "test",
         "documentation", "other"}
FILE_CHARS = 5000
README_CHARS = 6000
MANIFEST_CHARS = 1500


def parse_json_loose(text):
    """Find the JSON object in a model answer, even if it is wrapped in text or code fences."""
    if not text:
        return None
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b <= a:
        return None
    try:
        obj = json.loads(text[a:b + 1])
    except ValueError:
        return None
    return obj if isinstance(obj, dict) else None


def _cut(data, limit):
    text = data.decode("utf-8", "replace") if isinstance(data, bytes) else str(data)
    return text if len(text) <= limit else text[:limit] + "\n[cut]"


# ---------------------------------------------------------------- prompts
def file_prompt(repo, path, lang, lines, imports, names, content):
    return (
        "You describe one source file for a developer who is new to this repository.\n"
        "Use only the information below. Do not guess.\n"
        f"Repository: {repo}\nFile: {path} ({lang}, {lines} lines)\n"
        f"Imports seen: {', '.join(imports) or 'none'}\n"
        f"Top-level names defined: {', '.join(names) or 'none'}\n"
        f"File content (may be cut):\n<<<\n{content}\n>>>\n"
        'Answer with JSON only, no other text:\n'
        '{"summary": "one or two plain sentences on what this file is for", '
        '"role": "one of: entry point, core logic, configuration, utility, data model, interface, test, documentation, other", '
        '"key_names": ["up to 4 function or class names defined in this file"]}\n'
        "Rules: wrap names of files, folders, functions, classes or packages in backticks, and only if they appear above. "
        "Plain sentences. Do not use em dashes."
    )


def overview_prompt(ctx, readme, manifests, summaries):
    langs = ", ".join(f"{k} {v:,}" for k, v in ctx["languages"].items()) or "none"
    dirs = ", ".join(f"{n} ({c:,} files)" for n, c in ctx["top_dirs"][:12]) or "none"
    ext = ", ".join(list(ctx["external"])[:15]) or "none"
    key = "\n".join(f"- {k['path']} ({'; '.join(k['reasons'])})" + (f": {summaries[k['path']]['summary']}" if summaries.get(k["path"], {}).get("summary") else "")
                    for k in ctx["key_files"][:20])
    other = ""
    if ctx.get("unsupported"):
        other = "Not read (other languages): " + ", ".join(f"{k} {v:,}" for k, v in list(ctx["unsupported"].items())[:6]) + "\n"
    man = "\n".join(f"{p}:\n{t}" for p, t in manifests.items()) or "none"
    return (
        "You write a short overview of a software repository for a developer who has never seen it.\n"
        "Use only the facts below. If something is not in the facts, do not state it.\n"
        f"Repository: {ctx['repo']} (commit {ctx['commit'][:7]})\n"
        f"Languages read, by file count: {langs}\nTop folders: {dirs}\nMain external packages: {ext}\n{other}"
        f"README (may be cut):\n<<<\n{readme or 'No README found.'}\n>>>\n"
        f"Project files:\n{man}\n"
        f"Key files with short descriptions:\n{key or 'none'}\n"
        "Answer with JSON only, no other text:\n"
        '{"purpose": "what this project is, in one or two sentences", '
        '"components": [{"name": "short name", "description": "one or two sentences", "paths": ["existing folder or file"]}], '
        '"start_here": [{"path": "existing file", "reason": "why to read it first"}]}\n'
        "Rules: 3 to 6 components and up to 4 start files. Every path must be copied exactly from the facts above "
        "(a folder from Top folders or a file from Key files or Project files). "
        "Wrap names in backticks only if they appear above. Plain sentences. Do not use em dashes."
    )


# ---------------------------------------------------------------- cleaning (the checking happens here)
def _add(total, st):
    for k, v in st.items():
        total[k] = total.get(k, 0) + v


def clean_file(obj, path, index):
    text, st = index.clean_text(obj.get("summary", ""))
    role = obj.get("role") if obj.get("role") in ROLES else "other"
    names = [n for n in (obj.get("key_names") or [])[:6] if isinstance(n, str)]
    good = [n for n in names if index.token_status(n) == "verified" and
            any(n == q or q.split(".")[-1] == n for _, q, _ in index.symbols.get(path, []))]
    st["names_verified"] += len(good)
    st["names_rejected"] += len(names) - len(good)
    if not text and not good:
        return None
    return {"summary": text, "role": role, "key_names": good, "checked": st}


def clean_overview(obj, index):
    stats = {"names_verified": 0, "names_rejected": 0, "sentences_removed": 0, "paths_verified": 0, "paths_rejected": 0,
             "components_removed": 0}
    purpose, st = index.clean_text(obj.get("purpose", ""))
    _add(stats, st)
    comps = []
    for c in (obj.get("components") or [])[:8]:
        if not isinstance(c, dict):
            continue
        name = str(c.get("name", ""))[:60].strip()
        desc, st = index.clean_text(c.get("description", ""))
        _add(stats, st)
        paths = []
        for p in (c.get("paths") or [])[:8]:
            if isinstance(p, str) and index.path_or_dir_exists(p):
                paths.append(p.strip().lstrip("./").rstrip("/"))
                stats["paths_verified"] += 1
            else:
                stats["paths_rejected"] += 1
        if name and paths:
            comps.append({"name": name, "description": desc, "paths": paths})
        else:
            stats["components_removed"] += 1
    start = []
    for s in (obj.get("start_here") or [])[:6]:
        if isinstance(s, dict) and isinstance(s.get("path"), str) and s["path"].strip().lstrip("./") in index.paths:
            reason, st = index.clean_text(s.get("reason", ""))
            _add(stats, st)
            start.append({"path": s["path"].strip().lstrip("./"), "reason": reason})
            stats["paths_verified"] += 1
        else:
            stats["paths_rejected"] += 1
    if not purpose and not comps:
        return None
    return {"purpose": purpose, "components": comps, "start_here": start[:4], "checked": stats}


# ---------------------------------------------------------------- the stage
def _why(exc):
    if isinstance(exc, AllModelsUnavailable):
        seen = []
        for a in exc.attempts:
            tag = f"{a['model']}: {a['outcome']}" + (f" ({a['why'][:60]})" if a.get("why") else "")
            if tag not in seen:
                seen.append(tag)
        return "; ".join(seen[:4]) or "no model available"
    if isinstance(exc, ValueError):
        return str(exc)
    return f"{type(exc).__name__}"


def choose_files(key_files, limit):
    out = []
    for k in key_files:
        p = k["path"]
        base = os.path.basename(p).lower()
        is_code = os.path.splitext(p)[1].lower() in LANG_BY_EXT
        is_manifest = base in MANIFESTS and not base.startswith("readme")
        if is_code or is_manifest:
            out.append(p)
        if len(out) >= limit:
            break
    return out


def run_ai(router, ctx, workers=4, summary_files=10, summary_budget_s=20.0, overview_budget_s=28.0, pins=None,
           with_overview=True, call_timeout_s=14):
    """Yield events. ctx has: repo, commit, paths, index, facts, key_files, languages, top_dirs, external,
    unsupported, lang_of, read(path)."""
    pins = pins or {}
    index = ctx["index"]
    errors, files = [], {}
    t0 = time.perf_counter()
    yield {"event": "stage", "stage": "ai_files"}
    chosen = choose_files(ctx["key_files"], summary_files)
    jobs = {}
    for p in chosen:
        data = ctx["read"](p)
        if data is None:
            continue
        facts = ctx["facts"].get(p)
        lang = ctx["lang_of"].get(p, "text")
        imports = list(dict.fromkeys(i.module or "." * i.level for i in (facts.imports if facts else [])))[:25]
        names = [f"{s.parent + '.' if s.parent else ''}{s.name}" for s in (facts.symbols if facts else [])][:30]
        lines = facts.lines if facts else data.count(b"\n") + 1
        jobs[p] = file_prompt(ctx["repo"], p, lang, lines, imports, names, _cut(data, FILE_CHARS))

    def describe(path, prompt):
        reply = router.call("summary", prompt, 400, budget_s=summary_budget_s, pin=pins.get("summary"), per_call_timeout=call_timeout_s)
        obj = parse_json_loose(reply.text)
        if obj is None:
            raise ValueError("unreadable answer")
        cleaned = clean_file(obj, path, index)
        if cleaned:
            cleaned["model"] = reply.model
        return cleaned

    stop = False
    done = 0
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(describe, p, pr): p for p, pr in jobs.items()}
        for fut in as_completed(futs):
            p = futs[fut]
            done += 1
            try:
                res = fut.result()
                if res:
                    files[p] = res
            except AuthFailed:
                stop = True
                errors.append("The AI key was refused, so no descriptions were written.")
            except Exception as e:
                errors.append(f"{p}: {_why(e)}")
            yield {"event": "ai_progress", "done": done, "of": len(jobs)}
    summaries_s = round(time.perf_counter() - t0, 2)

    overview = None
    if not stop and with_overview:
        yield {"event": "stage", "stage": "ai_overview"}
        t1 = time.perf_counter()
        try:
            readme_path = next((p for p in ctx["paths"] if "/" not in p and p.lower().startswith("readme")), None)
            readme = _cut(ctx["read"](readme_path) or b"", README_CHARS) if readme_path else ""
            manifests = {}
            for p in ctx["paths"]:
                if "/" not in p and os.path.basename(p).lower() in MANIFESTS and not p.lower().startswith("readme"):
                    data = ctx["read"](p)
                    if data:
                        manifests[p] = _cut(data, MANIFEST_CHARS)
                if len(manifests) >= 4:
                    break
            prompt = overview_prompt(ctx, readme, manifests, files)
            reply = router.call("overview", prompt, 2500, budget_s=overview_budget_s, pin=pins.get("overview"), per_call_timeout=14)
            obj = parse_json_loose(reply.text)
            if obj is None:
                raise ValueError("unreadable answer")
            overview = clean_overview(obj, index)
            if overview:
                overview["model"] = reply.model
            else:
                errors.append("overview: every part of the answer named something that is not in the repository, so none was shown")
        except AuthFailed:
            errors.append("The AI key was refused, so no overview was written.")
        except Exception as e:
            errors.append(f"overview: {_why(e)}")
        overview_s = round(time.perf_counter() - t1, 2)
    else:
        overview_s = 0.0
    yield {"event": "ai", "ai": {"files": files, "overview": overview, "provenance": router.provenance.summary(),
                                 "errors": errors[:12], "files_requested": len(jobs),
                                 "timings": {"summaries_s": summaries_s, "overview_s": overview_s}}}
