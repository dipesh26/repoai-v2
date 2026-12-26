import unittest

from repoai.jsconfig import build_tsconfigs, parse_jsonc, strip_jsonc
from repoai.resolve import PathIndex

ROOT_BASE = """{
  // shared settings
  "compilerOptions": { "paths": { "@lib/*": ["libs/*"], }, /* trailing comma above */ },
}"""
WWW = '{"extends": "../../tsconfig.base.json", "compilerOptions": {"paths": {"@/*": ["./src/*"], "~/env": ["./env.ts"]}}}'
FILES = {
    "tsconfig.base.json": ROOT_BASE,
    "apps/www/tsconfig.json": WWW,
    "apps/www/src/app.tsx": "",
    "apps/www/src/lib/util.ts": "",
    "apps/www/src/components/button/index.tsx": "",
    "apps/www/env.ts": "",
    "apps/api/tsconfig.json": '{"extends": "../../tsconfig.base.json"}',
    "apps/api/src/x.ts": "",
    "tools/tsconfig.json": '{"extends": "../tsconfig.with-baseurl.json", "compilerOptions": {"paths": {"@t/*": ["./tooling/*"]}}}',
    "tsconfig.with-baseurl.json": '{"compilerOptions": {"baseUrl": "."}}',
    "tooling/run.ts": "",
    "tools/y.ts": "",
    "libs/helpers.ts": "",
    "packages/ui/package.json": '{"name": "@acme/ui", "main": "src/index.ts"}',
    "packages/ui/src/index.ts": "",
    "packages/ui/src/card.tsx": "",
    "packages/shared/package.json": '{"name": "shared"}',
    "packages/shared/Internals.js": "",
    "packages/core/package.json": '{"name": "core"}',
    "packages/core/src/a.ts": "",
    "packages/other/tsconfig.json": '{"compilerOptions": {"baseUrl": "src"}}',
    "packages/other/src/x.ts": "",
    "packages/other/src/deep/y.ts": "",
}
CONFIG = {p: t for p, t in FILES.items() if p.endswith(".json")}
IDX = PathIndex(sorted(FILES), CONFIG)


class JsonCTests(unittest.TestCase):
    def test_comments_and_trailing_commas(self):
        self.assertEqual(parse_jsonc('{"a": "x // not a comment", /* c */ "b": [1, 2,],}'), {"a": "x // not a comment", "b": [1, 2]})
        self.assertIsNone(parse_jsonc("not json"))
        self.assertIn('"a"', strip_jsonc('{"a": 1} // end'))

    def test_extends_and_paths(self):
        cfgs = build_tsconfigs(CONFIG)
        www = cfgs["apps/www"]
        self.assertEqual(www.paths["@/*"], ["apps/www/src/*"])
        self.assertEqual(www.paths["~/env"], ["apps/www/env.ts"])
        self.assertNotIn("@lib/*", www.paths)                 # child paths replace the parent's
        self.assertEqual(cfgs["apps/api"].paths["@lib/*"], ["libs/*"])       # inherited, relative to the base file
        self.assertEqual(cfgs["tools"].paths["@t/*"], ["tooling/*"])         # baseUrl "." (repo root) wins over the folder


class ResolveWithConfigTests(unittest.TestCase):
    def r(self, spec, src="apps/www/src/app.tsx"):
        return IDX.resolve_js(src, spec)

    def test_path_alias(self):
        self.assertEqual(self.r("@/lib/util"), [("internal", "apps/www/src/lib/util.ts")])
        self.assertEqual(self.r("@/components/button"), [("internal", "apps/www/src/components/button/index.tsx")])
        self.assertEqual(self.r("~/env"), [("internal", "apps/www/env.ts")])

    def test_inherited_alias_and_inherited_base_url(self):
        self.assertEqual(self.r("@lib/helpers", src="apps/api/src/x.ts"), [("internal", "libs/helpers.ts")])
        self.assertEqual(self.r("@t/run", src="tools/y.ts"), [("internal", "tooling/run.ts")])

    def test_alias_not_found_stays_unresolved_not_external(self):
        self.assertEqual(self.r("@/nope/x")[0][0], "unresolved")

    def test_workspace_packages(self):
        self.assertEqual(self.r("@acme/ui"), [("internal", "packages/ui/src/index.ts")])
        self.assertEqual(self.r("@acme/ui/card"), [("internal", "packages/ui/src/card.tsx")])
        self.assertEqual(self.r("shared/Internals"), [("internal", "packages/shared/Internals.js")])
        self.assertEqual(self.r("core")[0][0], "internal")      # entry guessed, or package.json as a fallback

    def test_base_url(self):
        self.assertEqual(self.r("deep/y", src="packages/other/src/x.ts"), [("internal", "packages/other/src/deep/y.ts")])

    def test_real_external_packages_stay_external(self):
        self.assertEqual(self.r("react"), [("external", "react")])
        self.assertEqual(self.r("@scope/other/x"), [("external", "@scope/other")])


if __name__ == "__main__":
    unittest.main()
