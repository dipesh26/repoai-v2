"""RepoAI v2 web app (FastAPI). Vercel finds `app` in this file."""
import hmac
import json
import os
import platform
import re
import time
import uuid
from importlib import metadata
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from repoai import pipeline
from repoai.config import VERSION

BASE = Path(__file__).parent
app = FastAPI(title="RepoAI v2", docs_url=None, redoc_url=None, openapi_url=None)
INSTANCE = uuid.uuid4().hex[:8]
STARTED = time.time()
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
REF_RE = re.compile(r"^[A-Za-z0-9_./-]{1,100}$")
STATIC = {"app.js": "text/javascript", "style.css": "text/css"}
NOBUF = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"}
_extractor = None


def clean(s):
    return re.sub(r"[^\x21-\x7E]", "", s or "")


def get_extractor():
    global _extractor
    if _extractor is None:
        from repoai.extract import Extractor
        _extractor = Extractor()
    return _extractor


def access_required():
    return bool(clean(os.environ.get("DEV_ACCESS_KEY")))


def access_ok(request):
    key = clean(os.environ.get("DEV_ACCESS_KEY"))
    if not key:
        return True
    return hmac.compare_digest(clean(request.headers.get("x-access-key", "")).encode(), key.encode())


def bad_target(repo, ref):
    if not REPO_RE.match(repo or "") or not REF_RE.match(ref or ""):
        return True
    if any(p in (".", "..") for p in repo.split("/")):
        return True
    return ".." in ref


@app.get("/")
def home():
    return FileResponse(BASE / "static" / "index.html", media_type="text/html")


@app.get("/static/{name}")
def static_file(name: str):
    if name not in STATIC:
        return JSONResponse({"error": "not found"}, status_code=404)
    return FileResponse(BASE / "static" / name, media_type=STATIC[name])


@app.get("/api/health")
def health():
    try:
        fastapi_version = metadata.version("fastapi")
    except Exception:
        fastapi_version = "unknown"
    return {"ok": True, "version": VERSION, "instance": INSTANCE, "instance_age_s": round(time.time() - STARTED, 1),
            "python": platform.python_version(), "fastapi": fastapi_version,
            "access_key_required": access_required(), "extractor": get_extractor().info()}


def _guard(request, repo, ref):
    if not access_ok(request):
        return JSONResponse({"error": "bad_key", "message": "The access key is missing or wrong."}, status_code=401)
    if bad_target(repo, ref):
        return JSONResponse({"error": "bad_request", "message": "Use a public repository as owner/name."}, status_code=400)
    return None


@app.get("/api/analyze")
def analyze(request: Request, repo: str, ref: str = "HEAD"):
    bad = _guard(request, repo, ref)
    if bad:
        return bad

    def stream():
        size = 0
        for ev in pipeline.analyze(repo, ref, extractor=get_extractor()):
            line = json.dumps(ev, separators=(",", ":")) + "\n"
            if ev["event"] == "result":
                size = len(line)
            yield line
        yield json.dumps({"event": "served", "result_mb": round(size / 1048576, 2), "instance": INSTANCE,
                          "pid": os.getpid(), "instance_age_s": round(time.time() - STARTED, 1)}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers=NOBUF)


@app.get("/api/analyze-once")
def analyze_once(request: Request, repo: str, ref: str = "HEAD"):
    """Same analysis, returned as one JSON document. Small repositories only (response size limit)."""
    bad = _guard(request, repo, ref)
    if bad:
        return bad
    result, error = None, None
    for ev in pipeline.analyze(repo, ref, extractor=get_extractor()):
        if ev["event"] == "result":
            result = ev["result"]
        elif ev["event"] == "error":
            error = ev
    if error:
        return JSONResponse({"error": error["code"], "message": error["message"]}, status_code=502)
    body = json.dumps(result, separators=(",", ":"))
    if len(body) > 4_000_000:
        return JSONResponse({"error": "too_large", "message": "Result is too large for one response. Use the streaming endpoint."},
                            status_code=413)
    return JSONResponse(result)
