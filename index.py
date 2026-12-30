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

from typing import Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel

from repoai import chat, frontend_stream, gate, github, local_summary, pipeline, userkey
from repoai.urls import parse_github_url
from repoai.ai import discovery
from repoai.ai.providers import GeminiClient, GroqClient, clean_key
from repoai.ai.router import Router
from repoai.ai.store import get_store
from repoai.config import BUSY_RETRY_S, CHAT_LOCAL_FILES, CHAT_PER_HOUR, LOCAL_FILE_CHARS, LOCAL_SUMMARY_FILES, LOCAL_SUMMARY_PER_HOUR, VERSION

BASE = Path(__file__).parent
app = FastAPI(title="RepoAI v2", docs_url=None, redoc_url=None, openapi_url=None)
ALLOWED_ORIGINS = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "http://localhost:8080,http://127.0.0.1:8080").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["GET", "POST", "OPTIONS"],
                   allow_headers=["authorization", "content-type", "x-access-key", *userkey.HEADERS], max_age=600)
INSTANCE = uuid.uuid4().hex[:8]
STARTED = time.time()
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
REF_RE = re.compile(r"^[A-Za-z0-9_./-]{1,100}$")
STATIC = {"app.js": "text/javascript", "style.css": "text/css"}
NOBUF = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"}
_extractor = None
_models = {"at": 0.0, "infos": None, "source": ""}
_store = None


def clean(s):
    return re.sub(r"[^\x21-\x7E]", "", s or "")


def get_extractor():
    global _extractor
    if _extractor is None:
        from repoai.extract import Extractor
        _extractor = Extractor()
    return _extractor


def ai_clients():
    clients = {}
    if clean_key(os.environ.get("GEMINI_API_KEY")):
        clients["gemini"] = GeminiClient(os.environ["GEMINI_API_KEY"])
    if clean_key(os.environ.get("GROQ_API_KEY")):
        clients["groq"] = GroqClient(os.environ["GROQ_API_KEY"])
    return clients


def model_infos(clients):
    """Discovered models, cached for 6 hours per server instance. Falls back to the known list if listing fails."""
    if _models["infos"] is None or time.time() - _models["at"] > 6 * 3600:
        try:
            _models["infos"], _models["source"] = discovery.discover(clients), "live model list"
        except Exception:
            _models["infos"], _models["source"] = discovery.default_infos(clients), "built-in list (live list failed)"
        _models["at"] = time.time()
    return _models["infos"]


def shared_store():
    global _store
    _store = _store or get_store()
    return _store


def make_router():
    clients = ai_clients()
    if not clients:
        return None
    infos = model_infos(clients)
    limits = {(i.provider, i.id): i.limits for i in infos if i.limits}
    return Router(clients, discovery.build_chains(infos), limits, shared_store())


def router_for(request):
    """The visitor's own key when sent (never mixed with ours), else our keys."""
    return userkey.from_headers(request.headers) or make_router()


@app.exception_handler(userkey.BadUserKey)
def bad_user_key(request, exc):
    return JSONResponse({"error": "bad_user_key", "message": str(exc)}, status_code=400)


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
            "access_key_required": access_required(), "extractor": get_extractor().info(),
            "store": store_status(), "login_check": gate.auth_settings() is not None}


def store_status():
    """Which store is in use, and whether a write and read really work."""
    store = shared_store()
    try:
        store.set("health", "1", 60)
        ok = store.get("health") == "1"
    except Exception:
        ok = False
    return {"type": type(store).__name__, "ok": ok}


def legacy_closed():
    """The older GET endpoints have no limits, so on Vercel they work only while the access key is set."""
    return bool(os.environ.get("VERCEL")) and not access_required()


def _guard(request, repo, ref):
    if legacy_closed():
        return JSONResponse({"error": "not found"}, status_code=404)
    if not access_ok(request):
        return JSONResponse({"error": "bad_key", "message": "The access key is missing or wrong."}, status_code=401)
    if bad_target(repo, ref):
        return JSONResponse({"error": "bad_request", "message": "Use a public repository as owner/name."}, status_code=400)
    return None


