import unittest

from repoai.extract import Facts, ImportRef
from repoai.resolve import PathIndex, link

PATHS = sorted([
    "pkg/__init__.py", "pkg/core.py", "pkg/util.py", "pkg/sub/__init__.py", "pkg/sub/mod.py",
    "src/app/__init__.py", "src/app/main.py", "src/app/models/__init__.py", "src/app/models/user.py",
    "scripts/run.py", "tests/test_core.py",
    "web/src/index.ts", "web/src/util.ts", "web/src/lib/index.ts", "web/src/comp/Button.tsx",
])
IDX = PathIndex(PATHS)


def py(src, module, level=0, names=()):
    return IDX.resolve_python(src, ImportRef(module, level, tuple(names), 1))


class PythonResolveTests(unittest.TestCase):
    def test_relative_sibling_module(self):
        self.assertEqual(py("pkg/core.py", "", 1, ["util"]), [("internal", "pkg/util.py")])

    def test_relative_subpackage_module(self):
        self.assertEqual(py("pkg/core.py", "sub", 1, ["mod"]), [("internal", "pkg/sub/mod.py")])

    def test_relative_name_that_is_not_a_module_points_to_the_module(self):
        self.assertEqual(py("pkg/core.py", "util", 1, ["helper"]), [("internal", "pkg/util.py")])

    def test_relative_two_levels_up(self):
        self.assertEqual(py("pkg/sub/mod.py", "util", 2, ["helper"]), [("internal", "pkg/util.py")])

    def test_relative_not_found(self):
        self.assertEqual(py("pkg/core.py", "", 3, ["x"])[0][0], "unresolved")

    def test_absolute_module(self):
        self.assertEqual(py("scripts/run.py", "pkg.util"), [("internal", "pkg/util.py")])

    def test_absolute_from_package_import_submodule(self):
        self.assertEqual(py("scripts/run.py", "pkg", 0, ["sub"]), [("internal", "pkg/sub/__init__.py")])

    def test_src_layout(self):
        self.assertEqual(py("src/app/main.py", "app.models.user"), [("internal", "src/app/models/user.py")])

    def test_attribute_import_falls_back_to_longest_existing_module(self):
        self.assertEqual(py("scripts/run.py", "pkg.util.helper"), [("internal", "pkg/util.py")])

    def test_stdlib_external_and_internal_miss(self):
        self.assertEqual(py("scripts/run.py", "os.path"), [("stdlib", "os")])
        self.assertEqual(py("scripts/run.py", "requests.adapters"), [("external", "requests")])
        self.assertEqual(py("scripts/run.py", "pkg.nothing_here_xyz.deeper")[0][0], "internal")  # prefix pkg exists
        self.assertEqual(py("scripts/run.py", "src.nothing")[0][0], "unresolved")


class JsResolveTests(unittest.TestCase):
    def test_relative_variants(self):
        r = IDX.resolve_js
        self.assertEqual(r("web/src/index.ts", "./util"), [("internal", "web/src/util.ts")])
        self.assertEqual(r("web/src/index.ts", "./lib"), [("internal", "web/src/lib/index.ts")])
        self.assertEqual(r("web/src/index.ts", "./comp/Button"), [("internal", "web/src/comp/Button.tsx")])
        self.assertEqual(r("web/src/index.ts", "./util.js"), [("internal", "web/src/util.ts")])

    def test_external_builtin_and_alias(self):
        r = IDX.resolve_js
        self.assertEqual(r("web/src/index.ts", "react"), [("external", "react")])
        self.assertEqual(r("web/src/index.ts", "@scope/pkg/deep"), [("external", "@scope/pkg")])
        self.assertEqual(r("web/src/index.ts", "node:fs"), [("stdlib", "fs")])
        self.assertEqual(r("web/src/index.ts", "fs"), [("stdlib", "fs")])
        self.assertEqual(r("web/src/index.ts", "@/components/x")[0][0], "unresolved")
        self.assertEqual(r("web/src/index.ts", "web/thing")[0][0], "unresolved")
        self.assertEqual(r("web/src/index.ts", "../../../outside")[0][0], "unresolved")


class LinkTests(unittest.TestCase):
    def test_link_collects_edges_and_counts(self):
        facts = {
            "pkg/core.py": Facts(imports=[ImportRef("", 1, ("util",), 1), ImportRef("requests", 0, (), 2), ImportRef("os", 0, (), 3)]),
            "scripts/run.py": Facts(imports=[ImportRef("requests", 0, (), 1), ImportRef("pkg.core", 0, (), 2)]),
        }
        langs = {p: "python" for p in facts}
        edges, ext_by_file, externals, stdlib, unresolved = link(IDX, facts, langs)
        self.assertEqual(edges, {("pkg/core.py", "pkg/util.py"), ("scripts/run.py", "pkg/core.py")})
        self.assertEqual(externals["requests"], 2)
        self.assertEqual(stdlib["os"], 1)
        self.assertEqual(ext_by_file["scripts/run.py"], {"requests"})


if __name__ == "__main__":
    unittest.main()
