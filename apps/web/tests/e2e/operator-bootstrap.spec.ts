import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  activationCodeFor,
  addVirtualAuthenticator,
  collectFailures,
  shot,
  signupOwnerAndLogin,
} from './helpers';
import { invitationFlow } from './invitation-flow';
import { problemReportFlow } from './problem-report-flow';

// 첫 서비스 관리자 — 로컬 실행 서버가 시동 뒤 설치 명령과 같은 서비스로 운영 조직과 서비스 관리자 계정을 만들고
// 첫 접속 링크를 설정 주소(로컬 가짜 주소)로 「보낸」다(로그에 찍힘). 그 링크로 기존 첫 접속 화면에서
// 이메일 인증 → 패스키 등록 → 로그인까지 가면 서비스 관리 입구(서비스 관리 한눈에 — 넘기지 않음)를 본다
// (프로젝트 목록 · 조직 메뉴는 보이지 않는다). 운영 제어 · 가입 초대로 가서 가입 문을 초대만으로 낮추고(바로), 본인
// 패스키로 다시 확인해 연 뒤 마지막 바꿈을 본다. 이어서 가입자가 한 명 생긴 뒤 고지 문서 탭에서 이용약관 새 버전을
// 오늘 시행으로 게시하려다 안내 기간으로 거부되고, 알려 준 가장 이른 시행일로 게시한다. 로그인하지 않은 창의 로그인 화면 ·
// 이용약관 보기에 바뀔 약관 안내와 그 버전이 보인다. 운영 고지를 게시하면 공개 바닥에 보인다. 로컬 씨앗이 가입 문을 열어 두었다.
// 서버를 새로 띄운 뒤 한 번만 통과한다(링크는 한 번만 쓰인다).

const ADMIN_EMAIL = 'ops@mlaa.test';

/** 지금 가입 문(로그인 없이 읽는 공개 값) */
async function signupGate(page: Page): Promise<string> {
  return (await (await page.request.get('/api/v1/public/signup-gate')).json()).gate;
}

