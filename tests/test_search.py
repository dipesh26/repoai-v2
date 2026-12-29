"""Search for chat: names beat file names, common words count for little, imports are followed."""
import json
import unittest
from unittest import mock

from repoai import chat, gate, pipeline, search
from repoai.ai.providers import Reply
from repoai.ai.router import AllModelsUnavailable
from repoai.ai.store import MemoryStore
from tests.helpers import MockGitHub

INDEX = {"s": {"a/x1.py": ["login_user", "Session"], "a/x2.py": ["render"], "a/x3.py": ["check_token"],
               "tests/t.py": ["login_user"], **{f"a/n{i}.py": ["user_thing"] for i in range(20)}},
         "e": {"a/x1.py": ["a/x3.py"], "a/x2.py": ["a/x1.py"]}}


class Search(unittest.TestCase):
    def test_a_defined_name_wins_and_imports_are_followed(self):
        sizes = {p: 10 for p in INDEX["s"]}
        got = chat.pick_files(sizes, chat.terms(["Where is the login of a user handled?"]), None, [], INDEX)
        self.assertEqual(got[0], "a/x1.py")                     # its file name says nothing about logging in
        self.assertIn("a/x3.py", got)                           # imported by the best match
        self.assertIn("a/x2.py", got)                           # imports the best match

    def test_words_inside_names(self):
        self.assertEqual(search.words_of("loginUserByHTTPToken"), ["login", "user", "by", "http", "token"])

    def test_word_endings_match(self):
        self.assertIn("pars", chat.terms(["How are options parsed?"]))
        self.assertIn("src/parser.py", chat.pick_files({"src/parser.py": 5}, chat.terms(["How is it parsed?"]), None, []))

    def test_index_is_built_by_the_analysis_and_survives_the_store(self):
        files = {"m/a.py": b"from m import b\ndef one():\n    pass\n", "m/b.py": b"def two():\n    pass\n"}
        seen = []
        with MockGitHub(files) as m:
            list(pipeline.analyze("o/r", "HEAD", emit="frontend", on_index=seen.append))
        self.assertEqual(seen[0]["s"], {"m/a.py": ["one"], "m/b.py": ["two"]})
        self.assertEqual(seen[0]["e"], {"m/a.py": ["m/b.py"]})
        store = MemoryStore()
        gate.save_index(store, "o/r", "s" * 40, seen[0])
        self.assertEqual(gate.load_index(store, "o/r", "s" * 40), seen[0])

    def test_full_large_models_get_a_smaller_second_try(self):
        sizes = []

        class Router:
            def call(self, stage, prompt, n, **kw):
                sizes.append(len(prompt))
                if len(sizes) == 1:
                    raise AllModelsUnavailable([])
                return Reply("Fine.", "groq", "m")

        shown = {"a.py": {i: "x" * 100 for i in range(1, 300)}}
        events = list(chat.respond("p", "q", [], shown, [], set(), Router()))
        self.assertLess(sizes[1], sizes[0] / 2)
        self.assertEqual(events[-1]["type"], "done")

    def test_label_at_the_end_of_a_sentence_is_removed(self):
        self.assertEqual(chat.without_references("It makes apps. SOURCES:"), "It makes apps.")
        self.assertNotIn("example", chat.terms(["Can you give a simple example?"]))
