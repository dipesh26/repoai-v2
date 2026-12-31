"""A generated README for a project that has none, or only a very short one.

The wording comes from the checked summary (no extra AI call). Commands come from the project's own files,
so a section appears only when a file supports it. The original README is never changed.
"""
import json
import posixpath
import re

SHORT_WORDS = 150
TITLES = {"What it can do": "Features", "How it works": "How it works", "How it is organised": "Project structure",
          "Built with": "Built with", "Where to start": "Where to start"}


def is_short(text):
    """Fewer than about 150 words once badges, images, HTML, headings and link addresses are taken away."""
    t = re.sub(r"<!--.*?-->|<[^>]+>|!\[[^\]]*\]\([^)]*\)", " ", text or "", flags=re.S)
    t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"(?m)^\s*#{1,6}\s.*$", " ", t)
    return len(re.findall(r"[A-Za-z0-9][\w'-]*", t)) < SHORT_WORDS


def _text(read, path):
    data = read(path)
    return data.decode("utf-8", "replace") if data else ""


def setup(paths, read):
    """(needs, install commands, run/build/test commands), each taken from a file at the top of the project."""
    top = {p for p in paths if "/" not in p}
    needs, install, run = [], [], []
    if "package.json" in top:
        try:
            pkg = json.loads(_text(read, "package.json") or "{}")
        except ValueError:
            pkg = {}
        pm = next((m for f, m in (("pnpm-lock.yaml", "pnpm"), ("yarn.lock", "yarn"), ("bun.lockb", "bun"),
                                  ("bun.lock", "bun")) if f in top), "npm")
        node = (pkg.get("engines") or {}).get("node") if isinstance(pkg, dict) else None
        needs.append(f"Node.js {node}" if node else "Node.js")
        if pm != "npm":
            needs.append(pm)
        install.append(f"{pm} install")
        scripts = pkg.get("scripts") if isinstance(pkg, dict) else None
        run += [f"{pm} run {s}" for s in ("dev", "start", "build", "test") if s in (scripts or {})]
    python = top & {"requirements.txt", "pyproject.toml", "setup.py"}
    if python:
        version = re.search(r'requires-python\s*=\s*["\']([^"\']+)', _text(read, "pyproject.toml")) \
            if "pyproject.toml" in top else None
        needs.append(f"Python {version[1]}" if version else "Python")
        install.append("pip install -r requirements.txt" if "requirements.txt" in top else "pip install .")
        run += [f"python {f}" for f in ("main.py", "app.py", "manage.py") if f in top][:1]
    if "go.mod" in top:
        version = re.search(r"(?m)^go\s+([\d.]+)", _text(read, "go.mod"))
        needs.append(f"Go {version[1]} or newer" if version else "Go")
        install.append("go mod download")
        run += ["go build ./...", "go test ./..."]
    if "Makefile" in top:
        targets = re.findall(r"(?m)^([A-Za-z][\w-]*)\s*:(?!=)", _text(read, "Makefile"))
        run += [f"make {t}" for t in ("install", "build", "run", "test") if t in targets]
    if "Dockerfile" in top:
        run.append(f"docker build -t app .")
    return needs, install, list(dict.fromkeys(run))


def split_original(text):
    """(header, rest): the project's own title, logo, badges and opening text, then its own sections."""
    lines, fenced = (text or "").replace("\r", "").split("\n"), False
    for i, line in enumerate(lines):
        if line.lstrip().startswith("```"):
            fenced = not fenced
        elif not fenced and re.match(r"##\s", line):
            return "\n".join(lines[:i]).strip(), "\n".join(lines[i:]).strip()
    return "\n".join(lines).strip(), ""


def _plain(text):
    """Ordinary prose: no highlighted code names."""
    return re.sub(r"`([^`]*)`", r"\1", text)


def build(name, sections, paths, read, description=""):
    """The whole draft as Markdown.

    What the project already wrote is kept exactly: its header comes first and its own sections last. The
    generated sections go in between, leaving out any heading the project already has.
    """
    by_title = {s["title"]: s for s in sections}
    top = sorted(p for p in paths if "/" not in p)
    original = next((p for p in top if p.lower().startswith("readme") and p.lower().endswith((".md", ".markdown"))), None)
    header, rest = split_original(_text(read, original)) if original else ("", "")
    header = re.sub(r"(\n\s*(-{3,}|\*{3,}|_{3,}))+\s*$", "", header)
    have = {h.strip().lower() for h in re.findall(r"(?m)^#{2,3}\s+(.+)$", rest)}

    out = []
    titled = re.search(r"(?m)^#\s|<h1", header) or re.search(r"!\[|<img", header)     # a logo already names it
    if not titled:
        out += [f"# {name}", ""]
    if header:
        out += [header, ""]
    intro = by_title.get("What it is", {}).get("items") or ([description] if description and not header else [])
    for item in intro:
        out += [_plain(item), ""]
    out += ["----", ""]

    def add(heading, body):
        if heading.lower() not in have:
            out.extend([f"## {heading}", ""] + body + [""])

    def section(title):
        s = by_title.get(title)
        if not s:
            return
        items = [_plain(x) for x in s["items"] if not x.lstrip("`* ").lower().startswith("readme")]
        add(TITLES[title], [f"- {x}" for x in items] if s["bullets"] else ["\n\n".join(items)])

    section("What it can do")
    needs, install, run = setup(paths, read)
    if needs:
        add("Requirements", [f"- {n}" for n in needs])
    if install:
        add("Installation", ["From a copy of this project:", "", "```bash"] + install + ["```"])
    if run:
        add("Running and testing", ["```bash"] + run + ["```"])
    for title in ("How it works", "How it is organised", "Built with", "Where to start"):
        section(title)
    if not by_title:
        add("Files", [f"- {p}" for p in top[:15]])
    if rest:
        out += ["----", "", rest, ""]
        have |= {"contributing"} if re.search(r"(?i)contribut", rest) else set()
    for heading, pattern in (("Contributing", r"contributing"), ("License", r"licen[cs]e|copying")):
        found = next((p for p in top if re.match(pattern, posixpath.basename(p), re.I)), None)
        if found:
            add(heading, [f"See [{found}]({found})."])
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip() + "\n"
