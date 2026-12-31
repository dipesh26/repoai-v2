"""The generated README: when it is offered and what goes in it."""
import unittest

from repoai import pipeline, readme
from tests.helpers import MockGitHub

FILES = {"package.json": b'{"engines":{"node":">=20"},"scripts":{"build":"x","test":"y","lint":"z"}}',
         "pnpm-lock.yaml": b"", "LICENSE": b"MIT", "go.mod": b"module m\ngo 1.22\n", "Makefile": b"build:\n\ttrue\nVAR:=1\n"}


class Draft(unittest.TestCase):
    def test_short_readmes_are_recognised(self):
        tailwind = '<p align="center"><a href="x"><img src="y"></a></p>\n\nA CSS framework.\n\n## Docs\n\nSee [site](http://a.b/c).'
        self.assertTrue(readme.is_short(tailwind))
        self.assertTrue(readme.is_short(""))
        self.assertFalse(readme.is_short("word " * 200))

    def test_commands_and_links_come_from_real_files(self):
        sections = [{"title": "What it is", "bullets": False, "items": ["A tool."]},
                    {"title": "What it can do", "bullets": True, "items": ["Sorts."]}]
        text = readme.build("demo", sections, list(FILES), FILES.get)
        for part in ("# demo\n\nA tool.", "## Features\n\n- Sorts.", "- Node.js >=20", "- Go 1.22 or newer",
                     "pnpm install", "pnpm run build\npnpm run test", "go build ./...", "make build",
                     "## License\n\nSee [LICENSE](LICENSE)."):
            self.assertIn(part, text)
        for absent in ("run lint", "make VAR", "Contributing", "docker"):
            self.assertNotIn(absent, text)

    def test_original_logo_badges_and_sections_are_kept(self):
        original = ('<p align="center"><img src="logo.svg"></p>\n\n![build](b.svg)\n\nA framework.\n\n---\n\n'
                    '## Documentation\n\nSee [site][s].\n\n## Contributing\n\nRead the guide.\n\n[s]: http://x.y\n')
        files = {"README.md": original.encode(), "CONTRIBUTING.md": b"", "LICENSE": b""}
        sections = [{"title": "What it is", "bullets": False, "items": ["It uses `toCss` to write CSS."]},
                    {"title": "Where to start", "bullets": True, "items": ["`README.md` gives links.", "`a.ts` starts it."]}]
        text = readme.build("demo", sections, list(files), files.get)
        self.assertTrue(text.startswith('<p align="center"><img src="logo.svg"></p>\n\n![build](b.svg)'))
        self.assertIn("It uses toCss to write CSS.", text)
        self.assertNotIn("`", text)
        self.assertNotIn("README.md gives", text)
        self.assertIn("## Documentation\n\nSee [site][s].", text)
        self.assertIn("[s]: http://x.y", text)
        self.assertEqual(text.count("## Contributing"), 1)
        self.assertLess(text.index("## Where to start"), text.index("## Documentation"))

    def test_tiny_repo_with_no_readme_still_gets_a_draft(self):
        class Unused:
            def __getattr__(self, name):
                raise AssertionError("no model")

        with MockGitHub({"main.py": b"x = 1\n"}) as m:
            events = list(pipeline.analyze("o/r", "HEAD", emit="frontend", router=Unused()))
        draft = next(e for e in events if e["event"] == "insights")["insights"]["generatedReadme"]
        self.assertIn("- main.py", draft)
