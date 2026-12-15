import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
  enterRequirements,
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
  await enterRequirements(member);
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
    // 제공 탭은 설계한 인터페이스 목록이다 — 구현된 API를 볼 곳을 글로 알린다
    await expect(
      member.getByText('구현된 API는 프로젝트의 API 문서에서 확인합니다', { exact: false }),
    ).toBeVisible();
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

  await test.step('오류 코드 표 위의 [오류 코드 고르기]는 편집 패널을 오류 코드 줄 자리로 연다', async () => {
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 고치기$/ });
    await detail.getByRole('button', { name: '오류 코드 고르기' }).click();
    const panel = member.getByRole('complementary', { name: '인터페이스 고치기' });
    const errors = panel.getByRole('group', { name: /^오류 코드/ });
    await expect(errors.getByRole('checkbox').first()).toBeFocused();
    await shot(member, 'write-pick-errors');
    await panel.getByRole('button', { name: '취소' }).click();
    await expect(panel).toHaveCount(0);
  });

  await test.step('이력의 버전에서 두 버전을 나란히 견주고 바뀐 곳 사이를 옮긴다', async () => {
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 고치기$/ });
    await detail.getByRole('tab', { name: '이력' }).click();
    // 이력 탭의 자리마다 이 화면의 설계 항목 표지가 달려 있다(줄기 · 종류 · 비교)
    await expect(detail.locator('[data-design-id="PG-DSN-31-T3:kind"]')).toBeVisible();
    await expect(detail.locator('[data-design-id="PG-DSN-31-T3:t-stem"]')).toBeVisible();
    await shot(member, 'history-stem');
    await detail.getByRole('tab', { name: /^버전/ }).click();
    await expect(detail.locator('[data-design-id="PG-DSN-31-T3:d-cmp"]')).toBeVisible();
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

