"""The analysis pipeline. A generator that yields small progress events and one large result event.

Order: resolve the commit, read the git file list (the authority for which files exist), download the
archive for that exact commit, read the code files (shallow, non-test files first, so a partial run is
still useful), link imports into a dependency map, rank key files.
Nothing here uses AI. Everything is derived from the code, and every number can be re-checked.
"""
import os
import platform
import posixpath
import time
import zipfile
from collections import Counter
from datetime import datetime, timezone

from . import frontend_map, github, graph, resolve, search, readme, contentscan
from .config import BIG_REPO_FILES, NOT_OUR_CODE, TEST_DATA
from .config import (LANG_BY_EXT, LOW_PRIORITY_DIRS, MAX_FILE_BYTES, MIN_FILES_FOR_AI, PROGRESS_EVERY_S, SCHEMA,
                     ST_BUDGET, ST_LINK, ST_NOT_CODE, ST_NOT_IN_ARCHIVE, ST_PARSE_ERROR, ST_PARSED, ST_SKIPPED,
                     ST_TOO_LARGE, TIME_BUDGET_S, VERSION)
from .extract import Extractor
from .verify import RepoIndex, encode_symbol

STATUS_NAMES = {ST_NOT_CODE: "not_code", ST_PARSED: "read", ST_TOO_LARGE: "too_large",
                ST_NOT_IN_ARCHIVE: "not_in_archive", ST_PARSE_ERROR: "parse_error",
                ST_BUDGET: "skipped_time_budget", ST_LINK: "symlink", ST_SKIPPED: "not_needed"}


def priority(path):
    """Read shallow, non-test files first."""
    parts = path.split("/")
    low = any(d in LOW_PRIORITY_DIRS for d in parts[:-1]) or os.path.basename(path).startswith("test_") or path.endswith("_test.go")
    return (1 if low else 0, path.count("/"), path)


