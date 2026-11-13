"""tools/commit_rules.py 회귀 시험 — 통과해야 할 예와 잡아야 할 예.
실행(저장소 최상위에서): python -m unittest discover -s tools/tests
"""
import os, shutil, subprocess, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import commit_rules as cr  # noqa: E402

GOOD = '''docs(requirements): 판단 근거 요구에 재현성 요구를 더함

결정을 다시 골라도 같은 결과가 나와야 한다는 원칙을 요구로 옮긴다.
요구 4와 수용 기준 6개를 더했다.

Req: 0002
Task: D12
'''


def msg(subject='docs(requirements): 판단 근거 요구에 재현성 요구를 더함', body='배경과 변경을 적는다.', trailer='Req: 0002\nTask: D12'):
    return f'{subject}\n\n{body}\n\n{trailer}\n'


class Message(unittest.TestCase):
    def ok(self, m, merge=False):
        self.assertEqual(cr.check_message(m, merge), [], m)

    def bad(self, m, needle, merge=False):
        found = cr.check_message(m, merge)
        self.assertTrue(any(needle in b for b in found), f'{needle!r} 없음: {found}')

    def test_good(self): self.ok(GOOD)
    def test_req_none_with_reason(self): self.ok(msg(trailer='Req: 없음 — 이 저장소의 작업 규칙(제품 요구가 아님)\nTask: O3'))
    def test_req_many_task_many(self): self.ok(msg(trailer='Req: 0019, 0023\nTask: B1, B2'))
    def test_merge_ok(self): self.ok(msg(subject='merge(requirements): 판단 근거 요구를 통합 기준에 병합'), merge=True)
    def test_comment_lines_ignored(self): self.ok(GOOD + '# 이 줄은 git이 지운다\n')
    def test_crlf(self): self.ok(GOOD.replace('\n', '\r\n'))

    def test_no_req(self): self.bad(msg(trailer='Task: D12'), 'Req')
    def test_no_task(self): self.bad(msg(trailer='Req: 0002'), 'Task')
    def test_req_none_without_reason(self): self.bad(msg(trailer='Req: 없음\nTask: D12'), 'Req 줄 형식')
    def test_req_bad_number(self): self.bad(msg(trailer='Req: 12\nTask: D12'), 'Req 줄 형식')
    def test_old_wbs(self): self.bad(msg(trailer='Req: 0002\nTask: WBS-0013'), '옛 WBS-00nn')
    def test_task_lowercase(self): self.bad(msg(trailer='Req: 0002\nTask: d12'), 'Task 줄 형식')
    def test_trailer_not_at_end(self): self.bad('docs(requirements): 고침\n\nReq: 0002\nTask: D12\n\n본문이 뒤에 옴\n', 'Req')
    def test_two_reqs(self): self.bad(msg(trailer='Req: 0002\nReq: 0001\nTask: D12'), 'Req')
    def test_no_body(self): self.bad('docs(requirements): 고침\n\nReq: 0002\nTask: D12\n', '본문')
    def test_subject_form(self): self.bad(msg(subject='요구 문서를 고침'), '제목이')
    def test_unknown_type(self): self.bad(msg(subject='feature(requirements): 고침'), '모르는 type')
    def test_product_scopes(self):
        self.ok(msg(subject='build(api): 서버 빌드 뼈대를 더함'))
        self.ok(msg(subject='build(web): 화면 빌드 뼈대를 더함'))
    def test_unknown_scope(self): self.bad(msg(subject='docs(reqs): 고침'), '모르는 scope')
    def test_english_title(self): self.bad(msg(subject='docs(requirements): add rule'), '한국어')
    def test_blank_after_subject(self): self.bad('docs(requirements): 고침\n본문\n\nReq: 0002\nTask: D12\n', '비워야')
    def test_merge_type_required(self): self.bad(msg(subject='docs(workflow): 브랜치 규칙을 반영'), 'type은 merge', merge=True)
    def test_merge_type_on_normal(self): self.bad(msg(subject='merge(requirements): 병합'), 'type이 merge')
    def test_ai_coauthor(self): self.bad(msg(trailer='Req: 0002\nTask: D12\nCo-Authored-By: Claude <noreply@anthropic.com>'), 'AI')
    def test_ai_generated(self): self.bad(msg(body='Generated with 어떤 도구'), '생성했다는')
    def test_robot(self): self.bad(msg(body='본문 \U0001F916'), '로봇')
    def test_human_coauthor_ok(self): self.ok(msg(trailer='Req: 0002\nTask: D12\nCo-authored-by: 홍길동 <someone@example.com>'))
    def test_empty(self): self.bad('# 주석뿐\n', '비었음')


