"""Map our analysis to the shapes the RepoAI frontend expects (AnalyzedRepo, RepoSummaryInsights).

Field names and types follow FRONTEND_GUIDE.md. Anything we add is optional and listed under `analysis`,
`rawFiles` or `insights`. The browser still computes dependencies, setupInfo and artifacts.setup from rawFiles.
"""
import json
import os
import posixpath
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone

from . import techdebt
from .config import ENTRY_NAMES, LANG_BY_EXT, MANIFESTS, OTHER_LANGS

SRC_LANG = {
    ".ts": "TypeScript", ".tsx": "TypeScript", ".mts": "TypeScript", ".cts": "TypeScript",
    ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript",
    ".py": "Python", ".rs": "Rust", ".go": "Go", ".java": "Java", ".kt": "Kotlin", ".kts": "Kotlin", ".cs": "C#",
    ".cpp": "C++", ".cc": "C++", ".cxx": "C++", ".hpp": "C++", ".c": "C", ".h": "C/C++", ".rb": "Ruby",
    ".php": "PHP", ".swift": "Swift", ".css": "CSS", ".scss": "SCSS", ".sass": "SCSS", ".html": "HTML",
    ".htm": "HTML", ".vue": "Vue", ".svelte": "Svelte", ".sh": "Shell", ".bash": "Shell", ".sql": "SQL",
}
DOC_EXTS = {".md", ".mdx", ".txt", ".rst"}
CONFIG_EXTS = {".json", ".yml", ".yaml", ".toml", ".xml", ".ini", ".cfg", ".conf", ".lock"}
CONFIG_NAMES = {"dockerfile", "makefile", ".gitignore", ".npmrc", ".nvmrc", ".editorconfig"}
LOCKFILES = {"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock", "poetry.lock", "cargo.lock",
             "composer.lock", "gemfile.lock", "go.sum", "pipfile.lock"}
SKIP_PARTS = ("/node_modules/", "/.git/", "/dist/", "/build/")
ROOT_RAW = ["package.json", "requirements.txt", "pyproject.toml", "go.mod", "pom.xml", ".nvmrc", ".node-version",
            ".python-version", "runtime.txt", ".env.example", ".env.sample", ".env.template", "Dockerfile", "Makefile",
            "tsconfig.json", "docker-compose.yml", "docker-compose.yaml", "alembic.ini", "prisma/schema.prisma"]
RAW_TOTAL_CAP = 600_000
RAW_FILE_CAP = 80_000
KEY_CODE_CAP = 20_000
FILES_CAP = 500
GRAPH_NODES = 60
GRAPH_LINKS = 400


def display_language(path):
    base = posixpath.basename(path).lower()
    ext = os.path.splitext(base)[1]
    if ext in SRC_LANG:
        return SRC_LANG[ext]
    if ext in DOC_EXTS:
        return "Markdown"
    if ext in CONFIG_EXTS or base in CONFIG_NAMES:
        return "Config"
    return "Other"


def node_type(path):
    base = posixpath.basename(path).lower()
    ext = os.path.splitext(base)[1]
    if base.endswith((".config.ts", ".config.js")) or ext in (".json", ".yml", ".yaml"):
        return "config"
    if ext in (".tsx", ".jsx"):
        return "react"
    if ext in (".ts", ".js", ".py", ".go", ".mjs", ".cjs", ".mts", ".cts"):
        return "ts"
    return "react"


def language_breakdown(paths, sizes):
    agg = {}
    for p in paths:
        low = "/" + p.lower()
        base = posixpath.basename(low)
        if base in LOCKFILES or any(s in low for s in SKIP_PARTS) or low.endswith((".min.js", ".min.css", ".d.ts")):
            continue
        lang = SRC_LANG.get(os.path.splitext(base)[1])
        if not lang:
            continue
        a = agg.setdefault(lang, [0, 0])
        a[0] += max(sizes.get(p, 0), 100)
        a[1] += 1
    total = sum(v[0] for v in agg.values())
    if not total:
        return [], {}
    rows = sorted(((l, b, f) for l, (b, f) in agg.items()), key=lambda r: (-r[1], r[0]))
    keep, other = [], [0, 0]
    for l, b, f in rows:
        if len(keep) < 5 and b / total >= 0.03:
            keep.append((l, b, f))
        else:
            other[0] += b
            other[1] += f
    if other[1]:
        keep.append(("Other", other[0], other[1]))
    raw = [b * 100 / total for _, b, _ in keep]
    shares = [int(x) for x in raw]
    for i in sorted(range(len(keep)), key=lambda i: -(raw[i] - shares[i]))[: 100 - sum(shares)]:
        shares[i] += 1
    out = [{"language": l, "share": shares[i], "bytes": b, "files": f} for i, (l, b, f) in enumerate(keep)]
    return out, {l: f for l, (b, f) in agg.items()}