// 오류 코드 탭의 쓰기 — 만들기(같은 코드 막기) → API에서 고르면 쓰는 경로 수가 는다 → 대응을 적어 고치는 사이 충돌 →
// 휴지통으로(쓰는 경로 수를 알림) → 복원 → 쓰기 권한이 없는 계정에는 단추가 없다.
test('오류 코드를 만들고, API에서 고르고, 대응을 채우고, 휴지통에 넣었다가 되살린다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  const failures = collectFailures(member);
  await activateMember(member, issued, { standInForCheck: false });

  const projectName = `오류 코드 프로젝트 ${tag.slice(-6)}`;
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(projectName);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const errorsUrl = `/projects/${projectId}/design/interfaces?tab=errors`;
  const table = member.getByRole('table', { name: '오류 코드 모아 보기' });

  let codeId = '';
  await test.step('오류 코드 더하기 — 빈 칸은 그 칸 아래에 알리고, 저장하면 표에 한 줄 는다', async () => {
    await member.goto(errorsUrl);
    await expect(table).toContainText('[오류 코드 더하기]로 만들고');
    await member.getByRole('button', { name: '오류 코드 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '오류 코드 더하기' });
    await expect(panel.getByLabel('오류 코드', { exact: true })).toBeFocused();
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('오류 코드을(를) 정해 주세요')).toBeVisible();
    await expect(panel.getByText('HTTP 상태을(를) 정해 주세요')).toBeVisible();
    await panel.getByLabel('오류 코드', { exact: true }).fill('stale_version');
    await expect(panel.getByText('오류 코드을(를) 정해 주세요')).toHaveCount(0);
    await panel.getByLabel('HTTP 상태').fill('409');
    await panel.getByLabel('보일 메시지').fill('그 사이 다른 저장이 있었습니다');
    await shot(member, 'error-code-new-panel');
    const made = member.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/api/v1/projects/${projectId}/records`,
    );
    await panel.getByRole('button', { name: '저장' }).click();
    const response = await made;
    expect(response.status()).toBe(201);
    // 이름을 따로 묻지 않고 코드로 둔다
    expect(response.request().postDataJSON()).toEqual(
      expect.objectContaining({ kind: '오류 코드', title: 'stale_version' }),
    );
    codeId = ((await response.json()) as { id: string }).id;
    await expect(member.getByText('저장했습니다')).toBeVisible();
    const row = table.getByRole('row', { name: /stale_version/ });
    await expect(row).toContainText('409');
    await expect(row).toContainText('미정');
    await expect(row.getByRole('cell').nth(4)).toHaveText('0');
  });

  await test.step('같은 코드는 저장하지 않고 코드 칸 아래에 알린다 — 적은 것이 있으면 닫기 전에 한 번 묻는다', async () => {
    await member.getByRole('button', { name: '오류 코드 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '오류 코드 더하기' });
    await panel.getByLabel('오류 코드', { exact: true }).fill('Stale_Version');
    await panel.getByLabel('HTTP 상태').fill('409');
    await panel.getByLabel('보일 메시지').fill('같은 코드');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('같은 코드가 이미 있습니다', { exact: false })).toBeVisible();
    await panel.getByRole('button', { name: '취소' }).click();
    await panel
      .getByRole('group', { name: '적은 것을 버릴까요' })
      .getByRole('button', { name: '버리고 닫기' })
      .click();
    await expect(panel).toHaveCount(0);
    await expect(table.getByRole('row', { name: /stale_version/i })).toHaveCount(1);
  });

  await test.step('API 하나의 편집에서 그 코드를 고르면 쓰는 경로 수가 1이 된다', async () => {
    await member.goto(`/projects/${projectId}/design/interfaces`);
    await member.getByRole('button', { name: '경로 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '경로 더하기' });
    await panel.getByLabel('이름').fill('기록 고치기');
    await panel.getByLabel('메서드').selectOption('PUT');
    await panel.getByLabel('경로', { exact: true }).fill('/api/v1/records/{record_id}');
    await panel.getByLabel('stale_version', { exact: false }).check();
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByRole('region', { name: /^API-\d+ 기록 고치기$/ })).toBeVisible();
    await member.goto(errorsUrl);
    await expect(
      table
        .getByRole('row', { name: /stale_version/ })
        .getByRole('cell')
        .nth(4),
    ).toHaveText('1');
  });

  await test.step('대응을 적어 고친다 — 그 사이 다른 저장이 끼면 두 값을 나란히 보이고 내 것을 다시 적용한다', async () => {
    await table.getByRole('button', { name: 'stale_version 편집' }).click();
    const panel = member.getByRole('complementary', { name: '오류 코드 고치기' });
    await expect(panel.getByText(/버전 1에서 고치는 중/)).toBeVisible();
    await expect(panel.getByLabel('오류 코드', { exact: true })).toHaveValue('stale_version');
    await panel.getByLabel('대응').fill('지금 판을 다시 읽고 바꾼 칸만 다시 적용한다');
    const other = await send(member, 'PUT', `/api/v1/records/${codeId}`, {
      base_version: 1,
      title: 'stale_version',
      field_values: {
        'erc.code': 'stale_version',
        'erc.http': '409',
        'erc.message': '다른 사람이 먼저 저장했습니다',
      },
    });
    expect(other.status).toBe(200);
    await panel.getByRole('button', { name: '저장' }).click();
    const conflict = panel.getByRole('region', { name: '그 사이 다른 저장이 있었습니다' });
    await expect(conflict).toBeVisible();
    const rows = conflict.getByRole('table', { name: '달라진 칸' });
    await expect(rows.getByRole('row', { name: /보일 메시지/ })).toContainText('먼저 저장했습니다');
    await expect(rows.getByRole('row', { name: /대응/ })).toContainText('다시 적용한다');
    await expect(rows.getByRole('row', { name: /^이름/ })).toHaveCount(0);
    await shot(member, 'error-code-conflict');
    await conflict.getByRole('button', { name: /내 것 다시 적용/ }).click();
    await expect(panel.getByText(/버전 2 위에 내가 바꾼 칸을 다시 얹었습니다/)).toBeVisible();
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    const row = table.getByRole('row', { name: /stale_version/ });
    await expect(row).toContainText('다시 적용한다');
    await expect(row).toContainText('먼저 저장했습니다');
    await expect(row).not.toContainText('미정');
    await shot(member, 'error-code-filled');
  });

  await test.step('휴지통으로 옮길 때 쓰는 경로 수를 알리고, 휴지통에서 되살린다', async () => {
    await table.getByRole('button', { name: 'stale_version 휴지통으로' }).click();
    await expect(member.getByText(/고른 경로가\s*1곳 있습니다/)).toBeVisible();
    await shot(member, 'error-code-trash-confirm');
    await member
      .getByRole('group', { name: '휴지통으로 옮기기' })
      .getByRole('button', { name: '휴지통으로 옮기기' })
      .click();
    await expect(member.getByText('휴지통으로 옮겼습니다', { exact: false })).toBeVisible();
    await expect(table.getByRole('row', { name: /stale_version/ })).toHaveCount(0);
    const binToggle = member.getByRole('checkbox', { name: '휴지통' });
    await binToggle.click();
    await expect(binToggle).toBeChecked();
    const bin = member.getByRole('table', { name: '휴지통의 오류 코드' });
    await expect(bin.getByRole('row', { name: /stale_version/ })).toBeVisible();
    await expect(member.getByRole('button', { name: '오류 코드 더하기' })).toHaveCount(0);
    await bin.getByRole('button', { name: /복원/ }).click();
    await expect(member.getByText('복원했습니다')).toBeVisible();
    await binToggle.click();
    await expect(binToggle).not.toBeChecked();
    await expect(table.getByRole('row', { name: /stale_version/ })).toBeVisible();
  });

  await test.step('쓰기 권한이 없는 계정에는 더하기 · 편집 · 휴지통으로 단추가 없다', async () => {
    const viewerAccount = await issueMember(page, `${tag}-v`, '조회자', projectName);
    const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const viewer = await viewerContext.newPage();
    await addVirtualAuthenticator(viewerContext, viewer);
    await activateMember(viewer, viewerAccount, { standInForCheck: false });
    await viewer.goto(errorsUrl);
    const seen = viewer.getByRole('table', { name: '오류 코드 모아 보기' });
    await expect(seen.getByRole('row', { name: /stale_version/ })).toBeVisible();
    await expect(viewer.getByRole('button', { name: '오류 코드 더하기' })).toHaveCount(0);
    await expect(viewer.getByRole('button', { name: /편집$/ })).toHaveCount(0);
    await expect(viewer.getByRole('button', { name: /휴지통으로$/ })).toHaveCount(0);
    await viewerContext.close();
  });

  const recordFailures = failures.filter((line) => /\/api\/v1\/(projects|records)/.test(line));
  expect(recordFailures.filter((line) => !line.startsWith('409 PUT /api/v1/records/'))).toEqual([]);
  expect(recordFailures.filter((line) => line.startsWith('409 PUT'))).toHaveLength(1);
  await memberContext.close();
});

// 조회 정의 — 연산 목록에서 만들고 고치고, 휴지통으로 옮겼다가 복원한다(공통 편집 틀 그대로)
test('조회 정의를 만들고 고치고, 휴지통에 넣었다가 되살린다', async ({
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
  await member.getByLabel('프로젝트 이름').fill(`조회 정의 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const ops = member.getByRole('table', { name: '연산 표' });

  await test.step('조회 정의 더하기 — 빈 칸은 그 칸 아래에 알리고, 저장하면 새 줄이 펼쳐진다', async () => {
    await member.goto(`/projects/${projectId}/design/interfaces?view=ops`);
    await expect(ops).toContainText('[조회 정의 더하기]로 만듭니다');
    await member.getByRole('button', { name: '조회 정의 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '조회 정의 더하기' });
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('이름을 적어 주세요')).toBeVisible();
    await expect(panel.getByText('조회 목적을(를) 정해 주세요')).toBeVisible();
    await expect(panel.getByText('권한 범위을(를) 정해 주세요')).toBeVisible();
    await panel.getByLabel('이름').fill('요구 목록 조회');
    await panel.getByLabel('조회 목적').fill('기획자가 프로젝트의 요구를 찾아 읽는다');
    await panel.getByLabel('권한 범위').fill('프로젝트 구성원 — 자기 프로젝트의 것만');
    await shot(member, 'query-new-panel');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await expect(ops.getByRole('row', { name: /요구 목록 조회/ })).toBeVisible();
    await expect(ops).toContainText('기획자가 프로젝트의 요구를 찾아 읽는다');
    await expect(ops).toContainText('해당 없음');
  });

  await test.step('펼친 줄에서 편집 — 쪽 넘김을 적어 고친다', async () => {
    await ops.getByRole('button', { name: /^QRY-\d+ 편집$/ }).click();
    const panel = member.getByRole('complementary', { name: '조회 정의 고치기' });
    await expect(panel.getByLabel('이름')).toHaveValue('요구 목록 조회');
    await panel.getByLabel('쪽 넘김').fill('쪽 번호 · 한 쪽 50줄');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('저장했습니다')).toBeVisible();
    await expect(ops).toContainText('쪽 번호 · 한 쪽 50줄');
    await shot(member, 'query-edited');
  });

  await test.step('휴지통으로 옮기고 휴지통에서 되살린다', async () => {
    await ops.getByRole('button', { name: /^QRY-\d+ 휴지통으로$/ }).click();
    await member
      .getByRole('group', { name: '휴지통으로 옮기기' })
      .getByRole('button', { name: '휴지통으로 옮기기' })
      .click();
    await expect(member.getByText('휴지통으로 옮겼습니다', { exact: false })).toBeVisible();
    await expect(ops.getByRole('row', { name: /요구 목록 조회/ })).toHaveCount(0);
    const binToggle = member.getByRole('checkbox', { name: '휴지통' });
    await binToggle.click();
    await expect(binToggle).toBeChecked();
    const bin = member.getByRole('table', { name: '휴지통의 조회 정의' });
    await expect(bin.getByRole('row', { name: /요구 목록 조회/ })).toBeVisible();
    await shot(member, 'query-trash');
    await bin.getByRole('button', { name: /복원/ }).click();
    await expect(member.getByText('복원했습니다')).toBeVisible();
    await binToggle.click();
    await expect(binToggle).not.toBeChecked();
    await expect(ops.getByRole('row', { name: /요구 목록 조회/ })).toBeVisible();
  });

  const recordFailures = failures.filter((line) => /\/api\/v1\/(projects|records)/.test(line));
  expect(recordFailures).toEqual([]);
  await memberContext.close();
});

// 요청 칸 · 응답 칸 — 인터페이스 본문에서 더하고, 응답 칸에 원천 컬럼을 잇고, 고치고, 휴지통으로 옮겼다가 복원한다
test('요청 칸과 응답 칸을 더하고, 원천 컬럼을 잇고, 휴지통에 넣었다가 되살린다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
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
  await member.getByLabel('프로젝트 이름').fill(`칸 편집 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const records = `/api/v1/projects/${projectId}/records`;
  const withoutSource = async () => {
    const summary = await member.evaluate(
      async (url) => (await (await fetch(url)).json()) as Record<string, number>,
      `/api/v1/projects/${projectId}/interfaces/summary`,
    );
    return summary.response_fields_without_source;
  };

  let apiId = '';
  await test.step('인터페이스 하나와 테이블 · 컬럼 둘을 먼저 둔다', async () => {
    const api = await send(member, 'POST', records, {
      kind: 'API',
      title: '요구 목록',
      field_values: { 'api.method': 'GET', 'api.path': '/api/v1/requirements' },
    });
    expect(api.status).toBe(201);
    apiId = String(api.body.id);
    const table = await send(member, 'POST', records, {
      kind: '테이블',
      title: '요구',
      field_values: { 'tbl.lname': '요구', 'tbl.type': '기본', 'tbl.view': '둘 다' },
    });
    expect(table.status).toBe(201);
    for (const [order, name] of [
      [1, '요구 제목'],
      [2, '요구 상태'],
    ] as const) {
      const column = await send(member, 'POST', records, {
        kind: '컬럼',
        title: name,
        field_values: {
          'col.table': table.body.id,
          'col.order': order,
          'col.lname': name,
          'col.notnull': true,
          'col.pii': false,
          'col.enc': false,
          'col.view': '둘 다',
        },
      });
      expect(column.status).toBe(201);
    }
  });

  const detail = member.getByRole('region', { name: /^API-\d+ 요구 목록$/ });
  const requestTable = detail.getByRole('table', { name: '요청 칸 표' });
  const responseTable = detail.getByRole('table', { name: '응답 칸 표 — 200' });

  await test.step('요청 칸 더하기 — 빈 칸은 그 칸 아래에 알리고, 저장하면 요청 칸 표에 한 줄 는다', async () => {
    await member.goto(`/projects/${projectId}/design/interfaces?open=${apiId}`);
    await expect(detail).toContainText('[요청 칸 더하기]로');
    await detail.getByRole('button', { name: '요청 칸 더하기' }).click();
    const panel = detail.getByRole('complementary', { name: '요청 칸 더하기' });
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('이름을 적어 주세요')).toBeVisible();
    await expect(panel.getByText('타입을(를) 정해 주세요')).toBeVisible();
    await panel.getByLabel('이름').fill('page');
    await expect(panel.getByLabel('위치')).toHaveValue('질의');
    await panel.getByLabel('타입').fill('integer');
    await panel.getByLabel('예시 값').fill('1');
    await shot(member, 'field-request-new-panel');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(detail.getByText('칸을 저장했습니다')).toBeVisible();
    await expect(requestTable.getByRole('row', { name: /page/ })).toContainText('integer');
    await expect(requestTable.getByRole('row', { name: /page/ })).toContainText('질의');
  });

  await test.step('응답 칸 더하기 — 원천이 없으면 「원천 없음」으로 보이고 현황의 수에 든다', async () => {
    await detail.getByRole('button', { name: '응답 칸 더하기' }).click();
    const panel = detail.getByRole('complementary', { name: '응답 칸 더하기' });
    await expect(panel.getByLabel('상태 코드')).toHaveValue('200');
    await panel.getByLabel('이름').fill('title');
    await panel.getByLabel('타입').fill('string');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(detail.getByText('칸을 저장했습니다')).toBeVisible();
    await expect(responseTable.getByRole('row', { name: /title/ })).toContainText('원천 없음');
    expect(await withoutSource()).toBe(1);
  });

  await test.step('응답 칸을 편집해 원천 컬럼을 찾아 잇는다 — 현황의 「원천 없는 응답 칸」이 1 준다', async () => {
    await responseTable.getByRole('button', { name: 'title 편집' }).click();
    const panel = detail.getByRole('complementary', { name: '응답 칸 고치기' });
    await expect(panel.getByLabel('이름')).toHaveValue('title');
    const finder = detail.getByRole('region', { name: '원천 컬럼 찾기' });
    await finder.getByLabel('원천 컬럼 찾기').fill('요구 제목');
    await finder.getByRole('button', { name: '찾기' }).click();
    await expect(finder.getByRole('status')).toContainText('맞는 컬럼 1개');
    const source = panel.getByLabel('원천 컬럼');
    const columnId = await source.locator('option', { hasText: '요구 제목' }).getAttribute('value');
    await source.selectOption(columnId ?? '');
    await shot(member, 'field-response-source');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(detail.getByText('칸을 저장했습니다')).toBeVisible();
    await expect(responseTable.getByRole('row', { name: /title/ })).toContainText('요구 제목');
    await expect(responseTable.getByRole('row', { name: /title/ })).not.toContainText('원천 없음');
    expect(await withoutSource()).toBe(0);
    await shot(member, 'field-tables');
  });

  await test.step('요청 칸을 휴지통으로 옮기고 칸 휴지통에서 되살린다', async () => {
    await requestTable.getByRole('button', { name: 'page 휴지통으로' }).click();
    await detail
      .getByRole('group', { name: '휴지통으로 옮기기' })
      .getByRole('button', { name: '휴지통으로 옮기기' })
      .click();
    await expect(detail.getByText('칸을 휴지통으로 옮겼습니다', { exact: false })).toBeVisible();
    await expect(detail).toContainText('[요청 칸 더하기]로');
    await detail.getByRole('button', { name: '칸 휴지통 보기' }).click();
    const bin = detail.getByRole('table', { name: '휴지통의 칸' });
    await expect(bin.getByRole('row', { name: /page/ })).toBeVisible();
    await shot(member, 'field-trash');
    await bin.getByRole('button', { name: /복원/ }).click();
    await expect(member.getByText('복원했습니다')).toBeVisible();
    await detail.getByRole('button', { name: '칸 휴지통 닫기' }).click();
    await expect(requestTable.getByRole('row', { name: /page/ })).toBeVisible();
  });

  const recordFailures = failures.filter((line) => /\/api\/v1\/(projects|records)/.test(line));
  expect(recordFailures).toEqual([]);
  await memberContext.close();
});
