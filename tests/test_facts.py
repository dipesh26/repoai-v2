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
        self.assertEqual(facts.intent("Explain this Repo"), "architecture")
        self.assertEqual([facts.intent(x) for x in labels], ["architecture", "issues", "dependencies", "improve"])
        self.assertIsNone(facts.intent("What does the function that loads packages from the server do here?"))
        text = {k: facts.build(k, ENTRY)[0] for k in ("architecture", "improve")}
        self.assertIn("src/a.py imports src/b.py", text["architecture"])
        self.assertIn("`src/a.py` only", text["improve"])
        self.assertEqual(facts.build("issues", {}), ("", []))
        self.assertIsNone(facts.written("issues", {}))

    def test_list_questions_are_written_from_data_with_no_model(self):
        repo = dict(ENTRY["repo"], techDebtChecks=["Circular imports", "Missing lockfile", "Missing automated tests"])
        repo["techDebtItems"] = [dict(repo["techDebtItems"][0], id="td-circular")]
        entry = {"repo": repo}

        def ask(question):
            with mock.patch.object(chat, "fetch", return_value="import os\nfrom flask import Flask\n"):
                events = list(chat.answer("o/r", "s" * 40, question, [], None, [], None, None, entry))
            return "".join(e["content"] for e in events if e["type"] == "token"), events

        text, events = ask("Find issues & tech debt")
        self.assertIn("I found 1 thing", text)
        self.assertIn("**1 circular import.**", text)
        self.assertIn("Also checked, with nothing found: missing lockfile, missing automated tests.", text)
        self.assertEqual(events[-1]["type"], "done")
        text, events = ask("Show key dependencies")
        self.assertIn("`flask`, imported 3 times, for example in `src/b.py`.", text)
        self.assertIn({"type": "citation", "path": "src/b.py", "startLine": 2, "endLine": 2}, events)

    def test_chip_answer_uses_the_facts_and_gets_sources(self):
        class Router:
            def __init__(self):
                self.prompt = ""

            def call(self, stage, prompt, n, **kw):
                if stage == "chat":
                    self.prompt = prompt
                return Reply("It uses `flask` to serve pages.", "gemini", "m")

        router = Router()
        tree = [{"path": p, "size": 40, "mode": "100644", "type": "blob"} for p in ("src/a.py", "src/b.py", "README.md")]
        with mock.patch.object(chat.github, "fetch_tree", return_value=(tree, False, 0)), \
                mock.patch.object(chat, "fetch", side_effect=lambda r, s, p: "from flask import Flask\n"):
            events = list(chat.answer("o/r", "s" * 40, "Explain architecture", [], None, [], router, None, ENTRY))
        self.assertIn("PROJECT FACTS", router.prompt)
        self.assertIn("src/a.py imports src/b.py", router.prompt)
        self.assertIn("It uses `flask`", "".join(e["content"] for e in events if e["type"] == "token"))
        self.assertEqual(next(e for e in events if e["type"] == "citation")["path"], "src/a.py")
