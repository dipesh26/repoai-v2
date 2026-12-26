"""A fake GitHub for tests: serves commits, the git file list and the archive from memory."""
import io
import json
import os
import threading
import urllib.parse
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678"


class MockGitHub:
    def __init__(self, files, tree_only=(), symlinks=(), submodules=(), truncated=False, sha=SHA, repo="o/r", empty=False, size_field=None):
        self.files, self.sha, self.repo, self.truncated = dict(files), sha, repo, truncated
        self.empty, self.size_field = empty, size_field
        self.tree_only, self.symlinks, self.submodules = list(tree_only), list(symlinks), list(submodules)
        self.requests = []
        name = repo.split("/")[1]
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for p, d in self.files.items():
                z.writestr(f"{name}-{sha}/{p}", d)
            for p in self.symlinks:
                z.writestr(f"{name}-{sha}/{p}", b"target")
        self.zip = buf.getvalue()
        entries = [{"path": p, "type": "blob", "size": len(d), "mode": "100644"} for p, d in self.files.items()]
        entries += [{"path": p, "type": "blob", "size": 10, "mode": "100644"} for p in self.tree_only]
        entries += [{"path": p, "type": "blob", "size": 6, "mode": "120000"} for p in self.symlinks]
        entries += [{"path": p, "type": "commit", "mode": "160000"} for p in self.submodules]
        self.tree = json.dumps({"truncated": self.truncated, "tree": entries}).encode()
        outer = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, code, body, ctype="application/json"):
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                path = urllib.parse.unquote(self.path.split("?")[0])
                outer.requests.append(path)
                base = f"/repos/{outer.repo}"
                if outer.empty and (path.startswith(base + "/commits/") or "/git/trees/" in path):
                    return self._send(409, b'{"message":"Git Repository is empty."}')
                if path.startswith(base + "/commits/"):
                    if "sha" in self.headers.get("Accept", ""):
                        return self._send(200, outer.sha.encode(), "text/plain")
                    return self._send(200, json.dumps({"sha": outer.sha}).encode())
                if path == base:
                    return self._send(200, json.dumps({
                        "default_branch": "main", "description": "A sample project", "stargazers_count": 5, "forks_count": 2,
                        "language": "Python", "license": {"spdx_id": "MIT"},
                        "size": 0 if outer.size_field is None else outer.size_field}).encode())
                if path == f"{base}/git/trees/{outer.sha}":
                    return self._send(200, outer.tree)
                if path == f"/{outer.repo}/archive/{outer.sha}.zip":
                    return self._send(200, outer.zip, "application/zip")
                self._send(404, b'{"message":"Not Found"}')

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"

    def __enter__(self):
        self._old = {k: os.environ.get(k) for k in ("REPOAI_API_BASE", "REPOAI_ZIP_BASE")}
        os.environ["REPOAI_API_BASE"] = self.url
        os.environ["REPOAI_ZIP_BASE"] = self.url
        return self

    def __exit__(self, *a):
        self.server.shutdown()
        self.server.server_close()
        for k, v in self._old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


PY_CORE = b"""from __future__ import annotations
import os
import requests
from . import util
from .sub import mod


def run():
    import lazy_only
    return util.helper()


class Core:
    def go(self):
        return mod.X
"""
SAMPLE_FILES = {
    "README.md": b"# sample\n",
    "pyproject.toml": b"[project]\nname='x'\n",
    "pkg/__init__.py": b"",
    "pkg/core.py": PY_CORE,
    "pkg/util.py": b"def helper():\n    return 1\n",
    "pkg/sub/__init__.py": b"",
    "pkg/sub/mod.py": b"X = 1\n\n\ndef make():\n    return X\n",
    "web/src/index.ts": b"import { a } from './util';\nimport React from 'react';\nexport function main() {}\n",
    "web/src/util.ts": b"export const a = () => 1;\n",
    "assets/logo.png": b"\x89PNG\0\0",
    "big/huge.py": b"x = 1\n" * 60000,
}


def sample(**kw):
    kw.setdefault("tree_only", ["generated/x.py"])
    kw.setdefault("symlinks", ["link.py"])
    kw.setdefault("submodules", ["vendor/sub"])
    return MockGitHub(SAMPLE_FILES, **kw)
