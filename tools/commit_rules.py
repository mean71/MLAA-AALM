"""커밋 메시지·브랜치 이름 규약 검사(CONTRIBUTING.md "커밋"·"기준선과 브랜치").

표준 라이브러리만 쓴다. 같은 검사를 로컬 커밋 훅(.githooks/commit-msg)과 GitHub 검사(.github/workflows/repo-rules.yml)가 부른다.

  메시지 파일 하나(커밋 훅):  python tools/commit_rules.py --message-file <파일> [--branch <브랜치>] [--merge]
  커밋 범위(PR·push 검사):    python tools/commit_rules.py --range <시작>..<끝> --branch <브랜치> [--target <PR 대상 브랜치>]
  브랜치 이름만:              python tools/commit_rules.py --branch-only <브랜치>
종료 0 = 통과, 1 = 규약 위반(위반을 출력), 2 = 실행 오류
"""
import argparse, re, subprocess, sys

TYPES = {
    'feat': '기능', 'fix': '결함 고침', 'docs': '문서', 'refactor': '동작을 바꾸지 않는 구조 고침', 'test': '시험',
    'build': '빌드·의존성', 'ci': '검사·자동화', 'chore': '그 밖의 저장소 관리', 'revert': '되돌림', 'merge': '병합 커밋',
}
SCOPES = {
    'requirements': '요구 문서', 'decisions': '결정 기록', 'design': '설계 문서', 'workflow': '작업 규칙(CONTRIBUTING)',
    'readme': 'README·표지', 'repo': '저장소 설정·양식', 'ci': 'GitHub 검사', 'tools': '도구·검사 스크립트', 'tests': '시험',
    'bootstrap': '첫 커밋(이력)', 'api': '서버 앱(apps/api)', 'web': '화면 앱(apps/web)',
}
LONG_BRANCHES = ('main', 'develop')
SHORT_PREFIXES = ('work/', 'hotfix/')  # 작업 브랜치, 급한 수정(main에서 갈라져 main·develop에 병합)
SUBJECT = re.compile(r'^(?P<type>[a-z]+)\((?P<scope>[a-z0-9-]+)\): (?P<title>\S.*)$')
REQ = re.compile(r'^Req: (?:\d{4}(?:, ?\d{4})*|없음 — \S.*)$')
TASK = re.compile(r'^Task: [A-Z]\d{1,2}(?:, ?[A-Z]\d{1,2})*$')
OLD_TASK = re.compile(r'^Task: WBS-\d+')
HANGUL = re.compile(r'[가-힣]')
AI_MARKS = [
    (re.compile(r'(?im)^co-authored-by:.*\b(claude|anthropic|chatgpt|gpt-?\d|openai|copilot|gemini|codex|cursor|codeium)\b'), 'AI를 공동 작성자로 적은 줄'),
    (re.compile(r'(?i)\bgenerated (with|by)\b'), '도구로 생성했다는 문구'),
    (re.compile(r'(?i)noreply@anthropic\.com|noreply@openai\.com'), 'AI 도구 메일 주소'),
    (re.compile('\U0001F916'), '로봇 그림 문자'),
]


def clean(msg):
    """git이 지우는 주석 줄(#)과 끝 공백을 지운다"""
    lines = [ln.rstrip() for ln in msg.replace('\r\n', '\n').split('\n') if not ln.startswith('#')]
    while lines and not lines[-1]:
        lines.pop()
    while lines and not lines[0]:
        lines.pop(0)
    return lines


def check_message(msg, is_merge=False):
    lines = clean(msg)
    if not lines:
        return ['메시지가 비었음']
    bad = []
    m = SUBJECT.match(lines[0])
    if not m:
        bad.append(f'제목이 "type(scope): 한국어 제목" 꼴이 아님: {lines[0][:60]}')
    else:
        if m['type'] not in TYPES:
            bad.append(f'모르는 type "{m["type"]}" — 쓸 수 있는 것: {", ".join(TYPES)}')
        if m['scope'] not in SCOPES:
            bad.append(f'모르는 scope "{m["scope"]}" — 쓸 수 있는 것: {", ".join(SCOPES)}')
        if not HANGUL.search(m['title']):
            bad.append('제목에 한국어 설명이 없음')
        if is_merge and m['type'] != 'merge':
            bad.append('병합 커밋의 type은 merge여야 함')
        if not is_merge and m['type'] == 'merge':
            bad.append('병합 커밋이 아닌데 type이 merge임')
    if len(lines) > 1 and lines[1]:
        bad.append('제목 다음 줄은 비워야 함')
    # 끝 묶음(마지막 빈 줄 뒤)이 Req·Task 줄이다
    tail = []
    for ln in reversed(lines[1:]):
        if not ln:
            break
        tail.insert(0, ln)
    body = [ln for ln in lines[2:len(lines) - len(tail)] if ln]
    reqs = [ln for ln in tail if ln.startswith('Req:')]
    tasks = [ln for ln in tail if ln.startswith('Task:')]
    if len(reqs) != 1:
        bad.append('본문 끝 묶음에 "Req: <요구 번호>" 또는 "Req: 없음 — 이유" 줄이 정확히 하나 있어야 함')
    elif not REQ.match(reqs[0]):
        bad.append(f'Req 줄 형식이 아님(예: "Req: 0001", "Req: 0001, 0019", "Req: 없음 — 이유"): {reqs[0]}')
    if len(tasks) != 1:
        bad.append('본문 끝 묶음에 "Task: <WBS 요소 ID>" 줄이 정확히 하나 있어야 함(예: "Task: B1")')
    elif OLD_TASK.match(tasks[0]):
        bad.append(f'옛 WBS-00nn 꼴은 이력에만 있음 — WBS 4판 요소 ID를 씀(예: "Task: O3"): {tasks[0]}')
    elif not TASK.match(tasks[0]):
        bad.append(f'Task 줄 형식이 아님(예: "Task: B1", "Task: B1, B2"): {tasks[0]}')
    if not body:
        bad.append('본문(배경·변경·검증)이 없음')
    text = '\n'.join(lines)
    for rx, what in AI_MARKS:
        if rx.search(text):
            bad.append(f'AI 자기 표기 금지 — {what}')
    return bad


