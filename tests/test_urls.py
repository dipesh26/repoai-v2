import unittest

from repoai.urls import parse_github_url


class UrlTests(unittest.TestCase):
    def test_accepted_forms(self):
        for text in ("https://github.com/o/r", "  HTTP://GitHub.com/o/r/ ", "github.com/o/r", "www.github.com/o/r.git",
                     "o/r", "https://github.com/o/r.git/", "o/r/"):
            self.assertEqual(parse_github_url(text), ("o/r", None), text)

    def test_tree_ref(self):
        self.assertEqual(parse_github_url("https://github.com/o/r/tree/feature/x-1"), ("o/r", "feature/x-1"))

    def test_rejected(self):
        for text in ("", None, "https://gitlab.com/o/r", "o", "o/r/issues", "../etc", "o/..", "https://github.com/o/r/tree/../x",
                     "o/r extra", "https://github.com/o"):
            self.assertIsNone(parse_github_url(text), text)


if __name__ == "__main__":
    unittest.main()
