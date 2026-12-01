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
// 이메일 인증 → 패스키 등록 → 로그인까지 간다. 서비스 관리 화면은 아직 없다 — 「들어와진다」까지만 본다.
// 서버를 새로 띄운 뒤 한 번만 통과한다(링크는 한 번만 쓰인다).

const ADMIN_EMAIL = 'ops@mlaa.test';

test('설치가 낸 첫 접속 링크로 서비스 관리자가 패스키를 등록하고 로그인한다', async ({
  page,
  context,
}) => {
  await addVirtualAuthenticator(context, page);
  const failed = collectFailures(page);
  const activationCode = await activationCodeFor(ADMIN_EMAIL);

  await page.goto(`/activate#${activationCode}`);
  await expect(page.getByText('운영 담당 · 서비스 관리자').first()).toBeVisible();
  await shot(page, '설치-01-첫-접속');
  await activateMember(
    page,
    { memberEmail: ADMIN_EMAIL, memberName: '운영 담당', activationCode },
    { standInForCheck: false },
  );
  await shot(page, '설치-02-로그인-뒤');

  const me = await page.request.get('/api/v1/me');
  expect(me.status()).toBe(200);
  const body = await me.json();
  expect(body.kind).toBe('서비스 관리자');
  expect(body.org_name).toBe('MLAA 운영');
  // 서비스 관리 화면(PG-ADM-00)은 다음 조각 — 로그인 뒤 화면이 부른 API의 실패는 기록만 한다
  console.log(
    `로그인 뒤 실패한 API ${failed.length}건${failed.length ? `: ${failed.join(' / ')}` : ''}`,
  );
});
