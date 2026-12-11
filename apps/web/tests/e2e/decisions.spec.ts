import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
  enterRequirements,
} from './helpers';

// 진짜 서버로 도는 줄 — 결정을 올리고(맥락 · 조항 · 대안 · 결과) → 소유자 계정이 패스키로 채택하고 →
// 그 결정을 요구에 잇고 → 새 결정이 옛 결정의 조항을 대체한다고 잇고 → 채택 전에는 「대체 예정」을 보고 →
// 새 결정을 채택하면 「일부 대체」가 되고, 다른 결정은 승인 권한자만 반려하고 → 의사결정 관리대장으로 낸다.
// 시험이 대신 답하는 요청은 없다. 승인은 소유자 계정(조직의 루트)이 한다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

test('결정을 올리고, 채택하고, 요구에 잇고, 다른 결정으로 대체하고, 문서로 본다', async ({
  page,
  context,
  browser,
}) => {
  // 두 계정 · 결정 둘 · 현황 · 문서까지 한 흐름이라 기본 한도(90초)를 넘는다 — 변경 흐름 시험과 같은 한도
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
  await member.getByLabel('프로젝트 이름').fill(`결정 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;

  // 결정이 가리킬 요구 하나 — 기능 영역부터 만든다
  await member.getByRole('button', { name: '기능 영역 추가' }).click();
  const areaPanel = member.getByRole('complementary', { name: '기능 영역 만들기' });
  await areaPanel.getByLabel('이름').fill('문서');
  await areaPanel.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('기능 영역을 저장했습니다')).toBeVisible();
  await member.getByRole('button', { name: '요구 만들기', exact: true }).click();
  const requirementPanel = member.getByRole('complementary', { name: '요구 만들기' });
  await requirementPanel.getByLabel('이름').fill('문서를 파일로 낸다');
  await requirementPanel.getByRole('button', { name: '저장' }).click();
  await expect(member.getByRole('heading', { name: /^REQ-\d+ 문서를 파일로 낸다$/ })).toBeVisible();
  const requirementNo = (await member.getByRole('heading', { level: 1 }).first().innerText()).split(
    ' ',
  )[0]!;

  const write = async (title: string, clauses: string[]) => {
    await member.getByRole('button', { name: '결정 기록 쓰기' }).click();
    await expect(member.getByRole('heading', { name: '결정 기록 쓰기' })).toBeVisible();
    await member.getByLabel('제목').fill(title);
    await member.getByLabel('담당').selectOption({ label: issued.memberName });
    await member
      .getByLabel('맥락')
      .fill('화면마다 내보내기 단추의 자리가 달라 받는 사람이 헷갈렸다');
    for (const clause of clauses) {
      await member.getByLabel('조항 본문').fill(clause);
      await member.getByRole('button', { name: '조항 더하기' }).click();
    }
    await member
      .getByLabel(/^검토한 대안/)
      .fill('목록마다 단추를 두는 안 — 형식이 화면마다 갈려 버렸다');
    await member.getByLabel(/^결과/).fill('내는 곳이 하나가 된다. 목록에서 바로 내지는 못한다');
  };

  await test.step('메뉴에서 의사결정으로 가서 결정을 올린다', async () => {
    await member.getByRole('link', { name: '의사결정' }).click();
    // 메뉴는 의사결정의 현황 탭으로 연다 — 띠와 탭은 탭을 바꿔도 남는다
    await expect(member).toHaveURL(/\/decisions\?tab=overview$/);
    await expect(member.getByRole('heading', { name: '의사결정', level: 1 })).toBeVisible();
    await expect(member.getByText('손댈 것이 없습니다')).toBeVisible();
    await member
      .getByRole('navigation', { name: '의사결정의 탭' })
      .getByRole('link', { name: '결정 기록(ADR)' })
      .click();
    await expect(member).toHaveURL(/\/decisions$/);
    await expect(member.getByRole('heading', { name: '결정 기록(ADR)' })).toBeVisible();
    await expect(member.getByText('조건에 맞는 결정 기록이 없습니다')).toBeVisible();
    await shot(member, '결정-목록-빈');
    await write('내보내기는 문서 보기에서만', [
      '목록과 상세에는 내보내기 단추를 두지 않는다',
      '문서 보기에서 고른 범위를 낸다',
    ]);
    await shot(member, '결정-편집-새로');
    await member.getByRole('button', { name: '저장', exact: true }).click();
    await expect(
      member.getByRole('heading', { name: /^DEC-0001 내보내기는 문서 보기에서만$/ }),
    ).toBeVisible();
    await expect(member.getByText('상태 제안', { exact: true })).toBeVisible();
    const clauses = member.getByRole('table', { name: '결정 내용 항목' });
    await expect(clauses.getByText('문서 보기에서 고른 범위를 낸다')).toBeVisible();
    await shot(member, '결정-상세-제안');
  });
  const firstUrl = new URL(member.url()).pathname;

  await test.step('소유자 계정이 패스키로 채택한다', async () => {
    await page.goto(firstUrl);
    await page.getByRole('button', { name: '채택', exact: true }).click();
    await expect(page.getByText('채택했습니다')).toBeVisible();
    await expect(page.getByText('상태 승인', { exact: true })).toBeVisible();
    await shot(page, '결정-상세-채택');
    await page.getByRole('tab', { name: '이력' }).click();
    await expect(page.getByRole('link', { name: '이력 · 감사에서 보기' })).toBeVisible();
    await shot(page, '결정-이력');
    // 채택된 결정은 편집하지 않고 변경 요청으로 올린다
    await member.reload();
    await expect(member.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
    await expect(member.getByRole('button', { name: '변경 요청으로 올리기' })).toBeVisible();
  });

  await test.step('채택된 결정을 요구에 잇는다', async () => {
    await member.getByRole('tab', { name: '추적 링크' }).click();
    const form = member.getByRole('form', { name: '잇기', exact: true });
    await form
      .getByLabel('이을 요구')
      .selectOption({ label: `${requirementNo} 문서를 파일로 낸다` });
    await form.getByRole('button', { name: '잇기', exact: true }).click();
    await expect(member.getByText('이었습니다')).toBeVisible();
    await expect(
      member
        .getByRole('table', { name: '추적 링크 표' })
        .getByText(`${requirementNo} 문서를 파일로 낸다`),
    ).toBeVisible();
    await shot(member, '결정-요구-잇기');
  });

  await test.step('새 결정이 옛 결정의 조항 하나를 대체한다고 잇는다', async () => {
    await member.goto(`/projects/${projectId}/decisions`);
    await write('확정본만 문서 보기에서 낸다', ['검토본은 화면에서만 본다']);
    await member.getByRole('button', { name: '저장', exact: true }).click();
    await expect(
      member.getByRole('heading', { name: /^DEC-0002 확정본만 문서 보기에서 낸다$/ }),
    ).toBeVisible();
    await member.getByRole('tab', { name: '추적 링크' }).click();
    await member.getByRole('button', { name: '대체 · 보완 잇기' }).click();
    const form = member.getByRole('form', { name: '대체 · 보완 잇기' });
    await form
      .getByLabel('이을 결정')
      .selectOption({ label: 'DEC-0001 내보내기는 문서 보기에서만' });
    await form.getByLabel('조항').selectOption({ index: 2 });
    await shot(member, '결정-대체-잇기');
    await form.getByRole('button', { name: '잇기', exact: true }).click();
    await expect(form).toHaveCount(0);
    await member.getByRole('tab', { name: '본문' }).click();
    const relations = member.getByRole('table', { name: '대체 관계' });
    await expect(relations.getByText('이 결정이 대체함')).toBeVisible();
    await expect(relations.getByText('그 결정의 조항 2')).toBeVisible();
    await shot(member, '결정-상세-대체-관계');
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '결정-상세-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });
    // 쓰기 권한만 있는 사람에게는 반려 단추가 없다
    await expect(member.getByRole('button', { name: '편집', exact: true })).toBeVisible();
    await expect(member.getByRole('button', { name: '반려', exact: true })).toHaveCount(0);
  });
  const secondUrl = new URL(member.url()).pathname;

  await test.step('목록에서 대체 표시와 대체한 · 대체된 결정을 본다', async () => {
    await member.goto(`/projects/${projectId}/decisions`);
    const table = member.getByRole('table', { name: '결정 기록 표' });
    // 대체하는 결정이 아직 채택 전이라 대체 예정이고, 옛 결정은 유효한 목록에 남아 있다
    await expect(table.getByText('대체 예정').first()).toBeVisible();
    await expect(table.getByRole('link', { name: 'DEC-0001', exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: 'DEC-0001 조항 2' })).toBeVisible();
    await expect(table.getByRole('link', { name: 'DEC-0002 조항 2' })).toBeVisible();
    await expect(table.getByText(issued.memberName).first()).toBeVisible();
    await expect(table.getByRole('link', { name: requirementNo, exact: true })).toBeVisible();
    await shot(member, '결정-목록');
    // 채택을 기다리는 결정만 — 조건 줄에서 상태로 거르고, 조건은 주소에 남아 새로 고쳐도 그대로다
    await member.getByRole('search', { name: '결정 찾기' }).getByLabel('상태').selectOption('제안');
    await expect(member).toHaveURL(/status=/);
    await expect(table.getByRole('link', { name: 'DEC-0002', exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: 'DEC-0001', exact: true })).toHaveCount(0);
    await member.reload();
    await expect(member.getByLabel('상태')).toHaveValue('제안');
    await expect(table.getByRole('link', { name: 'DEC-0002', exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: 'DEC-0001', exact: true })).toHaveCount(0);
    await shot(member, '결정-목록-거름');
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '결정-목록-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });
  });

  await test.step('현황 탭에서 상태마다의 수와 채택을 기다리는 결정을 본다', async () => {
    await member.goto(`/projects/${projectId}/decisions?tab=overview`);
    await expect(member.getByText('채택 대기 1건')).toBeVisible();
    await expect(member.getByRole('img', { name: /제안 1 · 승인 1/ })).toBeVisible();
    const waiting = member.getByRole('table', { name: '채택을 기다리는 결정 기록' });
    await expect(waiting.getByRole('link', { name: 'DEC-0002' })).toBeVisible();
    await shot(member, '결정-현황');
    await member.getByRole('link', { name: '가기 ›' }).click();
    await expect(member).toHaveURL(/status=/);
    await expect(member.getByRole('search', { name: '결정 찾기' }).getByLabel('상태')).toHaveValue(
      '제안',
    );
    await member.goto(`/projects/${projectId}/decisions`);
  });

  await test.step('새 결정을 채택하면 옛 결정이 일부 대체가 된다', async () => {
    await page.goto(secondUrl);
    await page.getByRole('button', { name: '채택', exact: true }).click();
    await expect(page.getByText('채택했습니다')).toBeVisible();
    await member.goto(`/projects/${projectId}/decisions`);
    const table = member.getByRole('table', { name: '결정 기록 표' });
    await expect(table.getByText('일부 대체')).toBeVisible();
    await expect(table.getByText('대체 예정')).toHaveCount(0);
    await shot(member, '결정-목록-일부-대체');
  });

  await test.step('승인 권한자가 다른 결정을 반려하면 유효 목록에서 빠진다', async () => {
    await write('목록에도 내보내기를 둔다', ['목록마다 내보내기 단추를 둔다']);
    await member.getByRole('button', { name: '저장', exact: true }).click();
    await expect(
      member.getByRole('heading', { name: /^DEC-0003 목록에도 내보내기를 둔다$/ }),
    ).toBeVisible();
    await page.goto(new URL(member.url()).pathname);
    await page.getByRole('button', { name: '반려', exact: true }).click();
    const ask = page.getByRole('group', { name: '반려 확인' });
    await shot(page, '결정-상세-반려-확인');
    await ask.getByRole('button', { name: '반려', exact: true }).click();
    await expect(page.getByText('반려했습니다')).toBeVisible();
    await expect(page.getByText('상태 반려', { exact: true })).toBeVisible();
    await shot(page, '결정-상세-반려');
    await member.goto(`/projects/${projectId}/decisions`);
    const table = member.getByRole('table', { name: '결정 기록 표' });
    await expect(table.getByRole('link', { name: 'DEC-0002', exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: 'DEC-0003', exact: true })).toHaveCount(0);
  });

  await test.step('의사결정 관리대장으로 낸다', async () => {
    await member.getByRole('link', { name: '문서로 보기' }).click();
    await expect(
      member.getByRole('heading', { name: '의사결정 관리대장', level: 1 }),
    ).toBeVisible();
    await expect(
      member.getByRole('heading', { name: 'DEC-0001 내보내기는 문서 보기에서만' }),
    ).toBeVisible();
    await expect(member.getByText('승인 · 일부 대체').first()).toBeVisible();
    await expect(
      member.getByText(/2\. 문서 보기에서 고른 범위를 낸다 — DEC-0002\(으\)로 대체됨/),
    ).toBeVisible();
    await shot(member, '결정-문서');
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '결정-문서-휴대폰');
  });

  // 로그인 전의 401 · 공개 고지 조회 404는 이 흐름의 일이 아니다 — 프로젝트 안의 요청만 본다
  expect(
    failures.filter((line) =>
      /\/api\/v1\/(projects|records|trace-links|approvals|change-requests)/.test(line),
    ),
  ).toEqual([]);
  await memberContext.close();
});