// 가입 문은 서비스 전체의 상태다 — 이 시험이 도중에 멈춰도(실패 · 시간 한도) 뒤 시험이 초대 없이 가입하도록
// 서비스 관리자의 창(패스키를 가진 창)에서 「열림」으로 되돌린다. 시험 본문과 따로 된 시간 한도로 돈다
test.afterEach(async ({ page }) => {
  if ((await signupGate(page)) === '열림') {
    return;
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ops/invitations');
  const door = page.getByRole('region', { name: '가입 문' });
  await door.getByRole('button', { name: '편집' }).click();
  await door.getByLabel('열림 — 초대 없이 가입').check();
  await door.getByLabel('사유').fill('흐름 시험 — 멈춘 시험 뒤 가입 문 되돌림');
  await door.getByRole('button', { name: '저장' }).click();
  await door.getByRole('button', { name: '패스키로 바꾸기' }).click();
  await expect(door.getByText('바꿨습니다')).toBeVisible();
  expect(await signupGate(page)).toBe('열림');
});

test('설치가 낸 첫 접속 링크로 서비스 관리자가 로그인해 한눈에를 보고 가입 문을 낮췄다 다시 열고 약관 · 운영 고지 새 버전을 게시한다', async ({
  page,
  context,
  browser,
}) => {
  await addVirtualAuthenticator(context, page);
  const failed = collectFailures(page);
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  const activationCode = await activationCodeFor(ADMIN_EMAIL);

  await page.goto(`/activate#${activationCode}`);
  await expect(page.getByText('운영 담당 · 서비스 관리자').first()).toBeVisible();
  await shot(page, '설치-01-첫-접속');
  await activateMember(
    page,
    { memberEmail: ADMIN_EMAIL, memberName: '운영 담당', activationCode },
    { standInForCheck: false },
  );
  // 로그인 뒤 첫 주소는 서비스 관리 입구 — 넘기지 않고 서비스 관리 한눈에를 보인다
  await expect(page).toHaveURL(/\/ops$/);
  await expect(
    page.getByRole('heading', { name: '서비스 관리 한눈에', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('오늘 가입 수 / 하루 가입 상한')).toBeVisible();
  await expect(page.getByText('오늘 보낸 인증번호 / 인증번호 하루 상한')).toBeVisible();
  await expect(page.getByRole('heading', { name: '최근 운영 사건' })).toBeVisible();
  // 메뉴는 서비스 관리의 것뿐이고, 맨 위 줄(입구)과 운영 제어 · 가입 초대는 다른 화면이다
  const menu = page.getByRole('navigation', { name: '왼쪽 메뉴' });
  await expect(menu.getByRole('link')).toHaveText([
    '서비스 관리 한눈에',
    '운영 제어·가입 초대',
    '문제 보고 처리',
  ]);
  await shot(page, '설치-02a-서비스-관리-한눈에');
  await page.getByRole('link', { name: '가입 문 · 상한 바꾸기' }).click();
  await expect(page).toHaveURL(/\/ops\/invitations$/);
  await expect(
    page.getByRole('heading', { name: '운영 제어 · 가입 초대', exact: true }),
  ).toBeVisible();
  const door = page.getByRole('region', { name: '가입 문' });
  await expect(door.getByText('열림 — 초대 없이 가입')).toBeVisible();
  await shot(page, '설치-02-운영-제어-가입-문');

  const me = await page.request.get('/api/v1/me');
  expect(me.status()).toBe(200);
  const body = await me.json();
  expect(body.kind).toBe('서비스 관리자');
  expect(body.org_name).toBe('MLAA 운영');

  // 첫 주소로 다시 와도 서비스 관리 입구로 간다
  await page.goto('/');
  await expect(page).toHaveURL(/\/ops$/);
  await page.goto('/ops/invitations');

  // 초대만으로 낮추기 — 사유를 적고 확인하면 지금 로그인으로 바로
  await door.getByRole('button', { name: '편집' }).click();
  await door.getByLabel('초대만 — 가입 초대로만 가입').check();
  await door.getByLabel('사유').fill('흐름 시험 — 잠시 초대만');
  await door.getByRole('button', { name: '저장' }).click();
  await expect(door.getByRole('heading', { name: '바꾸기 전 확인' })).toBeVisible();
  await door.getByRole('button', { name: '바꾸기', exact: true }).click();
  await expect(door.getByText('바꿨습니다')).toBeVisible();
  await expect(door.getByText('초대만 — 가입 초대로만 가입')).toBeVisible();
  expect((await (await page.request.get('/api/v1/public/signup-gate')).json()).gate).toBe('초대만');

  // 다시 열기 — 사유를 적고 본인 패스키로 다시 확인
  await door.getByRole('button', { name: '편집' }).click();
  await door.getByLabel('열림 — 초대 없이 가입').check();
  await door.getByLabel('사유').fill('흐름 시험 — 가입 다시 받기');
  await door.getByRole('button', { name: '저장' }).click();
  await expect(door.getByRole('heading', { name: '바꾸기 전 확인' })).toBeVisible();
  await expect(
    door.getByText(/가입 문: 초대만 → 열림 — 본인 패스키로 다시 확인합니다/).last(),
  ).toBeVisible();
  await expect(door.getByText('흐름 시험 — 가입 다시 받기')).toBeVisible();
  await expect(door.getByRole('radiogroup')).toHaveCount(0);
  const apply = door.getByRole('button', { name: '패스키로 바꾸기' });
  await expect(apply).not.toHaveAttribute('aria-disabled', 'true');
  await shot(page, '설치-03-열기-확인');
  await apply.click();
  await expect(door.getByText('바꿨습니다')).toBeVisible();
  await expect(door.getByText('열림 — 초대 없이 가입')).toBeVisible();
  expect((await (await page.request.get('/api/v1/public/signup-gate')).json()).gate).toBe('열림');

  // 마지막 바꿈 — 초대만 → 열림이 맨 위, 사유 · 처리자 이름
  const last = page.getByRole('table', { name: '마지막 바꿈' });
  await expect(last.getByRole('row').nth(1)).toContainText('초대만 → 열림');
  await expect(last.getByRole('row').nth(1)).toContainText('흐름 시험 — 가입 다시 받기');
  await expect(last.getByRole('row').nth(1)).toContainText('운영 담당');
  await shot(page, '설치-04-마지막-바꿈');

  // 두 상한을 함께 바꾸기(하나는 올리고 하나는 내림) — 패스키는 한 번, 쓰기도 한 번이고 둘 다 바뀐다
  const before = await (await page.request.get('/api/v1/ops/service-controls')).json();
  const signupTo = String(Number(before.signup.limit) + 5);
  const codeTo = String(Number(before.code.limit) - 1);
  const sent: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (
      request.method() !== 'GET' &&
      (path.startsWith('/api/v1/ops/service-controls') || path === '/api/v1/approvals')
    )
      sent.push(`${request.method()} ${path}`);
  });
  await door.getByRole('button', { name: '편집' }).click();
  await door.getByLabel('하루 가입 상한').fill(signupTo);
  await door.getByLabel('인증번호 하루 상한').fill(codeTo);
  await door.getByLabel('사유').fill('흐름 시험 — 상한 둘 함께');
  await door.getByRole('button', { name: '저장' }).click();
  await expect(door.getByRole('heading', { name: '바꾸기 전 확인' })).toBeVisible();
  await shot(page, '설치-04a-상한-둘-확인');
  await door.getByRole('button', { name: '패스키로 바꾸기' }).click();
  await expect(door.getByText('바꿨습니다')).toBeVisible();
  expect(sent).toEqual(['POST /api/v1/approvals', 'PUT /api/v1/ops/service-controls']);
  const after = await (await page.request.get('/api/v1/ops/service-controls')).json();
  expect(after.signup.limit).toBe(signupTo);
  expect(after.code.limit).toBe(codeTo);
  await expect(last.getByRole('row').filter({ hasText: '흐름 시험 — 상한 둘 함께' })).toHaveCount(
    2,
  );
  await shot(page, '설치-04b-상한-둘-바뀜');
  // 탭은 가입 문 · 가입 초대 · 고지 문서 셋
  await expect(page.getByRole('tab')).toHaveText(['가입 문 · 운영 제어', '가입 초대', '고지 문서']);

  // 휴대폰 폭 — 가로로 넘치지 않는다
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(
    page.getByRole('heading', { name: '운영 제어 · 가입 초대', exact: true }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, '설치-05-운영-제어-휴대폰');

  // 가입자 한 명 — 따로 된 창에서 가입한다(가입자가 있으면 약관 변경은 안내 기간을 지킨다)
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await addVirtualAuthenticator(other, otherPage);
  await signupOwnerAndLogin(otherPage, `legal-${Date.now()}`);
  await other.close();

  // 고지 문서 — 이용약관 새 버전을 본인 패스키로 게시한다(게시한 버전은 고칠 수 없다)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('tab', { name: '고지 문서' }).click();
  const docs = page.getByRole('region', { name: '고지 문서' });
  await expect(docs.getByRole('table', { name: '고지 문서 표' })).toBeVisible();
  await docs.getByRole('button', { name: '새 버전 올리기' }).click();
  const form = page.getByRole('form', { name: '새 버전' });
  await form.getByLabel('문서').selectOption('이용약관');
  await form.getByLabel('바뀐 요지').fill('흐름 시험 — 공개 시범 약관 본문');
  await form
    .getByLabel('전문')
    .fill(
      [
        '**제1조 (목적)** 흐름 시험 약관 본문입니다.',
        '',
        '| 항목 | 값 |',
        '|---|---|',
        '| 요금 | 무료 |',
        '',
        '- 만 14세 이상만 가입할 수 있습니다',
      ].join('\n'),
    );
  await expect(form.getByRole('region', { name: '미리 보기' }).getByRole('table')).toBeVisible();
  await shot(page, '고지-01-새-버전-양식');
  await form.getByRole('button', { name: '게시 · 시행 예약' }).click();
  await expect(page.getByRole('heading', { name: '게시하기 전 확인' })).toBeVisible();
  await page.getByRole('button', { name: '패스키로 게시' }).click();
  // 가입자가 있어 오늘 시행은 거부된다 — 양식으로 돌아와 시행일 칸에 가장 이른 시행일이 보인다
  // 시행일 칸 아래의 거부 글(양식의 안내 기간 줄과 가른다)
  const refused = form
    .getByRole('alert')
    .filter({ hasText: /가장 이른 시행일은 \d{4}-\d{2}-\d{2}입니다/ });
  await expect(refused).toBeVisible();
  await shot(page, '고지-01b-안내-기간-거부');
  const earliest = /(\d{4}-\d{2}-\d{2})입니다/.exec((await refused.textContent()) ?? '')![1]!;
  await form.getByLabel('시행일').fill(earliest);
  await form.getByRole('button', { name: '게시 · 시행 예약' }).click();
  await page.getByRole('button', { name: '패스키로 게시' }).click();
  await expect(docs.getByText(/이용약관 버전 \d+을\(를\) 게시했습니다/)).toBeVisible();
  await expect(docs.getByText(`${earliest}부터 시행합니다`, { exact: false })).toBeVisible();
  const table = docs.getByRole('table', { name: '고지 문서 표' });
  await expect(table.getByText('흐름 시험 — 공개 시범 약관 본문')).toBeVisible();
  await shot(page, '고지-02-게시함');

  // 운영 고지 — 공개 페이지 바닥의 운영 주체 · 문의 주소 · 제공 범위 · 운영 기간
  await docs.getByRole('button', { name: '새 버전 올리기' }).click();
  await form.getByLabel('문서').selectOption('운영 고지');
  await form.getByLabel('바뀐 요지').fill('흐름 시험 — 운영 주체와 문의 주소');
  await form
    .getByLabel('전문')
    .fill(
      [
        '운영: 흐름 시험 운영자(개인)',
        '문의: ask@mlaa.test',
        '제공 범위: 무료 시범 운영',
        '운영 기간: 정해져 있지 않음',
      ].join('\n'),
    );
  await form.getByRole('button', { name: '게시 · 시행 예약' }).click();
  await page.getByRole('button', { name: '패스키로 게시' }).click();
  await expect(docs.getByText(/운영 고지 버전 \d+을\(를\) 게시했습니다/)).toBeVisible();

  // 로그인하지 않은 창 — 로그인 화면에 바뀔 약관 안내, 가입 화면의 이용약관 보기에서 바뀔 버전의 본문
  const visitor = await browser.newPage();
  await visitor.goto('/login');
  await expect(
    visitor.getByText(new RegExp(`바뀔 이용약관 — 버전 \\d+, ${earliest}부터 시행`)),
  ).toBeVisible();
  await shot(visitor, '고지-05-로그인-화면의-바뀔-약관');
  await visitor.goto('/signup');
  const termsLink = visitor.getByRole('link', { name: /이용약관 보기/ });
  await expect(termsLink).toBeVisible();
  const [termsPage] = await Promise.all([visitor.waitForEvent('popup'), termsLink.click()]);
  // 가입은 지금 시행 중인 버전에 동의한다 — 바뀔 버전은 안내와 보기로
  await expect(termsPage.getByText('시행 중').first()).toBeVisible();
  await expect(
    termsPage.getByText(new RegExp(`바뀔 이용약관 — 버전 \\d+, ${earliest}부터 시행`)),
  ).toBeVisible();
  await termsPage.getByRole('button', { name: '바뀔 버전 보기' }).click();
  await expect(termsPage.getByText('흐름 시험 약관 본문입니다.')).toBeVisible();
  await expect(termsPage.getByText('제1조 (목적)')).toBeVisible();
  await expect(termsPage.getByRole('cell', { name: '무료' })).toBeVisible();
  await expect(termsPage.getByText('시행 예정').first()).toBeVisible();
  const foot = termsPage.getByRole('region', { name: '운영 고지' });
  await expect(foot.getByText('운영: 흐름 시험 운영자(개인)')).toBeVisible();
  await expect(foot.getByText('문의: ask@mlaa.test')).toBeVisible();
  await shot(termsPage, '고지-03-가입-화면의-약관-보기');
  await termsPage.setViewportSize({ width: 360, height: 780 });
  const termsOverflow = await termsPage.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(termsOverflow).toBeLessThanOrEqual(1);
  await shot(termsPage, '고지-04-약관-보기-휴대폰');
  await visitor.close();

  // 서비스 관리는 프로젝트 목록을 묻지 않는다
  expect(asked).not.toContain('/api/v1/projects');

  // 문제 보고 — 소유자가 계정 메뉴에서 보내고, 서비스 관리자가 접수 목록에서 처리 상태를 바꾼다(가입 문이 열려 있을 때)
  await problemReportFlow(page, browser);

  // 가입 초대 — 초대만으로 낮추고, 만든 초대로 받은 사람이 가입하고, 쓴 · 회수한 초대는 거부된다
  await invitationFlow(page, browser);
  console.log(
    `첫 접속 ~ 입구에서 실패한 API ${failed.length}건${failed.length ? `: ${failed.join(' / ')}` : ''}`,
  );
});
