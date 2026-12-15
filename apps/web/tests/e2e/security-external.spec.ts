import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  enterRequirements,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 보안 설계(자산 → 위협 → 대응책 → 잇기 → 대응책 없는 위협 거르기 → 저장 충돌 → 휴지통 · 복원)와
// 외부 연계(연계 → 전문 항목 더하기 · 차례 바꾸기 · 삭제), 조회자에게는 쓰기 단추가 없음.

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

test('위협을 적고 대응책을 잇고, 외부 연계의 전문 항목을 차례대로 적는다', async ({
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

  const projectName = `보안 연계 프로젝트 ${tag.slice(-6)}`;
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(projectName);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const securityPath = `/projects/${projectId}/architecture/threat-model`;

  await test.step('빈 보안 설계에서 자산 하나를 더한다', async () => {
    await member.goto(securityPath + '?view=asset');
    await expect(member.getByText('자산이 아직 없습니다', { exact: false })).toBeVisible();
    await member.getByRole('button', { name: '자산 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '자산 더하기' });
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('이름을 적어 주세요')).toBeVisible();
    await panel.getByLabel('이름').fill('로그인 세션');
    await panel.getByLabel('종류').selectOption('자격 증명');
    await panel.getByLabel('민감도').selectOption('기밀');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByRole('table', { name: '자산 표' })).toContainText('AS-0001');
  });

  await test.step('위협과 대응책을 적고 위협에서 대응책을 잇는다', async () => {
    await member.getByRole('tab', { name: '대응책' }).click();
    await member.getByRole('button', { name: '대응책 더하기' }).click();
    const measure = member.getByRole('complementary', { name: '대응책 더하기' });
    await measure.getByLabel('이름').fill('세션을 짧게 두고 다시 확인한다');
    await measure.getByLabel('종류').selectOption('예방');
    await measure.getByRole('button', { name: '저장' }).click();
    await expect(member.getByRole('table', { name: '대응책 표' })).toContainText('CT-0001');

    await member.getByRole('tab', { name: '위협' }).click();
    for (const name of ['세션 가로채기', '기록 몰래 바꾸기']) {
      await member.getByRole('button', { name: '위협 더하기' }).click();
      const panel = member.getByRole('complementary', { name: '위협 더하기' });
      await panel.getByLabel('이름').fill(name);
      await panel.getByLabel('분류').selectOption('위장');
      await panel.getByLabel('시나리오').fill(name + ' 시나리오');
      await panel.getByLabel('가능성').selectOption('중');
      await panel.getByLabel('영향').selectOption('상');
      await panel.getByRole('button', { name: '저장' }).click();
      await expect(member.getByRole('table', { name: '위협 표' })).toContainText(name);
    }
    const table = member.getByRole('table', { name: '위협 표' });
    await table.getByRole('button', { name: '세션 가로채기' }).click();
    const panel = member.getByRole('complementary', { name: /^TH-\d+ 세션 가로채기$/ });
    await panel
      .getByLabel('대응책 고르기')
      .selectOption({ label: 'CT-0001 세션을 짧게 두고 다시 확인한다' });
    await panel.getByRole('button', { name: '대응책 잇기' }).click();
    await expect(table.getByRole('row', { name: /세션 가로채기/ })).toContainText('CT-0001');
    await expect(member.getByRole('heading', { name: /대응책 없는\s+위협 1/ })).toBeVisible();
    await shot(member, 'security-threats');
    await member.getByLabel('빠진 것만').selectOption('uncovered');
    await expect(table.getByRole('button', { name: '세션 가로채기' })).toHaveCount(0);
    await expect(table.getByRole('button', { name: '기록 몰래 바꾸기' })).toBeVisible();
    await member.getByLabel('빠진 것만').selectOption('');
  });

  await test.step('고치는 사이 다른 저장이 끼면 내 것을 다시 적용해 저장한다', async () => {
    const table = member.getByRole('table', { name: '위협 표' });
    await table.getByRole('button', { name: '기록 몰래 바꾸기' }).click();
    const view = member.getByRole('complementary', { name: /^TH-\d+ 기록 몰래 바꾸기$/ });
    await view.getByRole('button', { name: '편집' }).click();
    const panel = member.getByRole('complementary', { name: '위협 고치기' });
    await panel.getByLabel('잔여 위험').selectOption('상');
    const id = await member.evaluate(async (project) => {
      const response = await fetch(`/api/v1/projects/${project}/records?kind=${'위협'}`);
      const body = (await response.json()) as { items: { id: string; title: string }[] };
      return body.items.find((item) => item.title === '기록 몰래 바꾸기')!.id;
    }, projectId);
    const now = await member.evaluate(async (record) => {
      const response = await fetch(`/api/v1/records/${record}`);
      return (await response.json()) as { title: string; field_values: Record<string, unknown> };
    }, id);
    const other = await send(member, 'PUT', `/api/v1/records/${id}`, {
      base_version: 1,
      title: now.title,
      field_values: { ...now.field_values, 'thr.impact': '하' },
    });
    expect(other.status).toBe(200);
    await panel.getByRole('button', { name: '저장' }).click();
    const conflict = panel.getByRole('region', { name: '그 사이 다른 저장이 있었습니다' });
    await expect(conflict).toBeVisible();
    await shot(member, 'security-conflict');
    await conflict.getByRole('button', { name: /내 것 다시 적용/ }).click();
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(table.getByRole('row', { name: /기록 몰래 바꾸기/ })).toContainText('상');
  });

  await test.step('위협을 휴지통으로 옮기고 되살린다', async () => {
    const view = member.getByRole('complementary', { name: /^TH-\d+ 기록 몰래 바꾸기$/ });
    await view.getByRole('button', { name: '삭제' }).click();
    await view
      .getByRole('group', { name: '휴지통으로 옮기기' })
      .getByRole('button', { name: '휴지통으로 옮기기' })
      .click();
    await expect(view).toHaveCount(0);
    await member.getByRole('checkbox', { name: '휴지통' }).check();
    await member
      .getByRole('table', { name: '휴지통의 위협' })
      .getByRole('button', { name: /복원/ })
      .click();
    await expect(member.getByText('복원했습니다')).toBeVisible();
    await member.getByRole('checkbox', { name: '휴지통' }).uncheck();
    await expect(member.getByRole('table', { name: '위협 표' })).toContainText('기록 몰래 바꾸기');
  });

  await test.step('외부 연계를 더하고 전문 항목 둘의 차례를 바꾸고 하나를 지운다', async () => {
    const made = await send(member, 'POST', `/api/v1/projects/${projectId}/records`, {
      kind: '아키텍처 요소',
      title: '메일 서비스',
      field_values: { 'ael.kind': '바깥 시스템', 'ael.phase': '현행' },
    });
    expect(made.status).toBe(201);
    await member.goto(`/projects/${projectId}/design/interfaces?tab=external`);
    await member.getByRole('button', { name: '외부 연계 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '외부 연계 더하기' });
    await panel.getByLabel('이름').fill('인증 번호 메일 보내기');
    await panel.getByLabel('상대 시스템').selectOption({ index: 1 });
    await panel.getByLabel('방향').selectOption('보냄');
    await panel.getByLabel('방식').selectOption('API');
    await panel.getByLabel('안 될 때의 처리').fill('다시 보내기를 안내한다');
    await panel.getByRole('button', { name: '저장' }).click();
    const detail = member.getByRole('complementary', { name: /^EXT-\d+ 인증 번호 메일 보내기$/ });
    const fields = detail.getByRole('region', { name: '전문 항목' });
    for (const name of ['받는 주소', '제목']) {
      await fields.getByRole('button', { name: '전문 항목 더하기' }).click();
      await fields.getByLabel('이름').fill(name);
      await fields.getByLabel('형', { exact: true }).fill('문자');
      await fields.getByRole('button', { name: '항목 저장' }).click();
      await expect(fields.getByRole('listitem').filter({ hasText: name })).toBeVisible();
    }
    await fields.getByRole('button', { name: '제목 위로' }).click();
    await expect(fields.getByRole('listitem').first()).toContainText('제목');
    await shot(member, 'external-detail');
    await fields.getByRole('button', { name: '받는 주소 삭제' }).click();
    await fields.getByRole('button', { name: '휴지통으로 옮기기' }).click();
    await expect(fields.getByRole('listitem')).toHaveCount(1);
  });

  await test.step('연계를 고치면 표의 버전이 오르고, 이력 탭에서 두 버전을 견준다', async () => {
    const detail = member.getByRole('complementary', { name: /^EXT-\d+ 인증 번호 메일 보내기$/ });
    await detail.getByRole('button', { name: '편집', exact: true }).click();
    const panel = member.getByRole('complementary', { name: '외부 연계 고치기' });
    await panel
      .getByLabel('안 될 때의 처리')
      .fill('한 번 다시 보내고, 또 안 되면 다시 받기를 안내한다');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(
      member.getByRole('table').getByRole('row', { name: /인증 번호 메일 보내기/ }),
    ).toContainText('초안 · 버전 2');
    const tabs = detail.getByRole('tablist', { name: /^EXT-\d+의 탭$/ });
    await expect(tabs.getByRole('tab')).toHaveText(['전문 항목 1', '추적 링크', '이력']);
    await tabs.getByRole('tab', { name: '이력' }).click();
    await expect(detail.locator('[data-design-id="PG-DSN-33:st"]')).toBeVisible();
    await expect(detail.locator('[data-design-id="PG-DSN-33:t-ver"]')).toBeVisible();
    await shot(member, 'external-history');
    await detail.getByRole('tab', { name: /^버전/ }).click();
    const compare = detail.getByRole('region', { name: '두 버전 비교' });
    await expect(detail.locator('[data-design-id="PG-DSN-33:t-diff"]')).toBeVisible();
    await compare.getByLabel('앞 버전').selectOption('1');
    await expect(compare.getByRole('status')).toContainText('바뀐 칸 1');
    await expect(
      compare.getByRole('table', { name: '버전 1과 버전 2의 칸' }).getByRole('row', {
        name: /안 될 때의 처리/,
      }),
    ).toContainText('또 안 되면');
    await shot(member, 'external-compare');
  });

  await test.step('추적 링크 탭은 이 연계에 이어진 기록을 위아래로 읽고, 줄을 눌러 그 기록을 연다', async () => {
    const externals = await member.evaluate(async (id) => {
      const response = await fetch(`/api/v1/projects/${id}/records?kind=외부 연계`);
      return (await response.json()) as { items: { id: string }[] };
    }, projectId);
    const query = await send(member, 'POST', `/api/v1/projects/${projectId}/records`, {
      kind: '조회 정의',
      title: '인증 메일 받을 계정',
      field_values: { 'qry.purpose': '인증 메일을 받을 계정', 'qry.scope': '그 계정만' },
    });
    expect(query.status).toBe(201);
    const linked = await send(member, 'POST', '/api/v1/trace-links', {
      from_id: externals.items[0].id,
      to_id: query.body.id,
      to_ver: 1,
      kind: '관련',
    });
    expect(linked.status).toBe(201);
    const detail = member.getByRole('complementary', { name: /^EXT-\d+ 인증 번호 메일 보내기$/ });
    await detail
      .getByRole('tablist', { name: /^EXT-\d+의 탭$/ })
      .getByRole('tab', { name: '추적 링크' })
      .click();
    // 위쪽 = 따르는 조회 정의, 아래쪽 = 상대 시스템 요소(딸린 전문 항목은 빠짐)
    await expect(detail.locator('[data-design-id="PG-DSN-33:n-lk"]')).toHaveText(
      '위쪽 1 · 아래쪽 1',
    );
    const up = detail.getByRole('region', { name: '위쪽 표' });
    await expect(up.getByRole('row')).toHaveCount(2);
    await expect(detail.getByRole('region', { name: '아래쪽 표' })).toContainText('메일 서비스');
    await shot(member, 'external-links');
    await up.getByRole('link', { name: /인증 메일 받을 계정/ }).click();
    await expect(member).toHaveURL(/view=ops/);
  });

  await test.step('조회자에게는 만들기 · 편집 · 삭제 · 잇기 단추가 없다', async () => {
    await page.reload();
    const account = await issueMember(page, `${tag}-v`, '조회자', projectName);
    const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const viewer = await viewerContext.newPage();
    await addVirtualAuthenticator(viewerContext, viewer);
    await activateMember(viewer, account, { standInForCheck: false });
    await viewer.goto(securityPath);
    await viewer.getByRole('button', { name: '세션 가로채기' }).click();
    const panel = viewer.getByRole('complementary', { name: /^TH-\d+ 세션 가로채기$/ });
    await expect(panel.getByText('CT-0001', { exact: false })).toBeVisible();
    for (const name of ['위협 더하기', '편집', '삭제', '대응책 잇기'])
      await expect(viewer.getByRole('button', { name, exact: true })).toHaveCount(0);
    await viewer.goto(`/projects/${projectId}/design/interfaces?tab=external`);
    await viewer.getByRole('button', { name: '인증 번호 메일 보내기' }).click();
    await expect(viewer.getByRole('region', { name: '전문 항목' })).toContainText('제목');
    for (const name of ['외부 연계 더하기', '전문 항목 더하기', '편집', '삭제'])
      await expect(viewer.getByRole('button', { name, exact: true })).toHaveCount(0);
    await viewerContext.close();
  });

  // 일부러 낸 저장 충돌 하나 말고 기록 · 프로젝트 · 연결 요청의 실패가 없다
  const recordFailures = failures.filter((line) =>
    /\/api\/v1\/(projects|records|trace-links)/.test(line),
  );
  expect(recordFailures.filter((line) => !line.startsWith('409 PUT /api/v1/records/'))).toEqual([]);
  await memberContext.close();
});
