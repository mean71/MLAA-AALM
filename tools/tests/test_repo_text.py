import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("repo_text", Path(__file__).parents[1] / "check_repo_text.py")
repo_text = importlib.util.module_from_spec(spec)
spec.loader.exec_module(repo_text)


class RepoTextTests(unittest.TestCase):
    def test_private_path(self):
        self.assertTrue(repo_text.violations("/" + ".personal" + "-ai/design"))

    def test_internal_number(self):
        self.assertTrue(repo_text.violations("AR" + "-123"))

    def test_attribution(self):
        self.assertTrue(repo_text.violations("Generated" + " with " + "Chat" + "GPT"))

    def test_public_document_number_is_allowed(self):
        self.assertFalse(repo_text.violations("D-0007: 저장소에 두는 것"))

    def test_removed_lines_are_not_new_violations(self):
        patch = "--- a/file\n+++ b/file\n@@ -1 +1 @@\n-" + "AR" + "-123\n+공개 안내\n"
        self.assertEqual([], repo_text.check_patch(patch))

    def test_reports_location_without_content(self):
        patch = "--- /dev/null\n+++ b/file\n@@ -0,0 +9 @@\n+" + "AR" + "-123\n"
        result = repo_text.check_patch(patch)
        self.assertEqual(1, len(result))
        self.assertIn(":9:", result[0])
        self.assertNotIn("AR" + "-123", result[0])


if __name__ == "__main__":
    unittest.main()