def top_folders(paths):
    counts = Counter(p.split("/", 1)[0] if "/" in p else "(root)" for p in paths)
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return [{"name": n, "fileCount": c} for n, c in ranked[:8]], max(0, len(ranked) - 8)


def choose_files(paths, sizes, key_paths):
    paths = [p for p in paths if "/node_modules/" not in "/" + p]
    if len(paths) <= FILES_CAP:
        chosen = paths
    else:
        first = [p for p in paths if "/" not in p]
        keys = [p for p in key_paths if p in set(paths)]
        rest = sorted((p for p in paths if p not in set(first) and p not in set(keys)), key=lambda p: (p.count("/"), p))
        chosen = list(dict.fromkeys(first + keys + rest))[:FILES_CAP]
    return [{"path": p, "name": posixpath.basename(p), "size": sizes.get(p, 0), "type": "blob",
             "language": display_language(p)} for p in sorted(chosen)]


def graph_data(edges, key_files):
    indeg, outdeg = Counter(), Counter()
    for s, t in edges:
        outdeg[s] += 1
        indeg[t] += 1
    key_set = {k["path"] for k in key_files}
    cands = [p for p in set(indeg) | set(outdeg) if "/node_modules/" not in "/" + p]
    if cands:
        chosen = sorted(cands, key=lambda p: (-(2 * indeg[p] + outdeg[p] + (5 if p in key_set else 0)), p))[:GRAPH_NODES]
    else:
        chosen = [k["path"] for k in key_files[:30]]
    cs = set(chosen)
    folder_count = Counter(p.split("/", 1)[0] if "/" in p else "(root)" for p in chosen)
    folder_idx = {f: i + 1 for i, (f, _) in enumerate(sorted(folder_count.items(), key=lambda kv: (-kv[1], kv[0])))}
    nodes = [{"id": p, "group": folder_idx[p.split("/", 1)[0] if "/" in p else "(root)"],
              "val": 4 + min(16, indeg[p] + outdeg[p] // 2), "type": node_type(p)} for p in chosen]
    links = sorted(((s, t) for s, t in edges if s in cs and t in cs), key=lambda e: (-indeg[e[1]], e))[:GRAPH_LINKS]
    return {"nodes": nodes, "links": [{"source": s, "target": t} for s, t in links]}, indeg


def _declared(config_text):
    """Names declared in manifests: {normalized name: manifest path}."""
    out = {}

    def add(name, path):
        key = name.lower().replace("-", "_")
        if key and key not in out:
            out[key] = path

    for path in sorted(config_text, key=lambda p: (p.count("/"), p)):
        base = posixpath.basename(path)
        text = config_text[path]
        if base == "package.json":
            try:
                obj = json.loads(text)
            except ValueError:
                continue
            for k in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
                for name in (obj.get(k) or {}) if isinstance(obj, dict) else ():
                    add(name.lower(), path)
        elif base.startswith("requirements") and base.endswith(".txt") and "/" not in path:
            for line in text.splitlines():
                m = re.match(r"\s*([A-Za-z0-9_.\-]+)", line)
                if m and not line.strip().startswith(("#", "-")):
                    add(m.group(1), path)
        elif base == "pyproject.toml":
            try:
                import tomllib
                obj = tomllib.loads(text)
            except Exception:
                continue
            proj = obj.get("project", {})
            for dep in proj.get("dependencies", []) or []:
                m = re.match(r"\s*([A-Za-z0-9_.\-]+)", dep)
                if m:
                    add(m.group(1), path)
            for group in (proj.get("optional-dependencies") or {}).values():
                for dep in group:
                    m = re.match(r"\s*([A-Za-z0-9_.\-]+)", dep)
                    if m:
                        add(m.group(1), path)
            for name in ((obj.get("tool", {}).get("poetry", {}) or {}).get("dependencies", {}) or {}):
                add(name, path)
    return out


def main_packages(ext_by_file, externals, config_text):
    declared = _declared(config_text)
    files_by = defaultdict(list)
    for p in sorted(ext_by_file):
        for name in ext_by_file[p]:
            if len(files_by[name]) < 3:
                files_by[name].append(p)
    rows = []
    for name, count in externals.items():
        key = name.lower().replace("-", "_")
        rows.append((key in declared, count, name, declared.get(key, "")))
    rows.sort(key=lambda r: (not r[0], -r[1], r[2]))
    top = [r for r in rows if r[0]][:8] or rows[:8]
    return [{"name": n, "importCount": c, "usedIn": files_by[n], "manifest": m} for _, c, n, m in top]


def start_here(paths, key_files, indeg):
    out, seen = [], set()

    def add(p, reason):
        if p in seen or p not in pathset or len(out) >= 5:
            return
        seen.add(p)
        out.append({"path": p, "reason": reason})

    pathset = set(paths)
    readme = next((p for p in sorted(paths) if "/" not in p and p.lower().startswith("readme")), None)
    if readme:
        add(readme, "Project documentation and overview")
    reasons = {"package.json": "Project manifest and scripts", "pyproject.toml": "Project configuration and dependencies",
               "setup.py": "Project configuration and dependencies", "requirements.txt": "Python dependencies",
               "go.mod": "Go module definition", "dockerfile": "Container build instructions"}
    for p in sorted(paths):
        if "/" not in p and p.lower() in reasons:
            add(p, reasons[p.lower()])
            break
    for k in key_files:
        if posixpath.basename(k["path"]).lower() in ENTRY_NAMES:
            add(k["path"], "Application entry point")
    for k in key_files:
        n = indeg.get(k["path"], 0)
        if n:
            add(k["path"], f"Imported by {n} file" + ("s" if n != 1 else ""))
    return out


def _raw_files(paths, config_text, key_files, read):
    raw, total = {}, 0

    def put(path, text):
        nonlocal total
        if text is None or path in raw:
            return
        text = text[:RAW_FILE_CAP]
        if total + len(text) > RAW_TOTAL_CAP:
            return
        raw[path] = text
        total += len(text)

    readme = next((p for p in sorted(paths) if "/" not in p and p.lower().startswith("readme")), None)
    if readme:
        data = read(readme)
        put(readme, data.decode("utf-8", "replace") if data else None)
    pathset = set(paths)
    for name in ROOT_RAW:
        if name in pathset:
            if name in config_text:
                put(name, config_text[name])
            else:
                data = read(name)
                put(name, data.decode("utf-8", "replace") if data else None)
    count = 0
    for k in key_files:
        p = k["path"]
        if os.path.splitext(p)[1].lower() in SRC_LANG and count < 10:
            data = read(p)
            if data:
                put(p, data.decode("utf-8", "replace")[:KEY_CODE_CAP])
                count += 1
    return raw


def build_repo(*, repo, sha, meta, paths, sizes, status, edges, ext_by_file, externals, key_files, unsupported,
               config_text, read, broken, notes, partial, timings, files_read, parsers, content=None):
    owner, name = repo.split("/", 1)
    meta = meta or {}
    breakdown, languages = language_breakdown(paths, sizes)
    folders, extra = top_folders(paths)
    graph, indeg = graph_data(edges, key_files)
    items, checks = techdebt.build_items(paths, sizes, edges, broken, config_text, partial)
    if content:
        order = {"critical": 0, "warning": 1, "info": 2}
        items, checks = sorted(items + content[0], key=lambda i: order.get(i["severity"], 3)), checks + content[1]
    readme_path = next((p for p in sorted(paths) if "/" not in p and p.lower().startswith("readme")), None)
    raw = _raw_files(paths, config_text, key_files, read)
    main_lang = breakdown[0]["language"] if breakdown and breakdown[0]["language"] != "Other" else (meta.get("language") or "Unknown")
    optional = {"stars": meta.get("stars"), "forks": meta.get("forks"), "license": meta.get("license"),
                "defaultBranch": meta.get("default_branch")}
    out = {
        "id": repo, "name": name, "fullName": repo, "owner": owner, "source": "github",
        "url": f"https://github.com/{repo}",
        "description": meta.get("description") or "",
        "language": meta.get("language") or main_lang, "mainLanguage": main_lang,
        "commitSha": sha, "commitShortSha": sha[:7],
        "hasReadme": readme_path is not None, "totalFiles": len(paths),
        "languages": languages, "languageBreakdown": breakdown,
        "dependencies": [],
        "topFolders": folders, "extraFolderCount": extra,
        "startHere": start_here(paths, key_files, indeg),
        "mainPackages": main_packages(ext_by_file, externals, config_text),
        "files": choose_files(paths, sizes, [k["path"] for k in key_files]),
        "graphData": graph,
        "artifacts": {"summarize": "", "readme": raw.get(readme_path, "") if readme_path else "", "setup": "",
                      "techdebt": techdebt.to_markdown(items)},
        "techDebtItems": items, "techDebtChecks": checks,
        "analyzedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "rawFiles": raw,
        "analysis": {"schema": 1, "partial": partial, "notes": notes, "unsupportedLanguages": unsupported,
                     "filesRead": files_read, "filesTotal": len(paths), "parsers": parsers, "timings": timings},
    }
    out.update({k: v for k, v in optional.items() if v is not None})
    return out


# ---------------------------------------------------------------- AI results to RepoSummaryInsights
def _evidence(paths_in_component, paths, indeg):
    """A real file path for a claim: the file itself, or the most imported file inside a folder."""
    pathset = set(paths)
    for p in paths_in_component:
        if p in pathset:
            return p
    for d in paths_in_component:
        inside = [p for p in paths if p.startswith(d.rstrip("/") + "/")]
        if inside:
            return sorted(inside, key=lambda p: (-indeg.get(p, 0), p))[0]
    return ""


def _has_code(path, paths):
    code = set(LANG_BY_EXT) | set(OTHER_LANGS)
    top = path.strip("/")
    return any((p == top or p.startswith(top + "/")) and posixpath.splitext(p)[1].lower() in code for p in paths)


def insights_from_ai(ai, paths, indeg, readme_path):
    """ai is the `ai` event payload from the AI stage. Returns the RepoSummaryInsights object plus extras."""
    ov = ai.get("overview")
    prov = ai.get("provenance") or {}
    models = {m for s in (prov.get("stages") or {}).values() for m in s.get("models", {})}
    label = (ov or {}).get("model") or (sorted(models)[0] if models else "RepoAI AI")
    claims, folder_desc = [], {}
    if ov:
        for c in ov.get("components", []):
            if not any(_has_code(x, paths) for x in c["paths"]):
                continue              # a "component" made only of documents is not a part of the program
            ev = _evidence(c["paths"], paths, indeg)
            text = f"{c['name']}: {c['description']}" if c.get("description") else c["name"]
            if ev:
                claims.append({"text": text, "evidence": ev})
            for p in c["paths"]:
                top = p.strip("/")
                if top and "/" not in top and any(x.startswith(top + "/") for x in paths) and c.get("description"):
                    folder_desc.setdefault(top, c["description"])
    out = {"claims": claims[:8], "folderDescriptions": folder_desc, "modelLabel": label}
    if ov:
        out["purpose"] = ov.get("purpose", "")
        out["components"] = ov.get("components", [])
        out["startHere"] = ov.get("start_here", [])
        out["checked"] = ov.get("checked", {})
    out["fileDescriptions"] = {p: {"summary": f["summary"], "role": f["role"], "keyNames": f["key_names"], "model": f["model"]}
                               for p, f in (ai.get("files") or {}).items()}
    out["provenance"] = prov
    out["errors"] = ai.get("errors", [])
    return out
