import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 요구 하나를 작업 셋(묶음 하나와 그 아래 둘)으로 나누고 → 담당과 기간을 정하고 →
// 뒤 작업이 앞 작업을 기다리게 잇고 → 진행을 고치고 → 다음 작업이 바뀌는 것을 보고 → WBS 표로 낸다.
// 시험이 대신 답하는 요청은 없다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

/** 목록 맨 위 카드로 작업 하나를 만든다 */
async function addWork(
  page: Page,
  work: {
    name: string;
    level?: string;
    parent?: RegExp;
    done: string;
    start?: string;
    due?: string;
  },
) {
  await page.getByRole('button', { name: '작업 더하기' }).click();
  const card = page.getByRole('region', { name: '새 작업' });
  await card.getByLabel('작업 이름').fill(work.name);
  if (work.level) await card.getByLabel('계층').selectOption(work.level);
  if (work.parent) {
    const parent = card.getByLabel(/^상위 작업/).first();
    const option = parent.locator('option').filter({ hasText: work.parent });
    await parent.selectOption((await option.getAttribute('value'))!);
  }
  await card.getByLabel('완료 기준').fill(work.done);
  if (work.start) await card.getByLabel(/^시작 예정/).fill(work.start);
  if (work.due) await card.getByLabel(/^마감/).fill(work.due);
  return card;
}