@app.get("/api/models")
def models(request: Request):
    if not access_ok(request):
        return JSONResponse({"error": "bad_key", "message": "The access key is missing or wrong."}, status_code=401)
    clients = ai_clients()
    if not clients:
        return {"keys": [], "message": "No AI keys are set on the server."}
    infos = model_infos(clients)
    return {"keys": sorted(clients), "source": _models["source"], "store": type(_store or get_store()).__name__,
            "chains": {k: [m for _, m in v] for k, v in discovery.build_chains(infos).items()},
            "models": [{"provider": i.provider, "id": i.id, "decision": i.decision, "tier": i.tier, "reason": i.reason}
                       for i in infos]}


@app.get("/api/analyze")
def analyze(request: Request, repo: str, ref: str = "HEAD", ai: int = 1):
    bad = _guard(request, repo, ref)
    if bad:
        return bad
    router = make_router() if ai else None

    def stream():
        size = 0
        for ev in pipeline.analyze(repo, ref, extractor=get_extractor(), router=router):
            line = json.dumps(ev, separators=(",", ":")) + "\n"
            if ev["event"] == "result":
                size = len(line)
            yield line
        yield json.dumps({"event": "served", "result_mb": round(size / 1048576, 2), "instance": INSTANCE,
                          "pid": os.getpid(), "instance_age_s": round(time.time() - STARTED, 1)}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers=NOBUF)


class AnalyzeBody(BaseModel):
    url: str
    ref: Optional[str] = None
    ai: bool = True
    fresh: bool = False


@app.post("/api/repos/analyze")
def analyze_repo(request: Request, body: AnalyzeBody):
    """The endpoint the RepoAI frontend calls. Streams newline-separated JSON events."""
    if not access_ok(request):
        return JSONResponse({"error": "bad_key", "message": "The access key is missing or wrong."}, status_code=401)
    parsed = parse_github_url(body.url)
    if not parsed:
        return JSONResponse({"error": "bad_url", "message": "Use a public GitHub repository address, such as https://github.com/owner/name."},
                            status_code=400)
    repo, url_ref = parsed
    ref = body.ref or url_ref or "HEAD"
    if bad_target(repo, ref):
        return JSONResponse({"error": "bad_url", "message": "That repository address or branch is not valid."}, status_code=400)
    own = userkey.from_headers(request.headers)      # checked before anything is spent
    store = shared_store()
    try:
        sha = github.resolve_sha(repo, ref)
    except github.GitHubError as e:
        return ndjson([{"event": "error", "code": e.code, "message": e.message, "t": 0}])
    if not body.fresh:
        entry = gate.load(store, repo, sha)
        if entry and (not body.ai or entry.get("insights")):
            return ndjson(gate.replay(entry, body.ai))

    lock = gate.Lock(store)
    if not lock.acquire():
        return too_many("busy", "Another repository is being analysed. Try again shortly.", BUSY_RETRY_S)
    try:
        uid = gate.user_id(store, request.headers.get("authorization"))
        ip = gate.client_ip(request.headers, request.client.host if request.client else "")
        wait = gate.take_limit(store, uid, ip)
        if wait:
            lock.release()
            return too_many("limit", "The hourly analysis limit is used up.", wait)
        router = (own or make_router()) if body.ai else None
    except Exception:
        lock.release()
        raise

    def events():
        # the commit is already resolved, so the pipeline is given the commit id
        for ev in pipeline.analyze(repo, sha, extractor=get_extractor(), router=router, emit="frontend",
                                   on_index=lambda found: gate.save_index(store, repo, sha, found)):
            yield from frontend_stream.translate(ev)

    return ndjson(gate.record(events(), store, repo, sha, lock, keep_ai=own is None))


class ChatBody(BaseModel):
    repoId: str
    commitSha: str
    message: str
    sessionId: str = ""
    fileContext: str | None = None
    history: list = []


@app.post("/api/chat")
def chat_route(body: ChatBody, request: Request):
    if not access_ok(request):
        return JSONResponse({"error": "bad_key"}, status_code=401)
    parsed = parse_github_url(body.repoId)
    message = body.message.strip()
    if not parsed or not github.SHA_RE.match(body.commitSha) or not message or len(message) > 4000:
        return JSONResponse({"error": "bad_request", "message": "A repository, commit and question are needed."}, status_code=400)
    repo, sha = parsed[0], body.commitSha
    router = router_for(request)
    history = clean_history(body.history)
    store = shared_store()
    limited = chat_limit(store, request)
    if limited:
        return limited
    entry = gate.load(store, repo, sha) or {}
    start_here = [s.get("path") for s in entry.get("repo", {}).get("startHere", [])]
    return ndjson(chat.answer(repo, sha, message, history, body.fileContext, start_here, router,
                              gate.load_index(store, repo, sha), entry))


