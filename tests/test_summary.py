"""The plain-language summary: what is shown to the model and which sentences survive the check."""
import unittest

from repoai.ai import summary

PATHS = ["README.md", "src/app/main.py", "src/db.py"]
FACTS = "README: Demo uses Flask to serve pages. def run_server():"
ANSWER = """## What it is
Demo is a small web app. It serves pages with `Flask`.
## What it can do
- Starts with `run_server`.
- Sends mail with `send_mail`.
## How it works
`src/app/main.py` reads from `src/db.py`. Then `magic.py` does the rest.
## Secrets
This section is not one we asked for.
"""


class Summary(unittest.TestCase):
    def test_sections_are_kept_and_invented_names_removed(self):
        sections, removed = summary.clean(ANSWER, PATHS, {"run_server"}, FACTS)
        self.assertEqual([s["title"] for s in sections], ["What it is", "What it can do", "How it works"])
        self.assertEqual(sections[0]["items"], ["Demo is a small web app. It serves pages with `Flask`."])
        self.assertEqual(sections[1], {"title": "What it can do", "bullets": True, "items": ["Starts with `run_server`."]})
        self.assertEqual(sections[2]["items"], ["`src/app/main.py` reads from `src/db.py`."])
        self.assertEqual(removed, 2)

    def test_emphasis_marks_are_removed_but_patterns_kept(self):
        sections, _ = summary.clean("## What it is\nA *manifest* lists `*.py` and `*.go` files.", ["a.py"], set(), "*.py *.go")
        self.assertEqual(sections[0]["items"], ["A manifest lists `*.py` and `*.go` files."])

    def test_material_stays_small_and_skips_test_folders(self):
        files = {"README.md": b"# Demo\n" + b"words " * 3000, "src/a.py": b"x = 1\n" * 500, "tests/t.py": b"SECRET_IN_TEST = 1"}
        repo = {"topFolders": [{"name": "src", "fileCount": 1}], "languageBreakdown": [{"language": "Python", "share": 100}]}
        ctx = {"paths": list(files), "read": files.get, "external": {}, "key_files": [{"path": "src/a.py"}, {"path": "tests/t.py"}]}
        text = summary.material(repo, ctx)
        self.assertLessEqual(len(text), summary.PROMPT_CHARS)
        self.assertIn("Code file src/a.py", text)
        self.assertNotIn("SECRET_IN_TEST", text)


class Folders(unittest.TestCase):
    def test_folder_descriptions_come_from_the_organised_section(self):
        sections = [{"title": "How it is organised", "bullets": True,
                     "items": ["`cmd` \u2013 entry points.", "`pkg/`: core code.", "`nope` - x.", "Plain line."]}]
        self.assertEqual(summary.folder_descriptions(sections, {"cmd", "pkg"}), {"cmd": "entry points.", "pkg": "core code."})


class NoTalkAboutTheInput(unittest.TestCase):
    def test_sentences_about_the_material_are_dropped(self):
        sections, _ = summary.clean("## What it is\nA tool.\n## How it works\nThe provided material does not show the flow.",
                                    [], set(), "")
        self.assertEqual([s["title"] for s in sections], ["What it is"])
