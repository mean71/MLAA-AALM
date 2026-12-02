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
// 이메일 인증 → 패스키 등록 → 로그인까지 가면 서비스 관리 입구를 거쳐 운영 제어 · 가입 초대로 들어간다
// (프로젝트 목록 · 조직 메뉴는 보이지 않는다). 거기서 가입 문을 초대만으로 낮추고(바로), 공개 전 관문 확인 목록을
// 채워 패스키로 다시 연 뒤 마지막 바꿈과 공개 승인 기록을 본다. 로컬 씨앗이 가입 문을 열어 두었다.
// 서버를 새로 띄운 뒤 한 번만 통과한다(링크는 한 번만 쓰인다).

const ADMIN_EMAIL = 'ops@mlaa.test';

test('설치가 낸 첫 접속 링크로 서비스 관리자가 로그인해 가입 문을 초대만으로 낮추고 확인 목록과 패스키로 다시 연다', async ({
  page,
  context,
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
  // 로그인 뒤 첫 주소는 서비스 관리 입구 — 들어갈 수 있는 첫 서비스 관리 화면으로 넘어간다
  await expect(page).toHaveURL(/\/ops\/invitations$/);
  await expect(
    page.getByRole('heading', { name: '운영 제어 · 가입 초대', exact: true }),
  ).toBeVisible();
  // 메뉴는 서비스 관리의 것뿐이다 — 조직 화면의 메뉴와 섞이지 않는다
  const menu = page.getByRole('navigation', { name: '왼쪽 메뉴' });
  await expect(menu.getByRole('link')).toHaveText(['서비스 관리', '운영 제어·가입 초대']);
  const door = page.getByRole('region', { name: '가입 문' });
  await expect(door.getByText('열림 — 초대 없이 가입')).toBeVisible();
  await shot(page, '설치-02-운영-제어-가입-문');

  const me = await page.request.get('/api/v1/me');
  expect(me.status()).toBe(200);
  const body = await me.json();
  expect(body.kind).toBe('서비스 관리자');
  expect(body.org_name).toBe('MLAA 운영');

  // 첫 주소로 다시 와도 서비스 관리로 간다
  await page.goto('/');
  await expect(page).toHaveURL(/\/ops\/invitations$/);

  // 초대만으로 낮추기 — 사유를 적고 확인하면 지금 로그인으로 바로
  await door.getByRole('button', { name: '편집' }).click();
  await door.getByLabel('초대만 — 가입 초대로만 가입').check();
  await door.getByLabel('사유').fill('흐름 시험 — 공개 전 점검');
  await door.getByRole('button', { name: '저장' }).click();
  await expect(door.getByRole('heading', { name: '바꾸기 전 확인' })).toBeVisible();
  await door.getByRole('button', { name: '바꾸기', exact: true }).click();
  await expect(door.getByText('바꿨습니다')).toBeVisible();
  await expect(door.getByText('초대만 — 가입 초대로만 가입')).toBeVisible();
  expect((await (await page.request.get('/api/v1/public/signup-gate')).json()).gate).toBe('초대만');

  // 다시 열기 — 확인 목록을 다 채우고 본인 패스키로 다시 확인
  await door.getByRole('button', { name: '편집' }).click();
  await door.getByLabel('열림 — 초대 없이 가입').check();
  await door.getByLabel('사유').fill('흐름 시험 — 공개 시범 열기');
  await door.getByRole('button', { name: '저장' }).click();
  const check = door.getByRole('region', { name: '공개 전 관문 확인 목록' });
  await expect(check).toBeVisible();
  const apply = door.getByRole('button', { name: '패스키로 바꾸기' });
  await expect(apply).toHaveAttribute('aria-disabled', 'true');
  await check.getByLabel('검증한 배포 버전').fill('흐름 시험 판');
  const groups = check.getByRole('radiogroup');
  const total = await groups.count();
  for (let i = 0; i < total; i++) {
    await groups.nth(i).getByLabel('통과').check();
  }
  // 줄일 수 없는 관문에는 줄임이 없다
  await expect(
    check.getByRole('radiogroup', { name: '법적 고지 · 동의 결과' }).getByLabel('줄임'),
  ).toHaveCount(0);
  await check.getByRole('radiogroup', { name: '성능 측정 결과' }).getByLabel('줄임').check();
  await check.getByLabel('줄여서 한 것').fill('기준선만 한 번 잼');
  await check.getByLabel('남는 위험').fill('몰릴 때 느려질 수 있음');
  await check.getByLabel('책임자').fill('운영 담당');
  const review = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  await check.getByLabel('다시 볼 날').fill(review);
  await expect(apply).not.toHaveAttribute('aria-disabled', 'true');
  await shot(page, '설치-03-열기-확인-목록');
  await apply.click();
  await expect(door.getByText('바꿨습니다')).toBeVisible();
  await expect(door.getByText('열림 — 초대 없이 가입')).toBeVisible();
  await expect(
    door.getByText(/배포 버전 흐름 시험 판 · 통과 13 · 줄임 1 · 해당 없음 0 · 승인 운영 담당/),
  ).toBeVisible();
  expect((await (await page.request.get('/api/v1/public/signup-gate')).json()).gate).toBe('열림');

  // 마지막 바꿈 — 초대만 → 열림이 맨 위, 처리자 이름
  const last = page.getByRole('table', { name: '마지막 바꿈' });
  await expect(last.getByRole('row').nth(1)).toContainText('초대만 → 열림');
  await expect(last.getByRole('row').nth(1)).toContainText('운영 담당');
  await shot(page, '설치-04-마지막-바꿈');

  // 공개 전 관문 — 남긴 기록의 줄
  await page.getByRole('tab', { name: '공개 전 관문' }).click();
  const gates = page.getByRole('table', { name: '공개 승인과 필수 관문 기록' });
  await expect(gates.getByRole('row').filter({ hasText: '성능 측정' })).toContainText('줄임');
  await shot(page, '설치-05-공개-전-관문');

  // 휴대폰 폭 — 가로로 넘치지 않는다
  await page.getByRole('tab', { name: '가입 문 · 운영 제어' }).click();
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(
    page.getByRole('heading', { name: '운영 제어 · 가입 초대', exact: true }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, '설치-06-운영-제어-휴대폰');

  // 서비스 관리는 프로젝트 목록을 묻지 않는다
  expect(asked).not.toContain('/api/v1/projects');
  console.log(
    `첫 접속 ~ 입구에서 실패한 API ${failed.length}건${failed.length ? `: ${failed.join(' / ')}` : ''}`,
  );
});