def check_branch(name):
    if name in LONG_BRANCHES:
        return []
    prefix = next((p for p in SHORT_PREFIXES if name.startswith(p)), None)
    if not prefix:
        return [f'브랜치 이름은 main·develop·work/<이름>·hotfix/<이름>만 씀: {name}']
    rest = name[len(prefix):]
    bad = []
    if not rest:
        bad.append(f'{prefix} 뒤에 이름이 없음')
    if '/' in rest:
        bad.append(f'{prefix} 아래 하위 경로를 쓰지 않음(같은 층으로 이어 붙임): {name}')
    if re.search(r'\s', rest) or '..' in rest or rest.endswith(('.lock', '.', '-')):
        bad.append(f'브랜치 이름에 공백·".."·끝 "."·"-"·".lock"을 쓰지 않음: {name}')
    return bad


def check_direct_commit(branch, is_merge):
    if branch in LONG_BRANCHES and not is_merge:
        return [f'{branch}에 직접 커밋하지 않음 — 작업 브랜치에서 커밋하고 병합 커밋으로 가져온다']
    return []


def check_pr_target(head, target):
    if target == 'main' and head != 'develop' and not head.startswith('hotfix/'):
        return [f'main으로는 develop(출시 단위)과 hotfix/…(급한 수정)만 병합한다: {head} → main']
    return []


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, encoding='utf-8', check=True).stdout


def check_range(rng, branch, target=None):
    bad = []
    bad += [f'[브랜치] {b}' for b in check_branch(branch)]
    if target:
        bad += [f'[PR 대상] {b}' for b in check_pr_target(branch, target)]
    shas = git('rev-list', '--reverse', rng).split()
    first_parent = set(git('rev-list', '--first-parent', rng).split()) if branch in LONG_BRANCHES else set()
    for sha in shas:
        parents = git('rev-list', '--parents', '-n', '1', sha).split()[1:]
        msg = git('log', '-1', '--format=%B', sha)
        is_merge = len(parents) > 1
        found = check_message(msg, is_merge)
        if sha in first_parent:
            found += check_direct_commit(branch, is_merge)
        bad += [f'[{sha[:7]}] {b}' for b in found]
    return bad, len(shas)


def main(argv):
    try:
        sys.stdout.reconfigure(errors='replace')
    except Exception:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument('--message-file'); ap.add_argument('--range'); ap.add_argument('--branch-only')
    ap.add_argument('--branch', default=''); ap.add_argument('--target'); ap.add_argument('--merge', action='store_true')
    a = ap.parse_args(argv)
    if a.branch_only is not None:
        bad, what = check_branch(a.branch_only), '브랜치 이름'
    elif a.message_file:
        with open(a.message_file, encoding='utf-8') as f:
            msg = f.read()
        bad = check_message(msg, a.merge)
        if a.branch:
            bad += check_branch(a.branch) + check_direct_commit(a.branch, a.merge)
        what = '커밋 메시지'
    elif a.range:
        try:
            bad, n = check_range(a.range, a.branch, a.target)
        except subprocess.CalledProcessError as e:
            print(f'git 실행 오류: {e.stderr.strip()}')
            return 2
        what = f'커밋 {n}개'
    else:
        ap.print_help()
        return 2
    if bad:
        print(f'규약 위반 — {what}:')
        print('\n'.join('  ' + b for b in bad))
        print('규칙: CONTRIBUTING.md "커밋"·"기준선과 브랜치"')
        return 1
    print(f'통과 — {what}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
