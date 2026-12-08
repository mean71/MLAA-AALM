import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 기록 쓰기 공통 틀을 인터페이스(API) 하나로 끝까지 쓴다:
// 경로 더하기(옆 패널) → 고치기 → 그 사이 다른 저장이 끼어 충돌 → 내 것 다시 적용해 저장 → 이력에서 두 버전 비교 →
// 휴지통으로 → 휴지통에서 복원.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

/** 그 창의 로그인 세션으로 쓰기 요청을 보낸다 — 위조 방지 값과 요청 번호를 붙인다 */
async function send(page: Page, method: string, path: string, body: unknown) {
  return page.evaluate(
    async ({ verb, url, payload }) => {
      const xsrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? '';
      const response = await fetch(url, {
        method: verb,
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          'X-XSRF-TOKEN': decodeURIComponent(xsrf),
        },
        body: JSON.stringify(payload),
      });
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    },
    { verb: method, url: path, payload: body },
  );
}

test('인터페이스를 만들고 고치고, 충돌을 풀고, 버전을 견주고, 휴지통에 넣었다가 되살린다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  const failures = collectFailures(member);
  await activateMember(member, issued, { standInForCheck: false });

  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`쓰기 틀 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;

  await test.step('오류 코드 둘을 먼저 둔다', async () => {
    for (const [code, http] of [
      ['not_visible', '404'],
      ['version_conflict', '409'],
    ]) {
      const made = await send(member, 'POST', `/api/v1/projects/${projectId}/records`, {
        kind: '오류 코드',
        title: code,
        field_values: { 'erc.code': code, 'erc.http': http, 'erc.message': code + ' 뜻' },
      });
      expect(made.status).toBe(201);
    }
  });

  let recordId = '';
  await test.step('경로 더하기 — 옆 패널에서 칸을 채우고 저장하면 새 줄이 펼쳐진다', async () => {
    await member.goto(`/projects/${projectId}/design/interfaces`);
    await member.getByRole('button', { name: '경로 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '경로 더하기' });
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('이름을 적어 주세요')).toBeVisible();
    await expect(panel.getByText('경로을(를) 정해 주세요')).toBeVisible();
    await panel.getByLabel('이름').fill('기록 고치기');
    await panel.getByLabel('메서드').selectOption('PUT');
    await panel.getByLabel('경로', { exact: true }).fill('records/{record_id}');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('경로는 「/」로 시작합니다', { exact: false })).toBeVisible();
    await panel.getByLabel('경로', { exact: true }).fill('/api/v1/records/{record_id}');
    // 고치면 그 칸의 오류 글이 그 자리에서 사라진다
    await expect(panel.getByText('경로는 「/」로 시작합니다', { exact: false })).toHaveCount(0);
    await panel.getByLabel('묶음(태그)').fill('기록 엔진');
    await panel.getByLabel('not_visible', { exact: false }).check();
    await shot(member, 'write-new-panel');
    await panel.getByRole('button', { name: '저장' }).click();
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 고치기$/ });
    await expect(detail).toBeVisible();
    await expect(detail.getByRole('table', { name: '오류 코드 표' })).toContainText('not_visible');
    recordId = new URL(member.url()).searchParams.get('open') ?? '';
    expect(recordId).not.toBe('');
  });

  await test.step('고치는 사이 다른 저장이 끼면 달라진 칸을 보이고, 내 것을 다시 적용해 저장한다', async () => {
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 고치기$/ });
    await detail.getByRole('button', { name: '편집' }).click();
    const panel = member.getByRole('complementary', { name: '인터페이스 고치기' });
    await expect(panel.getByText(/버전 1에서 고치는 중/)).toBeVisible();
    await panel.getByLabel('요약').fill('기록 하나를 새 버전으로 고친다');
    await panel.getByLabel('version_conflict', { exact: false }).check();
    // 다른 사람이 같은 기록을 먼저 저장한다(버전 2) — 지금 판을 읽어 권한 칸 하나만 바꾼다
    const now = await member.evaluate(async (id) => {
      const response = await fetch(`/api/v1/records/${id}`);
      return (await response.json()) as { title: string; field_values: Record<string, unknown> };
    }, recordId);
    const other = await send(member, 'PUT', `/api/v1/records/${recordId}`, {
      base_version: 1,
      title: now.title,
      field_values: { ...now.field_values, 'api.perm': 'P-REQ' },
    });
    expect(other.status).toBe(200);
    await panel.getByRole('button', { name: '저장' }).click();
    const conflict = panel.getByRole('region', { name: '그 사이 다른 저장이 있었습니다' });
    await expect(conflict).toBeVisible();
    const rows = conflict.getByRole('table', { name: '달라진 칸' });
    await expect(rows.getByRole('row', { name: /필요한 권한/ })).toContainText('P-REQ');
    await expect(rows.getByRole('row', { name: /요약/ })).toContainText('새 버전으로 고친다');
    await shot(member, 'write-conflict');
    await conflict.getByRole('button', { name: /내 것 다시 적용/ }).click();
    await expect(panel.getByText(/버전 2 위에 내가 바꾼 칸을 다시 얹었습니다/)).toBeVisible();
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(detail.getByText('저장했습니다')).toBeVisible();
    await expect(detail.getByText(/초안 · 버전 3/)).toBeVisible();
    await expect(detail.getByRole('table', { name: '오류 코드 표' })).toContainText(
      'version_conflict',
    );
  });

  await test.step('이력의 버전에서 두 버전을 나란히 견주고 바뀐 곳 사이를 옮긴다', async () => {
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 고치기$/ });
    await detail.getByRole('tab', { name: '이력' }).click();
    await detail.getByRole('tab', { name: /^버전/ }).click();
    const compare = detail.getByRole('region', { name: '두 버전 비교' });
    await compare.getByLabel('앞 버전').selectOption('1');
    await expect(compare.getByRole('status')).toContainText('바뀐 칸 2');
    await expect(compare.getByRole('status')).toContainText('줄 더함 1');
    const table = compare.getByRole('table', { name: '버전 1과 버전 3의 칸' });
    await expect(table.getByRole('row', { name: /요약/ })).toContainText('새 버전으로 고친다');
    await expect(table.getByText('+ 더함')).toBeVisible();
    await compare.getByRole('button', { name: '다음 바뀐 곳' }).click();
    await expect(table.locator('tr[aria-current="true"]')).toHaveCount(1);
    await compare.getByLabel('바뀐 것만').uncheck();
    await expect(table.getByRole('row', { name: /^메서드/ })).toBeVisible();
    await shot(member, 'write-compare');
  });

  await test.step('휴지통으로 옮기고 휴지통에서 되살린다', async () => {
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 고치기$/ });
    await detail.getByRole('button', { name: '휴지통으로' }).click();
    await detail
      .getByRole('group', { name: '휴지통으로 옮기기' })
      .getByRole('button', {
        name: '휴지통으로 옮기기',
      })
      .click();
    await expect(detail).toHaveCount(0);
    const paths = member.getByRole('table', { name: '경로 표' });
    await expect(paths.getByText('/api/v1/records/{record_id}')).toHaveCount(0);
    // 휴지통 켜기는 주소의 조건을 바꾸므로 화면이 다시 그려진 뒤에 켜짐으로 보인다
    const binToggle = member.getByRole('checkbox', { name: '휴지통' });
    await binToggle.click();
    await expect(binToggle).toBeChecked();
    const bin = member.getByRole('table', { name: '휴지통의 인터페이스' });
    await expect(bin.getByRole('row', { name: /기록 고치기/ })).toBeVisible();
    await shot(member, 'write-trash');
    await bin.getByRole('button', { name: /복원/ }).click();
    await expect(member.getByText('복원했습니다')).toBeVisible();
    await binToggle.click();
    await expect(binToggle).not.toBeChecked();
    await expect(paths.getByText('/api/v1/records/{record_id}')).toBeVisible();
  });

  // 기록 · 프로젝트 요청에서는 일부러 낸 저장 충돌 하나 말고 실패가 없다(지운 기록의 상세를 다시 부르지 않는다)
  const recordFailures = failures.filter((line) => /\/api\/v1\/(projects|records)/.test(line));
  expect(recordFailures.filter((line) => !line.startsWith('409 PUT /api/v1/records/'))).toEqual([]);
  expect(recordFailures.filter((line) => line.startsWith('409 PUT'))).toHaveLength(1);
  await memberContext.close();
});
