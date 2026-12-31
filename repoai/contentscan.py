"""Tech debt checks that need file contents: secret-looking strings, leftovers and unused npm packages.

Runs while the code files are read. A secret's value is never kept or shown, only its file, line and kind.
"""
import json
import posixpath
import re

from .config import LOW_PRIORITY_DIRS

MAX_PLACES = 50
TEST_DIRS = set(LOW_PRIORITY_DIRS) | {"test", "tests", "__tests__", "__mocks__", "fixtures", "testdata", "examples", "vendor",
                                   "testing", "testcerts", "samples"}
SECRETS = [("private key", r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), ("Google API key", r"AIza[\w-]{35}"),
           ("Groq API key", r"gsk_[A-Za-z0-9]{40,}"), ("GitHub token", r"gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{60,}"),
           ("API secret key", r"\bsk-[A-Za-z0-9_-]{32,}"), ("Supabase secret key", r"sb_secret_[\w-]{20,}"),
           ("AWS access key", r"\bAKIA[0-9A-Z]{16}\b")]
ASSIGNED = re.compile(r"""(?i)\b(api_?key|secret_?key|client_?secret|private_?key|auth_?token|password)\b["']?\s*[:=]\s*["']([^"'\s${}<>]{12,})["']""")
PLACEHOLDER = re.compile(r"(?i)example|placeholder|your|xxx|\*\*\*|dummy|test|sample|changeme|fake|mock|password|process\.env")
SECRET_RE = re.compile("|".join(f"(?P<s{i}>{rx})" for i, (_, rx) in enumerate(SECRETS)))
TODO = re.compile(r"(?m)(?:^|[ \t])(?://|#|/\*|\*)[ \t]*(TODO|FIXME|HACK)\b")
DEBUG = re.compile(r"(?m)^[ \t]*(debugger;?[ \t\r]*$|console\.log\()")
# A package counts as used when its name is written anywhere in the code, e.g. a Babel plugin listed as a string.
IMPORTED = re.compile(rb"""["'`]((?:@[\w.-]+/)?[A-Za-z][\w.-]*)(?=["'`/])""")
SECRET_MARKS = (b"AIza", b"gsk_", b"ghp_", b"gho_", b"ghu_", b"ghs_", b"ghr_", b"github_pat_", b"sk-", b"sb_secret_",
                b"AKIA", b"PRIVATE KEY")
ASSIGNED_MARKS = (b"api_key", b"apikey", b"secret", b"private_key", b"privatekey", b"auth_token", b"authtoken", b"password")
BUILD_TOOLS = {"typescript", "vite", "webpack", "eslint", "prettier", "tailwindcss", "postcss", "autoprefixer"}
CHECKS = ["Secret-looking strings", "TODO and debug leftovers", "Unused npm dependencies"]


