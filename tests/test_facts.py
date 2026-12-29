"""The quick questions are answered from what the app computed."""
import unittest
from unittest import mock

from repoai import chat, facts
from repoai.ai.providers import Reply

ENTRY = {"insights": {"summary": [{"title": "What it is", "items": ["A demo."]}]},
         "repo": {"topFolders": [{"name": "src", "fileCount": 2}], "startHere": [{"path": "src/a.py"}],
                  "graphData": {"links": [{"source": "src/a.py", "target": "src/b.py"}]},
                  "mainPackages": [{"name": "flask", "importCount": 3, "usedIn": ["src/b.py"]}],
                  "rawFiles": {"requirements.txt": "flask==3"}, "techDebtChecks": ["Circular imports"],
                  "techDebtItems": [{"severity": "warning", "title": "1 circular import", "description": "d",
                                     "affectedFiles": [{"path": "src/a.py", "line": 2}]}]}}


class Facts(unittest.TestCase):
    def test_each_chip_has_its_own_data(self):
        labels = ["Explain architecture", "Find issues & tech debt", "Show key dependencies", "Suggest code improvements"]
        self.assertEqual([facts.intent(x) for x in labels], ["architecture", "issues", "dependencies", "improve"])
        self.assertIsNone(facts.intent("What does the function that loads packages from the server do here?"))
        text = {k: facts.build(k, ENTRY)[0] for k in ("architecture", "issues", "dependencies", "improve")}
        self.assertIn("src/a.py imports src/b.py", text["architecture"])
        self.assertIn("1 circular import", text["issues"])
        self.assertIn("were not checked", text["issues"])
        self.assertIn("flask: imported 3 times", text["dependencies"])
        self.assertIn("`src/a.py` only", text["improve"])
        self.assertEqual(facts.build("issues", {}), ("", []))

    def test_chip_answer_uses_the_facts_and_gets_sources(self):
        class Router:
            def __init__(self):
                self.prompt = ""

            def call(self, stage, prompt, n, **kw):
                self.prompt = prompt
                return Reply("It uses `flask` to serve pages.", "gemini", "m")

        router = Router()
        tree = [{"path": p, "size": 40, "mode": "100644", "type": "blob"} for p in ("src/a.py", "src/b.py", "README.md")]
        with mock.patch.object(chat.github, "fetch_tree", return_value=(tree, False, 0)), \
                mock.patch.object(chat, "fetch", side_effect=lambda r, s, p: "from flask import Flask\n"):
            events = list(chat.answer("o/r", "s" * 40, "Show key dependencies", [], None, [], router, None, ENTRY))
        self.assertIn("PROJECT FACTS", router.prompt)
        self.assertIn("flask==3", router.prompt)
        self.assertIn("It uses `flask`", "".join(e["content"] for e in events if e["type"] == "token"))
        self.assertEqual(next(e for e in events if e["type"] == "citation")["path"], "src/b.py")
