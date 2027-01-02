"""The second-model check: what it removes, and that nothing is lost when it cannot be asked."""
import unittest

from repoai import chat
from repoai.ai import factcheck, summary
from repoai.ai.providers import Reply

SHOWN = {"a.py": {1: "def save_user(u):", 2: "    db.write(u)"}}
ANSWER = "`save_user` writes the user.\n\nIt also emails them. It takes one user.\nSOURCES: [[a.py:1-2]]"


class Router:
    def __init__(self, verdict, answer=ANSWER):
        self.verdict, self.answer, self.checks = verdict, answer, []

    def call(self, stage, prompt, n, **kw):
        if stage != "check":
            return Reply(self.answer, "gemini", "writer")
        self.checks.append(prompt)
        if self.verdict is None:
            raise OSError("down")
        return Reply(self.verdict if len(self.checks) > 1 else "NONE", "gemini", "checker")


def ask(router):
    events = list(chat.respond("p", "q", [], SHOWN, [], {"a.py"}, router))
    return "".join(e["content"] for e in events if e["type"] == "token"), events


class Check(unittest.TestCase):
    def test_unsupported_sentence_is_removed_with_two_checks_at_most(self):
        router = Router("1")
        text, events = ask(router)
        self.assertEqual(text.split("\n\n"), ["`save_user` writes the user.", "It takes one user."])
        self.assertEqual(len(router.checks), 2)
        self.assertIn("db.write(u)", router.checks[0])
        self.assertEqual(next(e for e in events if e["type"] == "check")["removedSentences"], 1)

    def test_no_checker_means_the_answer_is_shown_as_it_is(self):
        for verdict in (None, "I think sentence one is fine, maybe."):
            text, events = ask(Router(verdict))
            self.assertIn("It also emails them.", text)
            self.assertEqual(events[-1]["type"], "done")
            self.assertNotIn("check", text.lower())

    def test_confused_checker_is_ignored(self):
        self.assertEqual(factcheck.unsupported(Router("1,2,3", ""), ["a", "b", "c"], "m"), set())

    def test_summary_keeps_its_first_section(self):
        sections = [{"title": "What it is", "bullets": False, "items": ["A tool."]},
                    {"title": "How it works", "bullets": False, "items": ["It reads. It flies."]}]

        class Judge:
            def call(self, stage, prompt, n, **kw):
                return Reply("3", "g", "m")

        self.assertEqual([s["items"] for s in summary.double_check(Judge(), sections, "m")], [["A tool."], ["It reads."]])
