"""Turn what a person pastes into (owner/name, ref). Same rules as the frontend's parseGitHubUrl."""
import re

NAME = r"[A-Za-z0-9_.-]+"
_RX = re.compile(rf"^({NAME})/({NAME})(?:/tree/([A-Za-z0-9_./-]+))?/?$")


def parse_github_url(text):
    """Return (repo, ref_or_None), or None if the text is not a public GitHub repository address."""
    t = (text or "").strip()
    t = re.sub(r"^https?://", "", t, flags=re.I)
    t = re.sub(r"^www\.", "", t, flags=re.I)
    t = re.sub(r"^github\.com/", "", t, flags=re.I)
    t = re.sub(r"\.git/?$", "", t, flags=re.I)
    m = _RX.match(t)
    if not m:
        return None
    owner, name, ref = m.groups()
    if owner in (".", "..") or name in (".", ".."):
        return None
    if ref and ".." in ref:
        return None
    return f"{owner}/{name}", ref
