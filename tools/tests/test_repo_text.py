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

    def test_quoted_java_package_patterns_are_allowed(self):
        for package in ("com.anthropic..", "com." + "open" + "ai..", "dev.$client." + "co" + "dex_1.."):
            with self.subTest(package=package):
                self.assertEqual([], repo_text.violations('    "' + package + '",'))

    def test_quoted_dependency_coordinates_are_allowed(self):
        for coordinate in (
            "com." + "open" + "ai:" + "open" + "ai-java:4.0.0",
            "com.anthropic:anthropic-java:1.0.0-SNAPSHOT",
            "com.example:" + "co" + "dex-client",
            "com.example:" + "gpt" + "-4.1-client:1.2.3",
        ):
            for quote in ('"', "'"):
                with self.subTest(coordinate=coordinate, quote=quote):
                    self.assertEqual([], repo_text.violations('implementation(' + quote + coordinate + quote + ')'))

    def test_incomplete_or_prose_literals_still_report_names(self):
        name = "Open" + "AI"
        for line in (
            '"' + name + '"',
            '"' + name + ' 사용"',
            '"com.' + name.lower() + '"',
            '"com..' + name.lower() + '.."',
            '"com.' + name.lower() + '.. 설명"',
            '"com.' + name.lower() + '..\'',
            'com.' + name.lower() + '..',
            'com.' + name.lower() + ':' + name.lower() + '-java:4.0.0',
            '"com.example:' + name + ' client:1.0"',
            name + ' 사용 문장. "com.example.safe.."',
        ):
            with self.subTest(line=line):
                self.assertIn("도구·모델 이름", repo_text.violations(line))

    def test_allowed_literal_does_not_hide_other_names_on_same_line(self):
        line = '"com.' + 'open' + 'ai..", // ' + 'Cl' + 'aude 사용'
        self.assertIn("도구·모델 이름", repo_text.violations(line))

    def test_attribution_with_allowed_literal_is_still_reported(self):
        literal = '"com.' + 'open' + 'ai.."'
        for line in (
            'Co-authored' + '-by: ' + literal,
            'Generated' + ' with ' + 'Open' + 'AI ' + literal,
            'Generated' + ' by ' + 'an AI ' + literal,
        ):
            with self.subTest(line=line):
                self.assertIn("자동 작성 표기", repo_text.violations(line))

    def test_allowed_literal_does_not_hide_other_rules(self):
        line = '"com.example:' + 'AR' + '-123:1.0"'
        self.assertIn("내부 관리 번호", repo_text.violations(line))

    def test_patch_checks_code_and_comment_in_same_file(self):
        patch = (
            '--- a/BoundaryTests.java\n+++ b/BoundaryTests.java\n@@ -49,0 +50,2 @@\n'
            '+    "com.' + 'open' + 'ai.."\n'
            '+    // ' + 'Open' + 'AI 사용\n'
        )
        self.assertEqual(["'b/BoundaryTests.java':51: 도구·모델 이름"], repo_text.check_patch(patch))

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