test('요구를 작업으로 나누고, 담당과 기간을 정하고, 선후를 잇고, 진행을 고치고, 다음 작업과 WBS 표를 본다', async ({
  page,
  context,
  browser,
}) => {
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
  await member.getByLabel('프로젝트 이름').fill(`일정 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;

  // 나눌 요구 하나 — 기능 영역부터 만든다
  await member.getByRole('button', { name: '기능 영역 추가' }).click();
  const areaPanel = member.getByRole('complementary', { name: '기능 영역 만들기' });
  await areaPanel.getByLabel('이름').fill('계정');
  await areaPanel.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('기능 영역을 저장했습니다')).toBeVisible();
  await member.getByRole('button', { name: '요구 만들기', exact: true }).click();
  const requirementPanel = member.getByRole('complementary', { name: '요구 만들기' });
  await requirementPanel.getByLabel('이름').fill('패스키로 로그인한다');
  await requirementPanel.getByRole('button', { name: '저장' }).click();
  await expect(
    member.getByRole('heading', { name: /^REQ-\d+ 패스키로 로그인한다$/ }),
  ).toBeVisible();
  const requirementNo = (await member.getByRole('heading', { level: 1 }).first().innerText()).split(
    ' ',
  )[0]!;

  const table = member.getByRole('table', { name: '작업 표' });

  await test.step('메뉴에서 WBS · 일정으로 가서 요구를 작업 셋으로 나눈다', async () => {
    await member.getByRole('link', { name: 'WBS · 일정' }).click();
    await expect(member).toHaveURL(/\/work$/);
    await expect(member.getByText(/작업이 아직 없습니다/)).toBeVisible();
    await shot(member, '작업-목록-빈');

    const top = await addWork(member, {
      name: '로그인',
      level: '요약',
      done: '패스키로 들어가고 나갈 수 있다',
    });
    await top.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('작업을 만들었습니다')).toBeVisible();
    await expect(table.getByRole('link', { name: '로그인', exact: true })).toBeVisible();

    const first = await addWork(member, {
      name: '패스키 등록 화면',
      parent: /로그인/,
      done: '기기에서 패스키를 등록한다',
      start: '2026-12-04',
      due: '2026-12-08',
    });
    await shot(member, '작업-새-작업-카드');
    await first.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('작업을 만들었습니다')).toBeVisible();

    // 마감이 시작 예정보다 앞이면 그 칸에서 막는다
    const second = await addWork(member, {
      name: '로그인 화면',
      parent: /로그인/,
      done: '등록한 패스키로 들어간다',
      start: '2026-12-09',
      due: '2026-12-08',
    });
    await second.getByRole('button', { name: '저장' }).click();
    await expect(second.getByText('마감이 시작 예정보다 앞입니다')).toBeVisible();
    await second.getByLabel(/^마감/).fill('2026-12-11');
    await second.getByLabel('형제 안 순서').fill('2');
    await second.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('작업을 만들었습니다')).toBeVisible();

    // 맨 위 작업만 보이고, 누른 줄의 하위 작업만 펼쳐진다 — 계층 번호는 셈한 값
    await expect(table.getByText('끝남 0 · 남음 2')).toBeVisible();
    await expect(table.getByRole('link', { name: '패스키 등록 화면', exact: true })).toBeVisible();
    const children = member.getByRole('table', { name: '하위 작업' });
    await expect(children.getByText('1.1', { exact: true })).toBeVisible();
    await expect(children.getByText('1.2', { exact: true })).toBeVisible();
    await shot(member, '작업-목록-펼침');
  });

  await test.step('작업에 담당과 맡은 요구를 정한다', async () => {
    await table.getByRole('link', { name: '로그인 화면', exact: true }).click();
    await expect(member.getByRole('heading', { name: '1.2 로그인 화면' })).toBeVisible();
    await expect(member.getByText('담당: 담당 없음')).toBeVisible();
    await member.getByRole('button', { name: '담당 지정' }).click();
    await member.getByLabel('담당', { exact: true }).selectOption({ label: issued.memberName });
    await expect(member.getByText(`담당: ${issued.memberName}`)).toBeVisible();

    await member.getByRole('tab', { name: '추적 링크' }).click();
    await expect(member.getByText(/미연결 — 이 작업이 맡은 요구가 없습니다/)).toBeVisible();
    await member.getByLabel(/^이을 요구 찾기/).fill('패스키');
    await member.getByRole('button', { name: '잇기', exact: true }).click();
    await expect(
      member.getByRole('link', { name: `${requirementNo} 패스키로 로그인한다` }),
    ).toBeVisible();
    await shot(member, '작업-상세-연결된-요구');
    await member.getByRole('tab', { name: '이력' }).click();
    await expect(member.getByRole('table', { name: '이력 줄기' })).toBeVisible();
    await shot(member, '작업-상세-이력');
  });

  await test.step('작업 상세의 본문 — 작업 묶음 칸 · 블록 칸 · 계산 칸', async () => {
    await member.getByRole('tab', { name: '본문' }).click();
    await expect(member.getByRole('heading', { name: '작업 묶음 칸' })).toBeVisible();
    await expect(member.getByRole('heading', { name: '블록 칸' })).toBeVisible();
    await expect(member.getByRole('heading', { name: '계산 칸' })).toBeVisible();
    await expect(member.getByText('작업 쓰기 — 할 수 있음')).toBeVisible();
    await shot(member, '작업-상세-본문');
  });

  await test.step('앞 작업을 잇는다 — 거꾸로 이으면 돌고 도는 관계라 받지 않는다', async () => {
    await member.getByRole('tab', { name: '선후 작업' }).click();
    await expect(member.getByText('앞 작업이 없습니다')).toBeVisible();
    await member.getByRole('button', { name: '선행 더하기' }).click();
    await member.getByLabel(/^앞 작업 찾기/).fill('패스키 등록');
    await member.getByRole('button', { name: '앞 작업으로 잇기' }).click();
    await expect(member.getByRole('link', { name: /패스키 등록 화면$/ })).toBeVisible();
    await expect(member.getByText('끝나지 않음')).toBeVisible();
    await shot(member, '작업-상세-선후-작업');
    // 앞 작업이 끝나지 않아 「준비 안 됨」이고, 기다리는 것이 머리에 보인다
    await expect(member.getByText('준비 안 됨', { exact: true })).toBeVisible();
    await expect(member.getByText(/^기다리는 것\(앞 작업\): /)).toBeVisible();

    // 앞 작업 쪽에서 이 작업을 다시 앞 작업으로 이으려 하면 거부된다
    await member.getByRole('link', { name: /패스키 등록 화면$/ }).click();
    await expect(member.getByRole('heading', { name: '1.1 패스키 등록 화면' })).toBeVisible();
    await member.getByRole('tab', { name: '선후 작업' }).click();
    await expect(member.getByRole('link', { name: /로그인 화면$/ })).toBeVisible();
    await member.getByRole('button', { name: '선행 더하기' }).click();
    await member.getByLabel(/^앞 작업 찾기/).fill('로그인 화면');
    await member.getByRole('button', { name: '앞 작업으로 잇기' }).click();
    await expect(member.getByRole('alert').first()).toBeVisible();
    await shot(member, '작업-상세-돌고-도는-의존-거부');
  });

  await test.step('다음 작업 — 앞 작업이 끝나기 전에는 앞 작업만 나온다', async () => {
    // 목록 화면이 한 번 열릴 때 부르는 조회를 센다 — 작업 수가 늘어도 늘지 않아야 한다
    const reads: string[] = [];
    const count = (request: { method(): string; url(): string }) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === 'GET' && path.startsWith('/api/')) reads.push(path);
    };
    member.on('request', count);
    await member.goto(`/projects/${projectId}/work`);
    const next = member.getByRole('complementary', { name: '다음 작업' });
    await expect(next.getByRole('link', { name: '패스키 등록 화면' })).toBeVisible();
    await expect(next.getByRole('link', { name: '로그인 화면', exact: true })).toHaveCount(0);
    await member.waitForLoadState('networkidle');
    member.off('request', count);
    const workReads = reads.filter((path) => /\/(work-items|next-work)$/.test(path));
    console.log(`작업 목록 화면의 조회 — 모두 ${reads.length} · 작업 조회 ${workReads.length}`);
    console.log(reads.join('\n'));
    expect(workReads).toHaveLength(2);
    await shot(member, '작업-목록-다음-작업');
  });

  await test.step('진행을 고친다 — 앞 작업을 완료로 바꾸면 뒤 작업이 풀린다', async () => {
    await member.getByRole('button', { name: '하위 작업 펼치기' }).click();
    await member.getByRole('link', { name: '패스키 등록 화면', exact: true }).first().click();
    await expect(member.getByRole('heading', { name: '1.1 패스키 등록 화면' })).toBeVisible();
    await member.getByLabel('상태 고르기').selectOption('진행 중');
    await expect(member.getByText('상태를 바꿨습니다')).toBeVisible();
    await member.getByLabel('상태 고르기').selectOption('완료');
    await expect(member.getByText('버전 3', { exact: true })).toBeVisible();
    // 실제 시작 · 끝은 상태를 고른 때에서 셈한다
    await expect(member.getByText(/아래 값은 저장하지 않고 셈합니다/)).toBeVisible();
    await expect(member.getByText('시작 전')).toHaveCount(0);
    await expect(member.getByText('끝나지 않음')).toHaveCount(0);
    await shot(member, '작업-상세-완료');
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '작업-상세-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });

    await member.goto(`/projects/${projectId}/work`);
    const next = member.getByRole('complementary', { name: '다음 작업' });
    await expect(next.getByRole('link', { name: '로그인 화면', exact: true })).toBeVisible();
    await expect(next.getByRole('link', { name: '패스키 등록 화면' })).toHaveCount(0);
    await expect(table.getByText('끝남 1 · 남음 1')).toBeVisible();
    // 줄을 누르면 옆에 선행 · 후행이 보인다
    await member.getByRole('button', { name: '하위 작업 펼치기' }).click();
    await member
      .getByRole('table', { name: '하위 작업' })
      .getByText('1.2', { exact: true })
      .click();
    const chosen = member.getByRole('complementary', { name: '고른 작업' });
    await expect(chosen.getByRole('link', { name: /패스키 등록 화면$/ })).toBeVisible();
    await shot(member, '작업-목록-고른-작업');
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '작업-목록-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });

    // 내 담당 — 내가 맡은 작업만 한 줄씩 보인다
    await member.getByLabel('내 담당').check();
    await expect(table.getByRole('link', { name: '로그인 화면', exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: '패스키 등록 화면', exact: true })).toHaveCount(0);
    await shot(member, '작업-목록-내-담당');
    await member.getByLabel('내 담당').uncheck();
  });

  await test.step('WBS 표로 본다 — 종이 모양, 계층 번호 순', async () => {
    await member.getByRole('link', { name: '문서로 보기' }).click();
    await expect(member.getByRole('heading', { name: 'WBS 표', level: 1 })).toBeVisible();
    const doc = member.getByRole('table', { name: /^WBS 표/ });
    await expect(doc.getByRole('row')).toHaveCount(4);
    // 칸마다 원천 버전 목록이 붙어 있어 칸 이름의 앞머리로 고른다
    await expect(doc.getByRole('cell', { name: /^1\.2 / })).toBeVisible();
    await expect(doc.getByRole('cell', { name: /^로그인 화면 / })).toBeVisible();
    await expect(doc.getByText(issued.memberName)).toBeVisible();
    await shot(member, '작업-문서-WBS-표');
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '작업-문서-WBS-표-휴대폰');
  });

  // 로그인 전의 401 · 공개 고지 조회 404는 이 흐름의 일이 아니다 — 프로젝트 안의 요청만 본다(돌고 도는 의존을 막은 422 POST는 이 흐름이 일부러 낸 것)
  expect(
    failures.filter(
      (line) =>
        /\/api\/v1\/(projects|records|trace-links|dependencies)/.test(line) &&
        !line.startsWith('422 POST'),
    ),
  ).toEqual([]);
  await memberContext.close();
});
