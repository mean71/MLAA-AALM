import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
  enterRequirements,
} from './helpers';

// 진짜 서버로 도는 줄 — 요구 하나를 작업 셋(묶음 하나와 그 아래 둘)으로 나누고 → 담당과 기간을 정하고 →
// 뒤 작업이 앞 작업을 기다리게 잇고 → 진행을 고치고 → 다음 작업이 바뀌는 것을 보고 → WBS 표로 낸다.
// 시험이 대신 답하는 요청은 없다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

/** 목록 맨 위 카드로 작업 하나를 만든다 */
// 작업 이름 링크는 본문에서 찾는다 — 넓은 화면은 에이전트 패널의 「지금 시작할 수 있는 일」에도 같은 링크가 있다
async function addWork(
  page: Page,
  work: {
    name: string;
    level?: string;
    parent?: RegExp;
    phase?: string;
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
  if (work.phase) await card.getByLabel(/^단계/).selectOption(work.phase);
  await card.getByLabel('완료 기준').fill(work.done);
  if (work.start) await card.getByLabel(/^시작 예정/).fill(work.start);
  if (work.due) await card.getByLabel(/^마감/).fill(work.due);
  return card;
}

/** 이름 없는 단추 · 링크 · 입력 칸 · 표와 대체 글 없는 그림 — 짓는 화면마다 0이어야 한다(화면 읽기 프로그램이 읽을 이름) */
async function unnamed(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const named = (el: Element) => {
      const label = el.getAttribute('aria-label') ?? '';
      const by = el.getAttribute('aria-labelledby');
      const text = (el.textContent ?? '').trim();
      const id = el.getAttribute('id');
      const forLabel = id ? document.querySelector(`label[for="${id}"]`) : null;
      return Boolean(
        label.trim() || by || text || el.closest('label') || forLabel || el.getAttribute('title'),
      );
    };
    document
      .querySelectorAll('main button, main a[href], main input, main select, main textarea')
      .forEach((el) => {
        if (!named(el)) out.push(el.outerHTML.slice(0, 120));
      });
    document.querySelectorAll('main table').forEach((el) => {
      if (!el.getAttribute('aria-label') && !el.querySelector('caption'))
        out.push(el.outerHTML.slice(0, 120));
    });
    document.querySelectorAll('main img').forEach((el) => {
      if (!el.hasAttribute('alt')) out.push(el.outerHTML.slice(0, 120));
    });
    return out;
  });
}

