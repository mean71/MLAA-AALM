import { expect, test } from '@playwright/test';
import {
  activateMember,
  activationCodeFor,
  addVirtualAuthenticator,
  collectFailures,
  shot,
} from './helpers';

// 첫 서비스 관리자 — 로컬 실행 서버가 시동 뒤 설치 명령과 같은 서비스로 운영 조직과 서비스 관리자 계정을 만들고
// 첫 접속 링크를 설정 주소(로컬 가짜 주소)로 「보낸」다(로그에 찍힘). 그 링크로 기존 첫 접속 화면에서
// 이메일 인증 → 패스키 등록 → 로그인까지 가면 서비스 관리 입구(서비스 관리 한눈에 — 넘기지 않음)를 본다
// (프로젝트 목록 · 조직 메뉴는 보이지 않는다). 운영 제어 · 가입 초대로 가서 가입 문을 초대만으로 낮추고(바로), 본인
// 패스키로 다시 확인해 연 뒤 마지막 바꿈을 본다. 이어서 고지 문서 탭에서 이용약관 새 버전을 본인 패스키로 게시하고,
// 로그인하지 않은 창의 가입 화면 · 이용약관 보기에서 그 본문을 본다. 로컬 씨앗이 가입 문을 열어 두었다.
// 서버를 새로 띄운 뒤 한 번만 통과한다(링크는 한 번만 쓰인다).

const ADMIN_EMAIL = 'ops@mlaa.test';

test('설치가 낸 첫 접속 링크로 서비스 관리자가 로그인해 한눈에를 보고 가입 문을 낮췄다 다시 열고 약관 새 버전을 게시한다', async ({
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
  await expect(menu.getByRole('link')).toHaveText(['서비스 관리 한눈에', '운영 제어·가입 초대']);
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
  await expect(docs.getByText(/이용약관 버전 \d+을\(를\) 게시했습니다/)).toBeVisible();
  const table = docs.getByRole('table', { name: '고지 문서 표' });
  await expect(table.getByText('흐름 시험 — 공개 시범 약관 본문')).toBeVisible();
  await shot(page, '고지-02-게시함');

  // 로그인하지 않은 창 — 가입 화면의 이용약관 보기가 새 버전의 본문을 보인다
  const visitor = await browser.newPage();
  await visitor.goto('/signup');
  const termsLink = visitor.getByRole('link', { name: /이용약관 보기/ });
  await expect(termsLink).toBeVisible();
  const [termsPage] = await Promise.all([visitor.waitForEvent('popup'), termsLink.click()]);
  await expect(termsPage.getByText('흐름 시험 약관 본문입니다.')).toBeVisible();
  await expect(termsPage.getByText('제1조 (목적)')).toBeVisible();
  await expect(termsPage.getByRole('cell', { name: '무료' })).toBeVisible();
  await expect(termsPage.getByText('시행 중').first()).toBeVisible();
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
  console.log(
    `첫 접속 ~ 입구에서 실패한 API ${failed.length}건${failed.length ? `: ${failed.join(' / ')}` : ''}`,
  );
});
