"""Content checks: real findings only, and a secret value never leaves the scan."""
import json
import unittest

from repoai import contentscan, pipeline
from tests.helpers import MockGitHub

KEY = "AIza" + "Q" * 35


class Scan(unittest.TestCase):
    def test_finds_places_but_never_the_value(self):
        scan = contentscan.ContentScan()
        scan.add("src/a.js", f'const k = "{KEY}";\nconsole.log(k)\n// TODO: fix\nconst password = "hunter2hunter2";\n'.encode())
        scan.add("src/b.py", b'password = "your-password-here"\napi_key = os.environ["KEY"]\ntodo_list = []\n')
        scan.add("tests/t.js", f'const k = "{KEY}"; console.log(1)\n'.encode())
        items, checks = scan.results(["src/a.js", ".env", "x/.env.example"], {}, True)
        found = {i["id"]: i for i in items}
        self.assertEqual([(f["path"], f["line"]) for f in found["td-secrets"]["affectedFiles"]], [("src/a.js", 1), ("src/a.js", 4)])
        self.assertEqual(found["td-debug"]["affectedFiles"][0]["line"], 2)
        self.assertEqual(found["td-todos"]["title"], "1 TODO or FIXME comment")
        self.assertEqual([f["path"] for f in found["td-env-file"]["affectedFiles"]], [".env"])
        everything = json.dumps(items)
        self.assertNotIn(KEY, everything)
        self.assertNotIn("hunter2", everything)
        self.assertEqual(checks, contentscan.CHECKS)

    def test_unused_packages(self):
        scan = contentscan.ContentScan()
        scan.add("src/a.ts", b"import x from 'used';\nrequire('@s/also/deep')\n")
        config = {"package.json": json.dumps({"dependencies": {"used": "1", "@s/also": "1", "cli": "1", "lonely": "1"},
                                              "scripts": {"go": "cli run"}, "devDependencies": {"dev-only": "1"}})}
        items, _ = scan.results([], config, True)
        self.assertEqual([f["detail"] for f in items[0]["affectedFiles"]], ["lonely"])
        self.assertEqual(scan.results([], config, False)[0], [])          # partial run: do not guess

    def test_pipeline_reports_them(self):
        files = {"package.json": b'{"dependencies":{"lonely":"1"}}', "src/index.js": b"// FIXME later\n"}
        with MockGitHub(files) as m:
            repo = next(e for e in pipeline.analyze("o/r", "HEAD", emit="frontend") if e["event"] == "repo")["repo"]
        ids = [i["id"] for i in repo["techDebtItems"]]
        self.assertIn("td-todos", ids)
        self.assertIn("td-unused-deps", ids)
        self.assertIn("Secret-looking strings", repo["techDebtChecks"])