def clean_history(history):
    return [{"role": h["role"], "content": str(h.get("content", ""))[:4000]} for h in history[-8:]
            if isinstance(h, dict) and h.get("role") in ("user", "assistant")]


def chat_limit(store, request):
    """Count one question. Returns the 429 reply when the hourly limit is used up, else None."""
    uid = gate.user_id(store, request.headers.get("authorization"))
    ip = gate.client_ip(request.headers, request.client.host if request.client else "")
    wait = gate.take_limit(store, uid, ip, bucket="chat", limit=CHAT_PER_HOUR)
    return too_many("limit", "The hourly question limit is used up.", wait) if wait else None


class LocalFile(BaseModel):
    path: str
    content: str


class LocalChatBody(BaseModel):
    message: str
    files: list[LocalFile]
    sessionId: str = ""
    fileContext: str | None = None
    history: list = []


@app.post("/api/chat/local")
def local_chat_route(body: LocalChatBody, request: Request):
    """Chat about a local folder. The file contents are used for this answer only."""
    if not access_ok(request):
        return JSONResponse({"error": "bad_key"}, status_code=401)
    message = body.message.strip()
    bad_path = any(not f.path or len(f.path) > 300 or any(x in f.path for x in ("\n", "\r", "[[", "]]")) for f in body.files)
    if (not message or len(message) > 4000 or not body.files or len(body.files) > CHAT_LOCAL_FILES or bad_path
            or any(len(f.content) > LOCAL_FILE_CHARS for f in body.files)):
        return JSONResponse({"error": "bad_request", "message": f"Send a question and 1 to {CHAT_LOCAL_FILES} text files."}, status_code=400)
    limited = chat_limit(shared_store(), request)
    if limited:
        return limited
    files = {f.path: f.content for f in body.files}
    return ndjson(chat.answer_local(files, message, clean_history(body.history), body.fileContext, router_for(request)))


class LocalSummaryBody(BaseModel):
    name: str
    paths: list[str]
    files: list[LocalFile]


@app.post("/api/summary/local")
def local_summary_route(body: LocalSummaryBody, request: Request):
    """Summary and README draft for a local folder. The file contents are not kept."""
    if not access_ok(request):
        return JSONResponse({"error": "bad_key"}, status_code=401)
    name = body.name.strip()[:100]
    every = body.paths + [f.path for f in body.files]
    if (not name or len(body.paths) > 5000 or not 1 <= len(body.files) <= LOCAL_SUMMARY_FILES
            or any(not p or len(p) > 300 or "\n" in p or "\r" in p for p in every)
            or any(len(f.content) > LOCAL_FILE_CHARS for f in body.files)):
        return JSONResponse({"error": "bad_request", "message": f"Send file names and 1 to {LOCAL_SUMMARY_FILES} text files."},
                            status_code=400)
    store = shared_store()
    uid = gate.user_id(store, request.headers.get("authorization"))
    ip = gate.client_ip(request.headers, request.client.host if request.client else "")
    wait = gate.take_limit(store, uid, ip, bucket="sum", limit=LOCAL_SUMMARY_PER_HOUR)
    if wait:
        return too_many("limit", "The hourly summary limit is used up.", wait)
    router = router_for(request)
    if router is None:
        return JSONResponse({"error": "ai_unavailable", "message": "The summary is not available right now."}, status_code=503)
    try:
        return local_summary.build(name, body.paths, {f.path: f.content for f in body.files}, get_extractor(), router)
    except Exception as e:
        print(f"local summary failed: {type(e).__name__}")
        if getattr(router, "own_key", False):
            return JSONResponse({"error": "bad_user_key", "message": userkey.REJECTED}, status_code=400)
        return JSONResponse({"error": "ai_unavailable", "message": "No summary could be written. Try again shortly."},
                            status_code=503)


def ndjson(events):
    lines = (json.dumps(ev, separators=(",", ":")) + "\n" for ev in events)
    return StreamingResponse(lines, media_type="application/x-ndjson", headers=NOBUF)


def too_many(error, message, retry_after_s):
    return JSONResponse({"error": error, "message": message, "retryAfterS": retry_after_s}, status_code=429,
                        headers={"Retry-After": str(retry_after_s)})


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
