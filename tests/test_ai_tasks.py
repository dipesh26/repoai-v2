import json
import re
import unittest

from repoai import pipeline
from repoai.ai.providers import AuthFailed, Reply, Unavailable
from repoai.ai.router import Router
from repoai.ai.store import MemoryStore
from repoai.ai.tasks import parse_json_loose
from repoai.extract import Extractor
from tests.helpers import sample


def file_answer(path):
    if path == "pkg/util.py":
        return {"summary": "Provides the `helper` function. It also calls `ghost_function` to do magic.",
                "role": "utility", "key_names": ["helper", "ghost_function"]}
    return {"summary": "Part of the package.", "role": "core logic", "key_names": []}


OVERVIEW = {
    "purpose": "A sample project that uses `requests`.",
    "components": [
        {"name": "Package", "description": "Core code in `pkg`.", "paths": ["pkg", "pkg/core.py", "nope/dir"]},
        {"name": "Imaginary", "description": "Not real.", "paths": ["ghost/dir"]},
    ],
    "start_here": [{"path": "pkg/core.py", "reason": "Main logic."}, {"path": "missing.py", "reason": "Not real."}],
}


class Scripted:
    provider = "gemini"

    def __init__(self, files=file_answer, overview=OVERVIEW, error=None, raw=None):
        self.files, self.overview, self.error, self.raw, self.calls = files, overview, error, raw, []

    def generate(self, model, prompt, max_tokens, temperature=0.2, timeout=60):
        self.calls.append(model)
        if self.error:
            raise self.error
        if self.raw is not None:
            text = self.raw
        elif "describe one source file" in prompt:
            text = json.dumps(self.files(re.search(r"^File: (\S+)", prompt, re.M).group(1)))
        else:
            text = "Here you go:\n```json\n" + json.dumps(self.overview) + "\n```"
        return Reply(text, "gemini", model, 100, 50, 0.4, "STOP", {})


def router_for(client):
    chains = {"summary": [("gemini", "M1"), ("gemini", "M2")], "overview": [("gemini", "M1")]}
    return Router({"gemini": client}, chains, {}, MemoryStore())


def run(client, **kw):
    with sample() as m:
        return list(pipeline.analyze("o/r", "HEAD", extractor=Extractor(allow_tree_sitter=False),
                                     router=router_for(client), **kw))


def ai_of(events):
    return next(e["ai"] for e in events if e["event"] == "ai")


class TaskTests(unittest.TestCase):
    def test_event_order_structure_first_then_ai(self):
        kinds = [e["event"] for e in run(Scripted())]
        i = kinds.index("result")
        self.assertEqual(kinds[i + 1], "stage")
        self.assertIn("ai_progress", kinds)
        self.assertEqual(kinds[-2:], ["ai", "done"])
        self.assertLess(kinds.index("ai_progress"), kinds.index("ai"))

    def test_invented_names_are_removed_from_file_descriptions(self):
        ai = ai_of(run(Scripted()))
        f = ai["files"]["pkg/util.py"]
        self.assertEqual(f["summary"], "Provides the `helper` function.")
        self.assertEqual(f["key_names"], ["helper"])
        self.assertEqual(f["checked"]["names_rejected"] + 0 >= 2, True)      # ghost_function in text and in key_names
        self.assertEqual(f["role"], "utility")
        self.assertEqual(f["model"], "M1")

    def test_overview_keeps_only_paths_that_exist(self):
        ov = ai_of(run(Scripted()))["overview"]
        self.assertEqual(ov["purpose"], "A sample project that uses `requests`.")
        self.assertEqual([c["name"] for c in ov["components"]], ["Package"])
        self.assertEqual(ov["components"][0]["paths"], ["pkg", "pkg/core.py"])
        self.assertEqual([s["path"] for s in ov["start_here"]], ["pkg/core.py"])
        self.assertEqual(ov["checked"]["components_removed"], 1)
        self.assertEqual(ov["checked"]["paths_rejected"], 3)
        self.assertEqual(ov["model"], "M1")

    def test_provenance_names_the_models_and_requests(self):
        prov = ai_of(run(Scripted()))["provenance"]
        self.assertEqual(set(prov["stages"]), {"summary", "overview"})
        self.assertEqual(prov["stages"]["overview"]["models"]["M1"]["requests"], 1)
        self.assertGreaterEqual(prov["stages"]["summary"]["models"]["M1"]["requests"], 3)

    def test_when_no_model_is_available_the_structure_is_still_delivered(self):
        events = run(Scripted(error=Unavailable("HTTP 503")))
        kinds = [e["event"] for e in events]
        self.assertIn("result", kinds)
        ai = ai_of(events)
        self.assertEqual(ai["files"], {})
        self.assertIsNone(ai["overview"])
        self.assertTrue(any("overview" in e for e in ai["errors"]))
        self.assertEqual(kinds[-1], "done")

    def test_a_refused_key_stops_the_overview(self):
        events = run(Scripted(error=AuthFailed("key refused")))
        ai = ai_of(events)
        self.assertTrue(any("key was refused" in e for e in ai["errors"]))
        self.assertNotIn("ai_overview", [e.get("stage") for e in events])

    def test_unreadable_answers_show_nothing(self):
        ai = ai_of(run(Scripted(raw="I cannot do that.")))
        self.assertEqual(ai["files"], {})
        self.assertIsNone(ai["overview"])
        self.assertTrue(any("unreadable answer" in e for e in ai["errors"]))

    def test_an_overview_made_only_of_invented_names_is_not_shown(self):
        fake = {"purpose": "It runs `ghost_engine`.", "components": [{"name": "X", "description": "y", "paths": ["no/such"]}], "start_here": []}
        ai = ai_of(run(Scripted(overview=fake)))
        self.assertIsNone(ai["overview"])
        self.assertTrue(any("none was shown" in e for e in ai["errors"]))

    def test_pinned_model_is_the_only_one_used(self):
        c = Scripted()
        run(c, ai_pins={"summary": ("gemini", "M2"), "overview": ("gemini", "M2")})
        self.assertEqual(set(c.calls), {"M2"})

    def test_ai_is_off_without_a_router(self):
        with sample() as m:
            events = list(pipeline.analyze("o/r", "HEAD", extractor=Extractor(allow_tree_sitter=False)))
        self.assertNotIn("ai", [e["event"] for e in events])

    def test_parse_json_loose(self):
        self.assertEqual(parse_json_loose('text {"a": 1} more'), {"a": 1})
        self.assertEqual(parse_json_loose('```json\n{"a": [1, 2]}\n```'), {"a": [1, 2]})
        for bad in ("", None, "no json", "{broken", "[1, 2]"):
            self.assertIsNone(parse_json_loose(bad))


if __name__ == "__main__":
    unittest.main()