/** Tab만 눌러 그 요소에 닿는다 — 닿지 못하면 실패(마우스 없이 갈 수 있어야 한다) */
async function tabTo(page: Page, target: Locator, most = 120) {
  for (let n = 0; n < most; n += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** 일을 하는 구성원 — 조직 주인이 발급하고, 구성원이 프로젝트를 만든다 */
async function memberWithProject(
  page: Page,
  context: BrowserContext,
  browser: Browser,
  tag: string,
) {
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);
  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  await activateMember(member, issued, { standInForCheck: false });
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`일정 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  return { member, memberContext, issued, projectId };
}

test('요구를 작업으로 나누고, 담당과 기간을 정하고, 선후를 잇고, 진행을 고치고, 다음 작업과 WBS 표를 본다', async ({
  page,
  context,
  browser,
}) => {
  // 보기 넷(간트 · 네트워크 · 표 · 책임 배정)과 휴대폰 폭까지 한 흐름으로 본다
  test.setTimeout(300_000);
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
  await enterRequirements(member);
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
  // 짓는 화면마다 이름 없는 조작 · 표의 수(화면 읽기 프로그램이 읽을 이름)
  const checked: Record<string, string[]> = {};

  await test.step('메뉴에서 WBS · 일정으로 가서 요구를 작업 셋으로 나눈다', async () => {
    await member.getByRole('link', { name: 'WBS · 일정' }).click();
    await expect(member).toHaveURL(/\/work$/);
    // 보기 값 없이 열면 간트 — 빈 프로젝트에서는 첫 작업을 만드는 길을 알린다
    await expect(member.getByRole('tab', { name: '간트' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(member.getByText(/작업이 아직 없습니다/)).toBeVisible();
    await member.getByRole('tab', { name: '표', exact: true }).click();
    await expect(member.getByText(/작업이 아직 없습니다/)).toBeVisible();
    await shot(member, '작업-목록-빈');
    checked['작업 목록'] = await unnamed(member);

    const top = await addWork(member, {
      name: '로그인',
      level: '요약',
      phase: '설계',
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
    checked['새 작업 카드'] = await unnamed(member);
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
    // 하위 작업은 같은 표의 줄로 들여 잇는다
    const children = table;
    await expect(children.getByText('1.1', { exact: true })).toBeVisible();
    await expect(children.getByText('1.2', { exact: true })).toBeVisible();
    // 단계는 맨 위 작업에서 고르고 아래 작업이 물려받는다 — 하위 작업의 새 작업 카드에서는 고르지 못한다
    await expect(table.getByRole('cell', { name: '설계', exact: true })).toHaveCount(3);
    await member.getByLabel(/^단계/).first().selectOption('개발');
    await expect(member.getByText('조건에 맞는 작업이 없습니다')).toBeVisible();
    await member.getByLabel(/^단계/).first().selectOption('설계');
    await expect(table.getByRole('link', { name: '로그인 화면', exact: true })).toBeVisible();
    await member.getByLabel(/^단계/).first().selectOption('');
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
    checked['작업 상세 — 추적 링크'] = await unnamed(member);
    await member.getByRole('tab', { name: '이력' }).click();
    await expect(member.getByRole('table', { name: '이력 줄기' })).toBeVisible();
    await shot(member, '작업-상세-이력');
    checked['작업 상세 — 이력'] = await unnamed(member);
  });

  await test.step('작업 상세의 본문 — 작업 묶음 칸 · 블록 칸 · 계산 칸', async () => {
    await member.getByRole('tab', { name: '본문' }).click();
    await expect(member.getByRole('heading', { name: '작업 묶음 칸' })).toBeVisible();
    await expect(member.getByRole('heading', { name: '블록 칸' })).toBeVisible();
    await expect(member.getByRole('heading', { name: '계산 칸' })).toBeVisible();
    await expect(member.getByText('작업 쓰기 — 할 수 있음')).toBeVisible();
    await shot(member, '작업-상세-본문');
    checked['작업 상세 — 머리 · 본문'] = await unnamed(member);
  });

  await test.step('앞 작업을 잇는다 — 거꾸로 이으면 돌고 도는 관계라 받지 않는다', async () => {
    await member.getByRole('tab', { name: '선후 작업' }).click();
    await expect(member.getByText('앞 작업이 없습니다')).toBeVisible();
    await member.getByRole('button', { name: '선행 더하기' }).click();
    await member.getByLabel(/^앞 작업 찾기/).fill('패스키 등록');
    await member.getByRole('button', { name: '앞 작업으로 잇기' }).click();
    await expect(
      member.locator('#main').getByRole('link', { name: /패스키 등록 화면$/ }),
    ).toBeVisible();
    await expect(member.getByText('끝나지 않음')).toBeVisible();
    await shot(member, '작업-상세-선후-작업');
    checked['작업 상세 — 선후 작업'] = await unnamed(member);
    // 같은 의존을 그래프로 — 앞 작업 · 이 작업 두 상자와 선 하나, 상자를 고르면 그 작업으로 간다
    await member.getByRole('tab', { name: '그래프' }).click();
    await expect(member).toHaveURL(/order=graph/);
    const around = member.getByRole('group', { name: '의존 그래프 — 상자 2 · 선 1' });
    await expect(around).toBeVisible();
    await expect(member.getByText('앞 작업 1 · 뒤 작업 0 · 선 1', { exact: false })).toBeVisible();
    await shot(member, '작업-상세-의존-그래프');
    checked['작업 상세 — 의존 그래프'] = await unnamed(member);
    await member.getByRole('tab', { name: '표', exact: true }).click();
    await expect(member).not.toHaveURL(/order=graph/);
    // 앞 작업이 끝나지 않아 「준비 안 됨」이고, 기다리는 것이 머리에 보인다
    await expect(member.getByText('준비 안 됨', { exact: true })).toBeVisible();
    await expect(member.getByText(/^기다리는 것\(앞 작업\): /)).toBeVisible();

    // 앞 작업 쪽에서 이 작업을 다시 앞 작업으로 이으려 하면 거부된다
    await member
      .locator('#main')
      .getByRole('link', { name: /패스키 등록 화면$/ })
      .click();
    await expect(member.getByRole('heading', { name: '1.1 패스키 등록 화면' })).toBeVisible();
    await member.getByRole('tab', { name: '선후 작업' }).click();
    await expect(member.locator('#main').getByRole('link', { name: /로그인 화면$/ })).toBeVisible();
    await member.getByRole('button', { name: '선행 더하기' }).click();
    await member.getByLabel(/^앞 작업 찾기/).fill('로그인 화면');
    await member.getByRole('button', { name: '앞 작업으로 잇기' }).click();
    await expect(member.getByRole('alert').first()).toBeVisible();
    await shot(member, '작업-상세-돌고-도는-의존-거부');
  });

  await test.step('다음 작업 — 앞 작업이 끝나기 전에는 앞 작업만 나온다', async () => {
    // 목록 화면이 한 번 열릴 때 부르는 조회를 센다 — 작업 수가 늘어도 늘지 않아야 한다
    // 에이전트 패널의 묶음 조회는 이 화면의 것이 아니다 — 패널을 닫아 둔 채로 잰다
    await member.evaluate(() => localStorage.setItem('mlaa.agent.open', '0'));
    const reads: string[] = [];
    const count = (request: { method(): string; url(): string }) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === 'GET' && path.startsWith('/api/')) reads.push(path);
    };
    member.on('request', count);
    await member.goto(`/projects/${projectId}/work?view=table`);
    const next = member.getByRole('complementary', { name: '다음 작업' });
    await expect(next.getByRole('link', { name: '패스키 등록 화면' })).toBeVisible();
    await expect(next.getByRole('link', { name: '로그인 화면', exact: true })).toHaveCount(0);
    await member.waitForLoadState('networkidle');
    member.off('request', count);
    const workReads = reads.filter((path) => /\/(work-items|next-work)$/.test(path));
    console.log(`작업 목록 화면의 조회 — 모두 ${reads.length} · 작업 조회 ${workReads.length}`);
    console.log(reads.join('\n'));
    // 작업 목록 한 쪽 · 전체 작업 수 · 다음 작업 — 셋, 작업 수와 쪽 크기에 따라 늘지 않는다
    expect(workReads).toHaveLength(3);
    await shot(member, '작업-목록-다음-작업');
  });

  await test.step('진행을 고친다 — 앞 작업을 완료로 바꾸면 뒤 작업이 풀린다', async () => {
    await member.getByRole('button', { name: '하위 작업 펼치기' }).click();
    await member
      .locator('#main')
      .getByRole('link', { name: '패스키 등록 화면', exact: true })
      .first()
      .click();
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

    await member.goto(`/projects/${projectId}/work?view=table`);
    const next = member.getByRole('complementary', { name: '다음 작업' });
    await expect(next.getByRole('link', { name: '로그인 화면', exact: true })).toBeVisible();
    await expect(next.getByRole('link', { name: '패스키 등록 화면' })).toHaveCount(0);
    await expect(table.getByText('끝남 1 · 남음 1')).toBeVisible();
    // 줄을 누르면 옆에 선행 · 후행이 보인다
    await member.getByRole('button', { name: '하위 작업 펼치기' }).click();
    await table.getByText('1.2', { exact: true }).click();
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

  await test.step('보기를 간트 · 네트워크로 바꾼다 — 같은 작업을 그림으로 읽고, 주소에 남는다', async () => {
    await member.getByRole('tab', { name: '간트' }).click();
    await expect(member).toHaveURL(/view=gantt/);
    // 기간이 있는 작업은 막대로 — 줄의 이름이 번호 · 기간 · 상태를 읽어 준다
    const row = member.getByRole('button', {
      name: /^1\.2 로그인 화면 · 시작 예정 26\. 12\. 9\. · 마감 26\. 12\. 11\./,
    });
    await expect(row.first()).toBeVisible();
    await shot(member, '작업-간트');
    checked['간트'] = await unnamed(member);
    // 묶음 머리를 접으면 하위 작업 줄이 빠진다
    await member.getByRole('button', { name: /묶음 접기$/ }).click();
    await expect(row).toHaveCount(0);
    await member.getByRole('button', { name: /묶음 펼치기$/ }).click();
    await expect(row.first()).toBeVisible();
    // 새로 고쳐도 그 보기 그대로
    await member.reload();
    await expect(member.getByRole('tab', { name: '간트' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(row.first()).toBeVisible();
    // 단계 머리줄 — 작업이 있는 단계는 펼쳐지고 없는 단계는 접힌 채 「없음」
    // 단계 머리는 끝난 작업 수 / 전체 [0046 6-12] — 앞에서 「패스키 등록 화면」을 완료로 바꿨다
    await expect(
      member.getByRole('button', { name: '단계 설계 — 작업 3건 가운데 끝남 1건 접기' }),
    ).toBeVisible();
    await expect(
      member.getByRole('button', { name: '단계 개발 — 작업 0건 펼치기' }),
    ).toBeDisabled();
    // 개요 수준 [0046 6-6] — 「단계」는 단계 머리줄만, 「전체」로 돌리면 작업 줄이 다시 보인다
    // 자리는 도구줄 [거르기]를 펼친 곳 [0046 6-11]
    const more = member.locator('[data-design-id="PG-SCH-01:f-more"] > summary');
    await more.click();
    const outline = member.getByRole('group', { name: '개요 수준' });
    // 고르기는 묶음 단추 꼴 — 사람처럼 글자를 눌러 고른다
    await outline.getByText('단계', { exact: true }).click();
    await expect(outline.getByRole('radio', { name: '단계' })).toBeChecked();
    await expect(row).toHaveCount(0);
    await expect(
      member.getByRole('button', { name: '단계 설계 — 작업 3건 가운데 끝남 1건 펼치기' }),
    ).toBeVisible();
    await expect(more).toHaveText('거르기 1');
    await outline.getByText('전체', { exact: true }).click();
    await expect(outline.getByRole('radio', { name: '전체' })).toBeChecked();
    await more.click();
    await expect(row.first()).toBeVisible();
    // 다음 할 일 띠 [0012 14-22] — 차례 일곱 가운데 끝난 수
    await expect(
      member.getByRole('region', { name: '다음 할 일' }).getByText(/\d \/ 7 차례 완료/),
    ).toBeVisible();
    // 임계 경로 — 끝 날짜를 정하는 가장 긴 줄기
    // 임계 경로는 켜고 끄는 단추(눌림 상태로 읽는다)
    await member.getByRole('button', { name: '임계 경로', pressed: false }).click();
    await expect(member.getByText(/가장 긴 줄기 — 작업 2건/)).toBeVisible();
    await shot(member, '작업-간트-임계-경로');
    await member.getByRole('button', { name: '임계 경로', pressed: true }).click();
    // 줄을 고르면 옆 상자에서 기간을 고친다 — 작업 상세에서 고치는 것과 같은 쓰기
    await row.first().click();
    const side = member.getByRole('complementary', { name: '고른 작업' });
    await side.getByLabel(/^마감/).fill('2026-12-12');
    await shot(member, '작업-간트-옆-상자-편집');
    checked['간트 — 옆 상자 편집'] = await unnamed(member);
    await side.getByRole('button', { name: '기간 저장' }).click();
    await expect(side.getByText(/^기간을 저장했습니다/)).toBeVisible();
    await expect(
      member
        .getByRole('button', {
          name: /^1\.2 로그인 화면 · 시작 예정 26\. 12\. 9\. · 마감 26\. 12\. 12\./,
        })
        .first(),
    ).toBeVisible();
    await side.getByLabel(/^마감/).fill('2026-12-11');
    await side.getByRole('button', { name: '기간 저장' }).click();
    await expect(row.first()).toBeVisible();
    await expect(side.getByRole('button', { name: '선행 잇기' })).toBeVisible();
    await side.getByRole('button', { name: '닫기' }).click();
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '작업-간트-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });

    await member.getByRole('tab', { name: '네트워크' }).click();
    await expect(member).toHaveURL(/view=net/);
    const net = member.getByRole('group', { name: '작업 네트워크 — 상자 3 · 선 1' });
    await expect(net).toBeVisible();
    // 상자를 누르면 옆에 고른 작업 — 선행이 보인다
    await net.getByRole('button', { name: /^1\.2 로그인 화면 —/ }).click();
    const chosen = member.getByRole('complementary', { name: '고른 작업' });
    await expect(chosen.getByRole('link', { name: /패스키 등록 화면$/ })).toBeVisible();
    // 옆 상자의 머리 — 번호 · 이름 · 단계 · 상태 · 담당, 그리고 같은 선행을 기다리는 작업
    await expect(chosen.getByRole('heading', { name: '1.2 로그인 화면' })).toBeVisible();
    await expect(chosen.getByText('단계 설계')).toBeVisible();
    await expect(chosen.getByText(/^담당 /)).toBeVisible();
    await expect(chosen.getByText('같은 선행을 기다리는 다른 작업이 없습니다')).toBeVisible();
    await shot(member, '작업-네트워크');
    checked['네트워크'] = await unnamed(member);
    await member.setViewportSize({ width: 390, height: 844 });
    await shot(member, '작업-네트워크-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });
    // 같은 내용을 표로 읽는 길
    await member.getByRole('button', { name: '보기 「표」' }).click();
    await expect(member).toHaveURL(/view=table/);
    await expect(table).toBeVisible();
    // 보기를 바꿔도 고른 작업은 남는다
    await expect(chosen).toBeVisible();
    // 보기 값 없이 열면 넓은 폭은 간트, 휴대폰 폭은 표
    await member.goto(`/projects/${projectId}/work`);
    await expect(member.getByRole('tab', { name: '간트' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await member.setViewportSize({ width: 390, height: 844 });
    await expect(member.getByRole('tab', { name: '표', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await member.setViewportSize({ width: 1440, height: 900 });
  });

  await test.step('책임 배정 — 작업 × 구성원 행렬에서 담당을 정하고 해제한다', async () => {
    await member.getByRole('tab', { name: '책임 배정' }).click();
    await expect(member).toHaveURL(/view=raci/);
    const matrix = member.getByRole('table', { name: '작업 책임 행렬' });
    // 담당인 칸에 R — 앞 걸음에서 정한 담당이 그대로 보인다
    await expect(
      matrix.getByRole('button', { name: /^1\.2 로그인 화면 — .*: 담당$/ }),
    ).toBeVisible();
    await shot(member, '작업-책임-배정');
    checked['책임 배정'] = await unnamed(member);
    // 담당 없는 작업의 칸을 누르면 담당이 된다
    await matrix
      .getByRole('button', { name: `1.1 패스키 등록 화면 — ${issued.memberName}: 담당 아님` })
      .click();
    await expect(member.getByText('담당을 정했습니다')).toBeVisible();
    const held = matrix.getByRole('button', { name: /^1\.1 패스키 등록 화면 — .*: 담당$/ });
    await expect(held).toBeVisible();
    // 담당인 칸을 누르면 한 번 묻고 해제한다
    await held.click();
    const ask = member.getByRole('alertdialog', { name: '담당 해제 확인' });
    await ask.getByRole('button', { name: '해제' }).click();
    await expect(member.getByText('담당을 해제했습니다')).toBeVisible();
    await expect(held).toHaveCount(0);
    await member.setViewportSize({ width: 390, height: 844 });
    await expect(matrix.getByLabel(/^담당 지정 — 1\.2 로그인 화면$/)).toBeVisible();
    await shot(member, '작업-책임-배정-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });
    await member.getByRole('tab', { name: '표', exact: true }).click();
    await expect(table).toBeVisible();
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

  console.log(
    `이름 없는 조작 — ${Object.entries(checked)
      .map(([screen, found]) => `${screen} ${found.length}`)
      .join(' · ')}`,
  );
  expect(checked).toEqual({
    '작업 목록': [],
    '새 작업 카드': [],
    '작업 상세 — 추적 링크': [],
    '작업 상세 — 이력': [],
    '작업 상세 — 머리 · 본문': [],
    '작업 상세 — 선후 작업': [],
    '작업 상세 — 의존 그래프': [],
    간트: [],
    '간트 — 옆 상자 편집': [],
    네트워크: [],
    '책임 배정': [],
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

test('키보드만으로 작업을 더하고, 상세로 가서 상태를 고르고, 면을 옮겨 다닌다', async ({
  page,
  context,
  browser,
}) => {
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberWithProject(page, context, browser, tag);
  await member.goto(`/projects/${projectId}/work?view=table`);
  await expect(member.getByText(/작업이 아직 없습니다/)).toBeVisible();

  // [작업 더하기]까지 Tab, Enter면 카드가 펼쳐지고 초점은 첫 칸(작업 이름)
  const add = member.getByRole('button', { name: '작업 더하기' });
  await tabTo(member, add);
  await member.keyboard.press('Enter');
  const card = member.getByRole('region', { name: '새 작업' });
  await expect(card.getByLabel('작업 이름')).toBeFocused();

  // 빈 채로 저장하면 첫 오류 칸으로 초점이 간다
  await tabTo(member, card.getByRole('button', { name: '저장' }));
  await member.keyboard.press('Enter');
  await expect(card.getByText('작업 이름을 적어 주세요')).toBeVisible();
  await expect(card.getByLabel('작업 이름')).toBeFocused();

  await member.keyboard.type('키보드로 만든 작업');
  await tabTo(member, card.getByLabel('완료 기준'));
  await member.keyboard.type('Tab과 Enter만으로 끝난다');
  await tabTo(member, card.getByRole('button', { name: '저장' }));
  await member.keyboard.press('Enter');
  // 결과는 상태 알림이 읽고, 초점은 [작업 더하기]로 돌아온다
  await expect(member.getByRole('status').filter({ hasText: '작업을 만들었습니다' })).toBeVisible();
  await expect(add).toBeFocused();

  // 표의 작업 이름 링크로 상세에 간다
  const link = member
    .getByRole('table', { name: '작업 표' })
    .getByRole('link', { name: '키보드로 만든 작업', exact: true });
  await tabTo(member, link);
  await member.keyboard.press('Enter');
  await expect(member.getByRole('heading', { name: /키보드로 만든 작업$/ })).toBeVisible();

  // 상태 고르기 — 닫힌 고르기에서 아래 화살표 한 번이 곧 고름(진행 중)이다
  const pick = member.getByLabel('상태 고르기');
  await tabTo(member, pick);
  await member.keyboard.press('ArrowDown');
  await expect(member.getByRole('status').filter({ hasText: '상태를 바꿨습니다' })).toBeVisible();
  await expect(member.getByText('진행 중', { exact: true }).first()).toBeVisible();

  // [편집] → 카드의 첫 칸 → Esc 대신 [취소] → 초점은 [편집]으로
  const edit = member.getByRole('button', { name: '편집' });
  await tabTo(member, edit);
  await member.keyboard.press('Enter');
  const editor = member.getByRole('region', { name: '작업 고치기' });
  await expect(editor.getByLabel('작업 이름')).toBeFocused();
  await tabTo(member, editor.getByRole('button', { name: '취소' }));
  await member.keyboard.press('Enter');
  await expect(edit).toBeFocused();

  // 면(탭)은 화살표로 옮긴다 — 본문 → 추적 링크 → 선후 작업 → 이력
  const body = member.getByRole('tab', { name: '본문' });
  await tabTo(member, body);
  await member.keyboard.press('ArrowRight');
  await expect(member.getByRole('tab', { name: '추적 링크' })).toBeFocused();
  await expect(member.getByText(/미연결 — 이 작업이 맡은 요구가 없습니다/)).toBeVisible();
  await member.keyboard.press('ArrowRight');
  await expect(member.getByRole('tab', { name: '선후 작업' })).toBeFocused();
  await expect(member.getByText('앞 작업이 없습니다')).toBeVisible();
  await member.keyboard.press('ArrowRight');
  await expect(member.getByRole('tab', { name: '이력' })).toBeFocused();
  await expect(member.getByRole('table', { name: '이력 줄기' })).toBeVisible();
  await shot(member, '작업-키보드-이력');
  await memberContext.close();
});

test('작업을 지우고 휴지통에서 복원하고, 승인된 작업은 변경 요청으로 고친다', async ({
  page,
  context,
  browser,
}) => {
  // 지우기 · 복원 · 승인 · 변경 요청까지 한 흐름 — 걸음이 많다
  test.setTimeout(180_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberWithProject(page, context, browser, tag);
  const failures = collectFailures(member);
  const table = member.getByRole('table', { name: '작업 표' });
  const checked: Record<string, string[]> = {};
  await member.goto(`/projects/${projectId}/work?view=table`);
  await expect(member.getByText(/작업이 아직 없습니다/)).toBeVisible();

  const first = await addWork(member, {
    name: '지울 작업',
    done: '휴지통에 갔다가 돌아온다',
    due: '2026-12-10',
  });
  await first.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('작업을 만들었습니다')).toBeVisible();
  const second = await addWork(member, { name: '남는 작업', done: '앞 작업을 기다린다' });
  await second.getByLabel('형제 안 순서').fill('2');
  await second.getByRole('button', { name: '저장' }).click();
  await expect(table.getByRole('link', { name: '남는 작업', exact: true })).toBeVisible();
  // 지울 작업 아래에 하위 작업 하나 — 되살리면 상위 연결이 돌아오는지 본다
  const under = await addWork(member, {
    name: '딸린 작업',
    parent: /지울 작업/,
    done: '상위 작업 아래에 남는다',
  });
  await under.getByLabel('형제 안 순서').fill('9');
  await under.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('작업을 만들었습니다')).toBeVisible();

  let firstPath = '';
  await test.step('뒤 작업이 기다리는 작업을 지운다 — 확인 자리에서 무엇이 달라지는지 본다', async () => {
    await table.getByRole('link', { name: '남는 작업', exact: true }).click();
    await expect(member.getByRole('heading', { name: '2 남는 작업' })).toBeVisible();
    await member.getByRole('tab', { name: '선후 작업' }).click();
    await member.getByRole('button', { name: '선행 더하기' }).click();
    await member.getByLabel(/^앞 작업 찾기/).fill('지울 작업');
    await member.getByRole('button', { name: '앞 작업으로 잇기' }).click();
    await expect(member.getByText('준비 안 됨', { exact: true })).toBeVisible();

    await member
      .locator('#main')
      .getByRole('link', { name: /지울 작업$/ })
      .click();
    await expect(member.getByRole('heading', { name: '1 지울 작업' })).toBeVisible();
    firstPath = new URL(member.url()).pathname;
    await expect(member.getByText('삭제 — 할 수 있음(휴지통으로 · 복원할 수 있음)')).toBeVisible();
    await shot(member, '작업-상세-초안-머리');
    await member.getByRole('button', { name: '삭제', exact: true }).click();
    await expect(
      member.getByText(/이 작업을 기다리는 뒤 작업 1건은 기다림이 풀립니다/),
    ).toBeVisible();
    await expect(member.getByText(/하위 작업 1건은 함께 옮겨지지 않습니다/)).toBeVisible();
    await expect(member.getByText(/휴지통으로 옮깁니다/)).toBeVisible();
    await shot(member, '작업-삭제-확인');
    checked['작업 상세 — 삭제 확인'] = await unnamed(member);
    await member.getByRole('button', { name: '휴지통으로 옮기기' }).click();
    await expect(member).toHaveURL(/\/work$/);
    await expect(member.getByText('휴지통으로 옮겼습니다')).toBeVisible();
    await member.getByRole('tab', { name: '표', exact: true }).click();
    await expect(table.getByRole('link', { name: '남는 작업', exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: '지울 작업', exact: true })).toHaveCount(0);
    // 번호는 남은 작업으로 다시 세고, 기다리던 뒤 작업은 풀려 다음 작업에 나온다
    const next = member.getByRole('complementary', { name: '다음 작업' });
    await expect(next.getByRole('link', { name: '남는 작업', exact: true })).toBeVisible();
    await table.getByRole('link', { name: '남는 작업', exact: true }).click();
    await expect(member.getByRole('heading', { name: '1 남는 작업' })).toBeVisible();
  });

  await test.step('휴지통 보기에서 찾아 상세를 열고 복원한다 — 번호와 기다림이 제자리로', async () => {
    await member.goto(`/projects/${projectId}/work?view=table`);
    await expect(table.getByRole('link', { name: '남는 작업', exact: true })).toBeVisible();
    // 켠 것은 주소에 남는다 — 주소가 바뀐 뒤에 체크가 켜진다
    await member.getByRole('checkbox', { name: /^휴지통/ }).click();
    await expect(member).toHaveURL(/trash=1/);
    await expect(member.getByRole('checkbox', { name: /^휴지통/ })).toBeChecked();
    const trash = member.getByRole('table', { name: '휴지통의 작업' });
    await expect(trash).toContainText('지울 작업');
    await shot(member, '작업-목록-휴지통-보기');
    checked['작업 목록 — 휴지통 보기'] = await unnamed(member);
    await trash.getByRole('link', { name: /^상세 보기 — / }).click();
    await expect(member.getByRole('heading', { name: /지울 작업$/ })).toBeVisible();
    await expect(member.getByText(/^휴지통에 있는 작업입니다/)).toBeVisible();
    await expect(member.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
    await expect(member.getByRole('button', { name: '삭제', exact: true })).toHaveCount(0);
    await shot(member, '작업-상세-휴지통-머리');
    checked['작업 상세 — 휴지통'] = await unnamed(member);
    await member.getByRole('button', { name: '복원', exact: true }).click();
    await expect(member.getByText('복원했습니다')).toBeVisible();
    await expect(member.getByRole('heading', { name: '1 지울 작업' })).toBeVisible();
    await expect(member.getByRole('button', { name: '편집', exact: true })).toBeVisible();

    await member.goto(`/projects/${projectId}/work?view=table`);
    const next = member.getByRole('complementary', { name: '다음 작업' });
    await expect(next.getByRole('link', { name: '지울 작업', exact: true })).toBeVisible();
    await expect(next.getByRole('link', { name: '남는 작업', exact: true })).toHaveCount(0);
    await table.getByRole('link', { name: '남는 작업', exact: true }).click();
    await expect(member.getByRole('heading', { name: '2 남는 작업' })).toBeVisible();
    // 되살리면 앞뒤 연결과 상위 연결이 돌아온다 — 앞 작업 표에 다시 보이고, 하위 작업이 제 상위 아래로
    await member.getByRole('tab', { name: '선후 작업' }).click();
    await expect(
      member.getByRole('table', { name: '앞 작업 표' }).getByRole('link', { name: /지울 작업$/ }),
    ).toBeVisible();
    await member.goto(`/projects/${projectId}/work?view=table`);
    await member.getByRole('button', { name: '하위 작업 펼치기' }).click();
    await expect(table.getByText('1.1', { exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: '딸린 작업', exact: true })).toBeVisible();
    await shot(member, '작업-목록-복원-뒤-상위-연결');
    await member.goto(`/projects/${projectId}/work?trash=1`);
    await expect(member.getByText(/휴지통이 비었습니다/)).toBeVisible();
  });

  let changePath = '';
  await test.step('소유자가 승인하면 편집 · 삭제 대신 변경 요청으로 올린다', async () => {
    await page.goto(firstPath);
    await expect(page.getByRole('heading', { name: '1 지울 작업' })).toBeVisible();
    await page.getByRole('button', { name: '승인', exact: true }).click();
    await expect(page.getByText(/^승인했습니다 — 버전 \d+이 승인본입니다$/)).toBeVisible();

    await member.goto(firstPath);
    await expect(member.getByRole('heading', { name: '1 지울 작업' })).toBeVisible();
    await expect(member.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
    await expect(member.getByRole('button', { name: '삭제', exact: true })).toHaveCount(0);
    await expect(member.getByText('삭제 — 승인된 적이 있는 작업은 지우지 못함')).toBeVisible();
    await expect(member.getByLabel('상태 고르기')).toHaveCount(0);
    await shot(member, '작업-상세-승인본-머리');
    checked['작업 상세 — 승인본'] = await unnamed(member);

    await member.getByRole('button', { name: '변경 요청으로 올리기' }).first().click();
    const editor = member.getByRole('region', { name: '변경 요청으로 올리기' });
    await editor.getByLabel(/^마감/).fill('2026-12-20');
    await editor.getByLabel('고른 상태').selectOption('진행 중');
    await editor.getByRole('button', { name: '변경 요청 올리기' }).click();
    await expect(editor.getByText('바꾸는 이유를 적어 주세요')).toBeVisible();
    await editor.getByLabel('바꾸는 이유').fill('앞 일이 밀려 마감을 늦추고 시작한 것을 알린다');
    await shot(member, '작업-변경-요청-카드');
    checked['작업 상세 — 변경 요청 카드'] = await unnamed(member);
    await editor.getByRole('button', { name: '변경 요청 올리기' }).click();
    await expect(member).toHaveURL(/\/changes\/[^/]+$/);
    changePath = new URL(member.url()).pathname;
    await expect(member.getByRole('table', { name: '바뀌는 것 비교' })).toBeVisible();
    await shot(member, '작업-변경-요청-상세');

    // 승인되기 전에는 작업이 그대로이고, 열린 변경 요청으로 가는 길이 머리에 보인다
    await member.goto(firstPath);
    await expect(member.getByText(/^열린 변경 요청 1건이 승인을 기다립니다/)).toBeVisible();
    await expect(member.getByRole('link', { name: '변경 요청 1 보기' })).toHaveAttribute(
      'href',
      changePath,
    );
    await shot(member, '작업-상세-열린-변경-요청');
  });

  await test.step('소유자가 변경 요청을 승인하면 새 버전이 승인본이 된다', async () => {
    await page.goto(changePath);
    await expect(page.getByRole('table', { name: '바뀌는 것 비교' })).toBeVisible();
    const applied = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.endsWith('/apply'),
    );
    await page.getByRole('button', { name: '승인', exact: true }).click();
    await page
      .getByRole('group', { name: '승인할 것' })
      .getByRole('button', { name: '패스키로 승인' })
      .click();
    const response = await applied;
    console.log(`작업 변경 반영: ${response.status()} ${await response.text()}`);
    expect(response.status()).toBe(200);

    await member.goto(firstPath);
    await expect(member.getByRole('heading', { name: '1 지울 작업' })).toBeVisible();
    await expect(member.getByText(/26\. 12\. 20\./).first()).toBeVisible();
    await expect(member.getByText('진행 중', { exact: true }).first()).toBeVisible();
    await expect(member.getByText(/^열린 변경 요청/)).toHaveCount(0);
    await expect(
      member.getByRole('button', { name: '변경 요청으로 올리기' }).first(),
    ).toBeVisible();
    await member.getByRole('tab', { name: '이력' }).click();
    await expect(member.getByRole('table', { name: '이력 줄기' })).toBeVisible();
    await shot(member, '작업-상세-변경-반영-뒤-이력');
  });

  console.log(
    `이름 없는 조작 — ${Object.entries(checked)
      .map(([screen, found]) => `${screen} ${found.length}`)
      .join(' · ')}`,
  );
  expect(checked).toEqual({
    '작업 상세 — 삭제 확인': [],
    '작업 목록 — 휴지통 보기': [],
    '작업 상세 — 휴지통': [],
    '작업 상세 — 승인본': [],
    '작업 상세 — 변경 요청 카드': [],
  });
  expect(
    failures.filter((line) => /\/api\/v1\/(projects|records|trace-links|dependencies)/.test(line)),
  ).toEqual([]);
  await memberContext.close();
});