class Branch(unittest.TestCase):
    def test_ok(self):
        for b in ('main', 'develop', 'work/저장소-규약', 'work/0005-병렬-배정과-통합-검증', 'work/0005-병렬-배정과-통합-검증-백엔드-API'):
            self.assertEqual(cr.check_branch(b), [], b)

    def test_bad(self):
        for b, needle in (('feature/x', 'main·develop'), ('work/', '이름이 없음'), ('work/0005/백엔드', '하위 경로'),
                          ('work/a b', '공백'), ('work/a..b', '공백'), ('work/x.lock', '공백'), ('master', 'main·develop')):
            self.assertTrue(any(needle in x for x in cr.check_branch(b)), b)

    def test_direct_commit(self):
        self.assertTrue(cr.check_direct_commit('develop', False))
        self.assertEqual(cr.check_direct_commit('develop', True), [])
        self.assertEqual(cr.check_direct_commit('work/x', False), [])

    def test_pr_target(self):
        self.assertTrue(cr.check_pr_target('work/x', 'main'))
        self.assertEqual(cr.check_pr_target('develop', 'main'), [])
        self.assertEqual(cr.check_pr_target('work/x', 'develop'), [])

    def test_hotfix_names(self):
        for b in ('hotfix/INC-0001-로그인-실패', 'hotfix/0019-패스키-등록-오류'):
            self.assertEqual(cr.check_branch(b), [], b)
        for b, needle in (('hotfix/', '이름이 없음'), ('hotfix/0019/패스키', '하위 경로'), ('hotfix/a b', '공백'),
                          ('release/1.0', 'hotfix'), ('prod', 'hotfix'), ('local/x', 'hotfix')):
            self.assertTrue(any(needle in x for x in cr.check_branch(b)), b)

    def test_hotfix_pr_targets(self):
        self.assertEqual(cr.check_pr_target('hotfix/INC-0001-로그인-실패', 'main'), [])
        self.assertEqual(cr.check_pr_target('hotfix/INC-0001-로그인-실패', 'develop'), [])


@unittest.skipUnless(shutil.which('git'), 'git 없음')
class Range(unittest.TestCase):
    """임시 저장소에서 범위 검사: 작업 브랜치 커밋 + develop의 병합 커밋"""
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.env = dict(os.environ, GIT_AUTHOR_NAME='t', GIT_AUTHOR_EMAIL='t@example.invalid', GIT_COMMITTER_NAME='t',
                        GIT_COMMITTER_EMAIL='t@example.invalid', GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1')
        self.g('init', '-q', '-b', 'develop')
        self.commit('a.txt', 'chore(repo): 시작\n\n시작 커밋.\n\nReq: 없음 — 시험\nTask: O3\n')

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def g(self, *a):
        return subprocess.run(['git', *a], cwd=self.d, env=self.env, capture_output=True, text=True, encoding='utf-8', check=True).stdout.strip()

    def commit(self, name, message):
        with open(os.path.join(self.d, name), 'w', encoding='utf-8') as f:
            f.write(name)
        self.g('add', name)
        self.g('commit', '-q', '-m', message)

    def run_range(self, rng, branch):
        cwd = os.getcwd()
        os.chdir(self.d)
        try:
            return cr.check_range(rng, branch)
        finally:
            os.chdir(cwd)

    def test_work_then_merge(self):
        base = self.g('rev-parse', 'HEAD')
        self.g('switch', '-q', '-c', 'work/시험')
        self.commit('b.txt', 'docs(requirements): 시험 문서\n\n본문.\n\nReq: 0001\nTask: B1\n')
        bad, n = self.run_range(f'{base}..HEAD', 'work/시험')
        self.assertEqual((bad, n), ([], 1))
        self.g('switch', '-q', 'develop')
        self.g('merge', '-q', '--no-ff', '-m', 'merge(requirements): 시험 문서를 병합\n\n본문.\n\nReq: 0001\nTask: B1', 'work/시험')
        bad, n = self.run_range(f'{base}..HEAD', 'develop')
        self.assertEqual((bad, n), ([], 2))

    def test_hotfix_into_main_and_develop(self):
        """main에서 hotfix를 따서 고치고 main·develop 둘 다에 병합 — 모두 통과해야 한다"""
        self.g('branch', 'main')
        base = self.g('rev-parse', 'HEAD')
        self.g('switch', '-q', '-c', 'hotfix/INC-0001-시험', 'main')
        self.commit('h.txt', 'fix(requirements): 급한 수정\n\n본문.\n\nReq: 0001\nTask: B1\n')
        bad, n = self.run_range(f'{base}..HEAD', 'hotfix/INC-0001-시험')
        self.assertEqual((bad, n), ([], 1))
        for target in ('main', 'develop'):
            self.g('switch', '-q', target)
            self.g('merge', '-q', '--no-ff', '-m', f'merge(requirements): 급한 수정을 {target}에 병합\n\n본문.\n\nReq: 0001\nTask: B1',
                   'hotfix/INC-0001-시험')
            bad, n = self.run_range(f'{base}..HEAD', target)
            self.assertEqual((bad, n), ([], 2), target)

    def test_direct_commit_on_develop_and_bad_message(self):
        base = self.g('rev-parse', 'HEAD')
        self.commit('c.txt', 'docs(requirements): 직접\n\n본문.\n\nReq: 0001\nTask: WBS-0012\n')
        bad, n = self.run_range(f'{base}..HEAD', 'develop')
        self.assertTrue(any('직접 커밋' in b for b in bad), bad)
        self.assertTrue(any('옛 WBS' in b for b in bad), bad)


if __name__ == '__main__':
    unittest.main()
