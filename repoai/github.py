"""GitHub access: resolve a commit, read the git file list, download the archive.
Base addresses can be overridden by environment variables (used by the tests)."""
import io
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

SHA_RE = re.compile(r"^[0-9a-f]{40}$")


def api_base():
    return os.environ.get("REPOAI_API_BASE", "https://api.github.com")


def zip_base():
    return os.environ.get("REPOAI_ZIP_BASE", "https://github.com")


def clean_secret(value):
    """Keep only visible ASCII. A pasted token can carry a hidden line break."""
    return re.sub(r"[^\x21-\x7E]", "", value or "")


class GitHubError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def _open(url, accept="application/vnd.github+json", timeout=30):
    headers = {"User-Agent": "repoai-v2", "Accept": accept}
    token = clean_secret(os.environ.get("GITHUB_TOKEN"))
    if token and url.startswith(api_base()):
        headers["Authorization"] = "Bearer " + token
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout)


def _wrap(e):
    e.close()
    if e.code == 409:
        return GitHubError("empty_repo", "This repository has no files.")
    if e.code == 404:
        return GitHubError("not_found", "Repository or reference not found. It may be private or misspelled.")
    if e.code in (403, 429):
        return GitHubError("rate_limited", "GitHub rate limit reached. Try again later.")
    return GitHubError("github_error", f"GitHub returned HTTP {e.code}.")


def resolve_sha(repo, ref):
    """Return the 40-character commit for a branch, tag, HEAD or a commit id."""
    if SHA_RE.match(ref):
        return ref
    try:
        return _sha_for(repo, ref)
    except urllib.error.HTTPError as e:
        if e.code == 409:                      # GitHub answers 409 for a repository with no commits
            raise _wrap(e)
        if e.code in (404, 422) and ref == "HEAD":
            e.close()
            try:
                with _open(f"{api_base()}/repos/{repo}") as r:
                    branch = json.loads(r.read()).get("default_branch")
                if branch:
                    return _sha_for(repo, branch)
            except urllib.error.HTTPError as e2:
                raise _wrap(e2)
        raise _wrap(e)
    except (urllib.error.URLError, TimeoutError) as e:
        raise GitHubError("network", f"Could not reach GitHub: {type(e).__name__}")


def _sha_for(repo, ref):
    url = f"{api_base()}/repos/{repo}/commits/{urllib.parse.quote(ref, safe='')}"
    with _open(url, accept="application/vnd.github.sha") as r:
        body = r.read().decode("utf-8", "replace").strip()
    if SHA_RE.match(body):
        return body
    sha = json.loads(body).get("sha", "")
    if not SHA_RE.match(sha):
        raise GitHubError("github_error", "GitHub did not return a commit id.")
    return sha


def fetch_repo_meta(repo):
    """Description, stars, forks, language, license, default branch. Never raises: returns {} on any problem."""
    try:
        with _open(f"{api_base()}/repos/{repo}") as r:
            d = json.loads(r.read())
        lic = d.get("license") or {}
        return {"description": d.get("description") or "", "stars": d.get("stargazers_count"), "forks": d.get("forks_count"),
                "language": d.get("language") or "", "license": lic.get("spdx_id") if isinstance(lic, dict) else None,
                "default_branch": d.get("default_branch")}
    except Exception:
        return {}


def fetch_tree(repo, sha):
    """Return (entries, truncated, response_bytes). Entries are files and submodules from the git list."""
    try:
        with _open(f"{api_base()}/repos/{repo}/git/trees/{sha}?recursive=1", timeout=60) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:                      # a resolved commit with no tree: nothing to analyse
            e.close()
            raise GitHubError("empty_repo", "This repository has no files.")
        raise _wrap(e)
    except (urllib.error.URLError, TimeoutError) as e:
        raise GitHubError("network", f"Could not reach GitHub: {type(e).__name__}")
    data = json.loads(body)
    entries = [{"path": t["path"], "size": t.get("size", 0), "mode": t.get("mode", ""), "type": t["type"]}
               for t in data.get("tree", []) if t.get("type") in ("blob", "commit")]
    return entries, bool(data.get("truncated")), len(body)


def download_zip(repo, sha, deadline, now=time.perf_counter):
    """Download the archive for the commit into memory. Stops if the time budget runs out."""
    buf = io.BytesIO()
    try:
        with _open(f"{zip_base()}/{repo}/archive/{sha}.zip", accept="application/zip", timeout=30) as r:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                buf.write(chunk)
                if now() > deadline:
                    raise GitHubError("time_budget", "The download did not finish inside the time budget.")
    except urllib.error.HTTPError as e:
        raise _wrap(e)
    except (urllib.error.URLError, TimeoutError) as e:
        raise GitHubError("network", f"Could not download the archive: {type(e).__name__}")
    return buf