def analyze(repo, ref="HEAD", budget_s=TIME_BUDGET_S, extractor=None, clock=time.perf_counter, router=None, ai_pins=None, emit="legacy", on_index=None):
    t0 = clock()
    deadline = t0 + budget_s
    cpu0 = time.process_time()
    timings = {}

    def ev(kind, **kw):
        return {"event": kind, "t": round(clock() - t0, 2), **kw}

    try:
        yield ev("stage", stage="resolving")
        t = clock()
        sha = github.resolve_sha(repo, ref)
        meta = github.fetch_repo_meta(repo) if emit == "frontend" else {}
        timings["resolve_s"] = round(clock() - t, 2)

        yield ev("stage", stage="listing", commit=sha)
        t = clock()
        entries, truncated, tree_bytes = github.fetch_tree(repo, sha)
        timings["list_s"] = round(clock() - t, 2)
        blobs = [e for e in entries if e["type"] == "blob"]
        submodules = sum(1 for e in entries if e["type"] == "commit")
        if not blobs:                          # empty means: no files in the list (never GitHub's `size` field)
            raise github.GitHubError("empty_repo", "This repository has no files.")
        paths = sorted(e["path"] for e in blobs)
        idx = {p: i for i, p in enumerate(paths)}
        size_of = {e["path"]: e["size"] for e in blobs}
        symlinks = {e["path"] for e in blobs if e["mode"] == "120000"}
        yield ev("listed", files_in_git=len(paths), submodules=submodules, truncated=truncated,
                 list_mb=round(tree_bytes / 1048576, 2))

        yield ev("stage", stage="downloading")
        t = clock()
        buf = github.download_zip(repo, sha, deadline, clock)
        timings["download_s"] = round(clock() - t, 2)
        timings["archive_mb"] = round(buf.tell() / 1048576, 1)
        yield ev("downloaded", zip_mb=timings["archive_mb"], seconds=timings["download_s"])

        yield ev("stage", stage="reading")
        extractor = extractor or Extractor()
        status = [ST_NOT_CODE] * len(paths)
        lang_of = {}
        t = clock()
        cpu_t = time.process_time()
        facts, syntax_errors, budget_hit = {}, 0, False
        with zipfile.ZipFile(buf) as z:
            members, member_name = {}, {}
            for info in z.infolist():
                if not info.is_dir():
                    rel = info.filename.split("/", 1)[1] if "/" in info.filename else info.filename
                    members[rel] = info
                    member_name[rel] = info.filename
            cands = []
            for p in paths:
                lang = LANG_BY_EXT.get(os.path.splitext(p)[1].lower())
                if not lang:
                    continue
                lang_of[p] = lang
                i = idx[p]
                if p in symlinks:
                    status[i] = ST_LINK
                elif size_of[p] > MAX_FILE_BYTES:
                    status[i] = ST_TOO_LARGE
                elif p not in members:
                    status[i] = ST_NOT_IN_ARCHIVE
                else:
                    cands.append(p)
            if len(cands) > BIG_REPO_FILES:
                unwanted = NOT_OUR_CODE | TEST_DATA
                skipped = {p for p in cands if unwanted & set(p.split("/")[:-1])}
                for p in skipped:
                    status[idx[p]] = ST_SKIPPED
                cands = [p for p in cands if p not in skipped]
            cands.sort(key=priority)
            config_text = {}
            for q in paths:
                base = posixpath.basename(q)
                is_cfg = (base in ("package.json", "jsconfig.json", "go.mod")
                          or (base.startswith("tsconfig") and base.endswith(".json")) or q in frontend_map.ROOT_RAW)
                if is_cfg and "node_modules/" not in q and "vendor/" not in q and q in members and size_of[q] <= 200_000 and len(config_text) < 600:
                    try:
                        config_text[q] = z.read(members[q]).decode("utf-8", "replace")
                    except Exception:
                        pass
            yield ev("reading_start", source_files=len(cands))
            quick = len(cands) > BIG_REPO_FILES
            scan = contentscan.ContentScan()
            last = clock()
            for n, p in enumerate(cands, 1):
                if clock() > deadline:
                    for q in cands[n - 1:]:
                        status[idx[q]] = ST_BUDGET
                    budget_hit = True
                    break
                try:
                    data = z.read(members[p])
                    scan.add(p, data)
                    f = extractor.extract(lang_of[p], data, **({"quick": True} if quick else {}))
                except Exception:
                    status[idx[p]] = ST_PARSE_ERROR
                    continue
                syntax_errors += f.syntax_error
                facts[p] = f
                status[idx[p]] = ST_PARSED
                if clock() - last >= PROGRESS_EVERY_S:
                    last = clock()
                    yield ev("progress", read=n, of=len(cands))
        timings["read_s"] = round(clock() - t, 2)
        timings["read_cpu_s"] = round(time.process_time() - cpu_t, 2)

        yield ev("stage", stage="linking")
        t = clock()
        index = resolve.PathIndex(paths, config_text, size_of)
        linked = resolve.link_detailed(index, facts, lang_of)
        edges, ext_by_file, externals, stdlib, unresolved = linked.edges, linked.ext_by_file, linked.externals, linked.stdlib, linked.unresolved
        key_files = graph.rank_key_files(paths, edges)
        timings["link_s"] = round(clock() - t, 2)

        counts = Counter(STATUS_NAMES[s] for s in status if s != ST_NOT_CODE)
        notes = []
        if not graph.readme_present(paths):
            notes.append("No README found at the top level. The overview comes from the code and file structure only.")
        if truncated:
            notes.append("GitHub returned an incomplete file list for this repository, so some files are missing here.")
        if budget_hit:
            notes.append(f"The time budget of {budget_s:.0f} s ran out. {len(facts)} of {len(cands)} source files were read, "
                         "so the dependency map is incomplete.")
        if counts.get("not_in_archive"):
            notes.append(f"{counts['not_in_archive']} code files are in the git file list but not in the downloaded archive "
                         "(usually files the repository excludes from archives). They count as existing, but their contents were not read.")
        if counts.get("too_large"):
            notes.append(f"{counts['too_large']} code files over {MAX_FILE_BYTES // 1024} KB were listed but not read.")
        if counts.get("not_needed"):
            notes.append(f"{counts['not_needed']:,} files of third-party copies and test data are listed but not read, "
                         "to keep large repositories fast.")
        if submodules:
            notes.append(f"{submodules} submodules are listed but not followed.")
        if syntax_errors:
            notes.append(f"{syntax_errors} files had syntax errors and may be only partly read.")
        alias = sum(v for k, v in unresolved.items() if k.startswith("path alias"))
        if alias:
            notes.append(f"{alias} imports use path aliases that need tsconfig settings, so they are not in the dependency map.")
        other = graph.unsupported_counts(paths)
        supported_files = sum(graph.language_counts(paths).values())
        if other:
            total_other = sum(other.values())
            top = ", ".join(f"{name} {n:,}" for name, n in list(other.items())[:6])
            if supported_files == 0:
                notes.insert(0, "No Python, JavaScript, TypeScript or Go files were found, so no dependency map could be built. "
                                f"The code here is in other languages ({top}), which RepoAI does not read yet.")
            elif total_other >= max(25, supported_files // 4):
                notes.append("RepoAI reads Python, JavaScript, TypeScript and Go for now. This repository also has "
                             f"{total_other:,} files in other languages ({top}). They are listed but not read, "
                             "so the dependency map and symbols leave them out.")
        if "go" in {lang_of[p] for p in facts}:
            notes.append("Go imports name a folder (a package). The map links each one to a single main file in that folder.")
        skip_ai = emit == "frontend" and router is not None and len(facts) < MIN_FILES_FOR_AI
        if skip_ai:
            notes.append("There is too little code here for a reliable AI overview, so none was written.")
        info = extractor.info()
        used = {lang_of[p] for p in facts}
        for lang in sorted(used):
            if info["parsers"].get(lang) == "fallback":
                notes.append(f"{lang} files were read with the built-in fallback parser, which is less exact than tree-sitter.")

        result = {
            "schema": SCHEMA,
            "meta": {"version": VERSION, "repo": repo, "ref_requested": ref,
                     "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                     "python": platform.python_version(), "time_budget_s": budget_s, "extractor": info},
            "repo": repo,
            "commit": sha,
            "paths": paths,
            "sizes": [size_of[p] for p in paths],
            "status": status,
            "status_counts": dict(counts),
            "languages": graph.language_counts(paths),
            "unsupported": other,
            "top_dirs": graph.top_dirs(paths),
            "edges": sorted([idx[s], idx[d]] for s, d in edges),
            "external": dict(externals.most_common(60)),
            "stdlib": dict(stdlib.most_common(30)),
            "unresolved": dict(unresolved),
            "ext_by_file": {str(idx[p]): sorted(v) for p, v in ext_by_file.items()},
            "symbols": {str(idx[p]): [encode_symbol(s) for s in f.symbols] for p, f in facts.items() if f.symbols},
            "key_files": key_files,
            "notes": notes,
            "partial": budget_hit or truncated,
        }
        timings["total_s"] = round(clock() - t0, 2)
        timings["total_cpu_s"] = round(time.process_time() - cpu0, 2)
        result["timings"] = timings
        zr = zipfile.ZipFile(buf) if (router is not None or emit == "frontend") else None
        try:
            def read(path):
                name = member_name.get(path)
                return zr.read(name) if name else None

            indeg = Counter(d for _, d in edges)
            if on_index:
                on_index(search.build_index(facts, edges))
            if emit == "frontend":
                repo_obj = frontend_map.build_repo(content=scan.results(paths, config_text, not (budget_hit or truncated)), 
                    repo=repo, sha=sha, meta=meta, paths=paths, sizes=size_of, status=status, edges=edges,
                    ext_by_file=ext_by_file, externals=externals, key_files=key_files, unsupported=other,
                    config_text=config_text, read=read, broken=linked.broken, notes=notes,
                    partial=result["partial"], timings=timings, files_read=len(facts), parsers=info["parsers"])
                yield ev("repo", repo=repo_obj)
            else:
                yield ev("result", result=result)
            readme_name = next((q for q in sorted(paths) if "/" not in q and q.lower().startswith("readme")), None)
            wants_draft = emit == "frontend" and (not readme_name or readme.is_short((read(readme_name) or b"").decode("utf-8", "replace")))
            if skip_ai:
                nothing = {"claims": [], "folderDescriptions": {}, "modelLabel": "", "errors": []}
                if wants_draft:
                    nothing["generatedReadme"] = readme.build(repo.split("/")[-1], [], paths, read, repo_obj.get("description") or "")
                yield ev("insights", insights=nothing)
            elif router is not None:
                from .ai import tasks
                t_ai = clock()
                try:
                    ctx = {"repo": repo, "commit": sha, "paths": paths, "facts": facts, "lang_of": lang_of, "read": read,
                           "index": RepoIndex.from_facts(paths, facts, edges, ext_by_file), "key_files": key_files,
                           "languages": result["languages"], "top_dirs": result["top_dirs"], "external": result["external"],
                           "unsupported": result["unsupported"]}
                    readme_path = next((q for q in sorted(paths) if "/" not in q and q.lower().startswith("readme")), None)
                    # The app needs one summary. A few small-model file notes feed it, all at once, on a short clock.
                    quick = ({"summary_files": 6, "workers": 6, "summary_budget_s": 8.0, "call_timeout_s": 7,
                              "with_overview": False} if emit == "frontend" else {})
                    for e in tasks.run_ai(router, ctx, pins=ai_pins, **quick):
                        kind = e.pop("event")
                        if kind == "ai" and emit == "frontend":
                            insights = frontend_map.insights_from_ai(e["ai"], paths, indeg, readme_path)
                            yield ev("stage", stage="ai_overview")
                            try:
                                from .ai import summary
                                ctx["file_notes"] = e["ai"]["files"]
                                insights["summary"], _ = summary.write(router, repo_obj, ctx)
                                evidence = readme_path or "repository"
                                insights["claims"] = [{"text": f"{s['title']}: " + " ".join(s["items"]), "evidence": evidence}
                                                      for s in insights["summary"]]
                                insights["modelLabel"] = ""          # no model name on the summary card
                                insights["folderDescriptions"] = summary.folder_descriptions(
                                    insights["summary"], {f["name"] for f in repo_obj["topFolders"]})
                                if wants_draft:
                                    insights["generatedReadme"] = readme.build(repo.split("/")[-1], insights["summary"], paths, read)
                            except Exception as err:
                                insights.setdefault("errors", []).append(f"summary: {type(err).__name__}")
                                if getattr(router, "own_key", False):
                                    from . import userkey
                                    yield ev("ai_error", message=userkey.REJECTED)
                            yield ev("insights", insights=insights)
                        else:
                            yield ev(kind, **e)
                except Exception as e:
                    yield ev("ai_error", message=f"The AI stage stopped ({type(e).__name__}). The structure above is complete.")
                timings["ai_s"] = round(clock() - t_ai, 2)
                timings["total_with_ai_s"] = round(clock() - t0, 2)
        finally:
            if zr is not None:
                zr.close()
        yield ev("done", timings=timings, partial=result["partial"])
    except github.GitHubError as e:
        yield ev("error", code=e.code, message=e.message)
    except zipfile.BadZipFile:
        yield ev("error", code="bad_archive", message="The downloaded archive could not be read.")
    except Exception as e:  # keep the message short and free of internals
        yield ev("error", code="internal", message=f"Unexpected error ({type(e).__name__}).")
