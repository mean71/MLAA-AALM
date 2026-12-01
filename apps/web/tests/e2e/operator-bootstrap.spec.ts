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
// 이메일 인증 → 패스키 등록 → 로그인까지 가면 서비스 관리 입구가 열린다(프로젝트 목록 · 조직 메뉴는 보이지 않는다).
// 열린 서비스 관리 화면은 아직 없다 — 입구는 준비 중 안내와 준비 중인 화면 이름만 보인다.
// 서버를 새로 띄운 뒤 한 번만 통과한다(링크는 한 번만 쓰인다).

const ADMIN_EMAIL = 'ops@mlaa.test';

test('설치가 낸 첫 접속 링크로 서비스 관리자가 패스키를 등록하고 로그인해 서비스 관리 입구로 들어간다', async ({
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
  // 로그인 뒤 첫 주소는 서비스 관리 입구다 — 프로젝트 목록을 거치지 않는다
  await expect(page).toHaveURL(/\/ops$/);
  await expect(page.getByRole('heading', { name: '서비스 관리', exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: '서비스 관리 화면은 준비 중입니다' }),
  ).toBeVisible();
  await expect(page.getByText('지금 이 계정으로 할 수 있는 일은 없습니다.')).toBeVisible();
  const planned = page.getByRole('region', { name: '준비 중인 화면' });
  await expect(planned).toContainText('운영 제어·가입 초대');
  expect(await planned.locator('a, button').count()).toBe(0);
  // 메뉴는 서비스 관리의 것뿐이다 — 조직 화면의 메뉴와 섞이지 않는다
  const menu = page.getByRole('navigation', { name: '왼쪽 메뉴' });
  await expect(menu.getByRole('link')).toHaveText(['서비스 관리']);
  await shot(page, '설치-02-서비스-관리-입구');

  const me = await page.request.get('/api/v1/me');
  expect(me.status()).toBe(200);
  const body = await me.json();
  expect(body.kind).toBe('서비스 관리자');
  expect(body.org_name).toBe('MLAA 운영');

  // 첫 주소로 다시 와도 입구로 간다
  await page.goto('/');
  await expect(page).toHaveURL(/\/ops$/);
  await expect(
    page.getByRole('heading', { name: '서비스 관리 화면은 준비 중입니다' }),
  ).toBeVisible();

  // 휴대폰 폭 — 가로로 넘치지 않는다
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(
    page.getByRole('heading', { name: '서비스 관리 화면은 준비 중입니다' }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, '설치-03-서비스-관리-입구-휴대폰');

  // 입구는 프로젝트 목록 · 조직 범위의 권한을 묻지 않는다
  expect(asked).not.toContain('/api/v1/projects');
  expect(asked).not.toContain('/api/v1/me/permissions');
  console.log(
    `첫 접속 ~ 입구에서 실패한 API ${failed.length}건${failed.length ? `: ${failed.join(' / ')}` : ''}`,
  );
});
