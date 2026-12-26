"""Rename our internal events to the stage names and event shapes the frontend's progress mapper expects."""

STAGE_NAMES = {
    "resolving": "resolving_commit", "listing": "fetching_tree", "downloading": "downloading_archive",
    "reading": "parsing_imports", "linking": "building_graph", "ai_files": "describing_files",
    "ai_overview": "writing_overview",
}


def translate(ev):
    """Return a list of events to send (possibly empty)."""
    k, t = ev.get("event"), ev.get("t")
    if k == "stage":
        out = {"event": "stage", "stage": STAGE_NAMES.get(ev["stage"], ev["stage"]), "t": t}
        if ev.get("commit"):
            out["commit"] = ev["commit"]
        return [out]
    if k == "listed":
        n = ev["files_in_git"]
        return [{"event": "progress", "stage": "fetching_tree", "done": n, "total": n, "detail": f"{n:,} files",
                 "truncated": bool(ev.get("truncated")), "t": t}]
    if k == "downloaded":
        return [{"event": "progress", "stage": "downloading_archive", "done": 1, "total": 1,
                 "detail": f"{ev['zip_mb']} MB", "t": t}]
    if k == "reading_start":
        return [{"event": "progress", "stage": "parsing_imports", "done": 0, "total": ev["source_files"], "t": t}]
    if k == "progress":
        return [{"event": "progress", "stage": "parsing_imports", "done": ev["read"], "total": ev["of"], "t": t}]
    if k == "ai_progress":
        return [{"event": "progress", "stage": "describing_files", "done": ev["done"], "total": ev["of"], "t": t}]
    if k == "ai_error":
        return [{"event": "insights_error", "message": ev["message"], "t": t}]
    if k in ("repo", "insights", "done", "error"):
        return [ev]
    return []
