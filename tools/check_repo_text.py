#!/usr/bin/env python3
"""추가된 글에서 공유 기록에 넣을 수 없는 표기를 찾는다. 본문은 출력하지 않는다."""
import argparse
import re
import subprocess
import sys


TOOL_NAMES = ("co" + "dex", "cl" + "aude", "chat" + "gpt", "open" + "ai", r"g" + r"pt-\d[\w.-]*")
RULES = (
    (re.compile(r"\.personal" + r"-ai|gate" + r"-candidate|mvp" + r"-run-1", re.I), "개인 작업 경로"),
    (re.compile(r"\b(?:" + "AR|REV" + r")-\d+\b|묶음\s*[\u2460-\u2473]"), "내부 관리 번호"),
    (re.compile(r"co-authored" + r"-by\s*:|generated" + r"\s+(?:with|by)\s+(?:an?\s+)?(?:AI|" + "|".join(TOOL_NAMES) + r")\b", re.I), "자동 작성 표기"),
    (re.compile(r"\b(?:" + "|".join(TOOL_NAMES) + r")\b", re.I), "도구·모델 이름"),
)

JAVA_IDENTIFIER = r"[A-Za-z_$][A-Za-z0-9_$]*"
JAVA_PACKAGE = JAVA_IDENTIFIER + r"(?:\." + JAVA_IDENTIFIER + r")+"
DEPENDENCY_COORDINATE = JAVA_PACKAGE + r":[A-Za-z0-9_][A-Za-z0-9_.-]*(?::[A-Za-z0-9_][A-Za-z0-9_.+~-]*)?"
TECHNICAL_LITERAL = re.compile(
    r"(?P<quote>[\"'])(?:" + JAVA_PACKAGE + r"\.\.|" + DEPENDENCY_COORDINATE + r")(?P=quote)"
)


def violations(line):
    # 코드 형태의 완전한 문자열에서 이름만 가린다. 다른 규칙은 원래 줄을 검사한다.
    tool_text = TECHNICAL_LITERAL.sub(lambda match: " " * len(match.group()), line)
    return [
        label for pattern, label in RULES
        if pattern.search(tool_text if label == "도구·모델 이름" else line)
    ]


def check_patch(patch):
    findings = []
    path, number = "", 0
    for line in patch.splitlines():
        if line.startswith("+++ "):
            path = line[4:]
            continue
        if line.startswith("@@ "):
            match = re.search(r"\+(\d+)", line)
            number = int(match.group(1)) if match else 0
        elif line.startswith("+"):
            for label in violations(line[1:]):
                # 파일 이름도 신뢰하지 않는다. 로그에는 제어 문자를 이스케이프한다.
                findings.append(f"{ascii(path)}:{number}: {label}")
            number += 1
        elif line.startswith(" "):
            number += 1
    return findings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True, help="대조할 기준 커밋")
    parser.add_argument("--head", default="HEAD", help="검사할 끝 커밋")
    args = parser.parse_args()
    try:
        base = subprocess.run(["git", "rev-parse", "--verify", args.base + "^{commit}"], check=True, capture_output=True, text=True).stdout.strip()
        head = subprocess.run(["git", "rev-parse", "--verify", args.head + "^{commit}"], check=True, capture_output=True, text=True).stdout.strip()
        patch = subprocess.run(["git", "-c", "core.quotePath=false", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=0", base, head, "--"], check=True, capture_output=True, encoding="utf-8", errors="replace").stdout
    except subprocess.CalledProcessError:
        print("검사 실패 — 기준 커밋 또는 변경 내용을 읽을 수 없음")
        return 2
    findings = check_patch(patch)
    for finding in findings:
        print(finding)
    print(f"금지 표기 검사: 위반 {len(findings)}건")
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