class ContentScan:
    def __init__(self):
        self.secrets, self.todos, self.debugs = [], [], []
        self.totals = {"secrets": 0, "todos": 0, "debugs": 0}
        self.imported = set()
        self.folders = set()

    def _add(self, kind, places, path, line, detail):
        self.totals[kind] += 1
        if len(places) < MAX_PLACES:
            places.append({"path": path, "line": line, "detail": detail})

    def add(self, path, data):
        js = posixpath.splitext(path)[1].lower() in (".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs")
        if js:
            self.folders.add(path[: path.rfind("/") + 1])
            self.imported.update(m.decode("utf-8", "replace") for m in IMPORTED.findall(data))
        sample = bool(TEST_DIRS & set(path.split("/")[:-1])) or bool(
            re.search(r"[._-](test|spec)\.|_test\.|^test_", posixpath.basename(path)))
        # Plain substring checks first: most files hold none of these, and large repositories have many files.
        todo = b"TODO" in data or b"FIXME" in data or b"HACK" in data
        debug = js and not sample and not path.startswith(("scripts/", "tools/")) and (
            b"console.log" in data or b"debugger" in data)
        key = not sample and any(m in data for m in SECRET_MARKS)
        low = b"" if sample else data.lower()
        assigned = any(m in low for m in ASSIGNED_MARKS)
        if not (todo or debug or key or assigned):
            return
        text = data.decode("utf-8", "replace")

        def places(rx):
            line, at = 1, 0
            for m in rx.finditer(text):
                line, at = line + text.count("\n", at, m.start(m.lastindex or 0)), m.start(m.lastindex or 0)
                start = text.rfind("\n", 0, at) + 1
                end = text.find("\n", at)
                if (len(text) if end < 0 else end) - start <= 2000:      # not minified or generated text
                    yield line, m

        found = set()
        if key:
            for line, m in places(SECRET_RE):
                found.add(line)
                self._add("secrets", self.secrets, path, line, SECRETS[int(m.lastgroup[1:])][0])
        if assigned:
            for line, m in places(ASSIGNED):
                if line not in found and not PLACEHOLDER.search(m.group(2)):
                    self._add("secrets", self.secrets, path, line, "a value assigned to " + m.group(1))
        if debug:
            for line, _ in places(DEBUG):
                self._add("debugs", self.debugs, path, line, "console.log or debugger")
        if todo:
            for line, m in places(TODO):
                self._add("todos", self.todos, path, line, m.group(1) + " comment")

    def _unused(self, config_text):
        """Runtime dependencies no code file in that package imports, and no script or config mentions."""
        out, mentioned = [], "\n".join(t for p, t in config_text.items() if posixpath.basename(p) != "package.json")
        for path, text in sorted(config_text.items()):
            if posixpath.basename(path) != "package.json" or TEST_DIRS & set(path.split("/")[:-1]):
                continue
            try:
                data = json.loads(text)
                names, scripts = list(data.get("dependencies") or {}), " ".join((data.get("scripts") or {}).values())
            except (ValueError, AttributeError, TypeError):
                continue
            folder = path[: -len("package.json")]
            if folder not in self.folders and not any(f.startswith(folder) for f in self.folders):
                continue                            # no code was read under this package, so nothing can be said
            out += [{"path": path, "detail": n} for n in names
                    if n not in self.imported and n not in BUILD_TOOLS and not n.startswith("@types/")
                    and n not in scripts and n not in mentioned]
        return out

    def results(self, paths, config_text, complete):
        """(items, checks). Unused packages are reported only when every wanted file was read."""
        def item(item_id, severity, title, description, places):
            return {"id": item_id, "severity": severity, "title": title, "description": description,
                    "file": places[0]["path"], "affectedFiles": places[:MAX_PLACES]}

        def plural(n, word):
            return f"{n:,} {word}{'s' if n != 1 else ''}"

        items, checks = [], CHECKS[:2]
        env = [{"path": p} for p in paths if re.fullmatch(r"\.env(\.(local|production|development))?", posixpath.basename(p))
               and not TEST_DIRS & set(p.split("/")[:-1])]
        if env:
            items.append(item("td-env-file", "warning", plural(len(env), "environment file") + " committed",
                              "These files often hold passwords or keys. Check them and keep them out of Git.", env))
        if self.secrets:
            items.append(item("td-secrets", "critical", plural(self.totals["secrets"], "secret-looking string"),
                              "Possible keys or passwords written in code. Check each one; some may be harmless. Values are not shown.",
                              self.secrets))
        if self.debugs:
            items.append(item("td-debug", "info", plural(self.totals["debugs"], "debug statement"),
                              "console.log or debugger lines left in the code.", self.debugs))
        if self.todos:
            items.append(item("td-todos", "info", plural(self.totals["todos"], "TODO or FIXME comment"),
                              "Work the authors marked as unfinished.", self.todos))
        if complete:
            checks = CHECKS
            unused = self._unused(config_text)
            if unused:
                items.append(item("td-unused-deps", "info", f"{len(unused)} possibly unused " + ("dependencies" if len(unused) != 1 else "dependency"),
                                  "Listed in package.json but no import was found: " + ", ".join(u["detail"] for u in unused[:12])
                                  + ". Stylesheets and other files are not searched.", unused))
        return items, checks
