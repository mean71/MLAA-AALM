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

// 진짜 서버로 도는 셋째 줄 — 발급 → 역할 주기 → (받은 사람) 활성화 · 로그인 → 프로젝트 만들기 →
// 요구 만들기 → 수용 기준 줄 → 고치기 · 버전 이력 → 결재 요청 → 결재할 일에서 승인 → 하위 요구 만들기 →
// 목록의 계산 열 · 찾은 곳. 시험이 대신 답하는 요청은 없다.
// 프로젝트를 만들려면 프로젝트 만들기가 든 역할(조직 관리자)이 있어야 한다.
// 승인은 소유자 계정(조직의 루트)이 한다 — 승인자 역할은 발급에 붙이지 않는다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

test('업무 계정으로 프로젝트와 요구를 만들고, 고치고, 승인한다', async ({
  page,
  context,
  browser,
}) => {
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  // 프로젝트를 만들 수 있는 역할을 붙여 발급한다
  const issued = await issueMember(page, tag, ROLE);
  await shot(page, '진짜-14-발급-뒤');

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  const failures = collectFailures(member);
  await activateMember(member, issued, { standInForCheck: false });

  // 프로젝트 만들기 — 업무 계정에는 단추가 있다
  await expect(member.getByRole('heading', { name: '프로젝트' })).toBeVisible();
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  const projectName = `시험 프로젝트 ${tag.slice(-6)}`;
  await member.getByLabel('프로젝트 이름').fill(projectName);
  await shot(member, '진짜-16-프로젝트-만들기');
  await member.getByRole('button', { name: '만들기', exact: true }).click();

  // 만들면 그 프로젝트의 요구 목록(비어 있음)
  await enterRequirements(member);
  await expect(member.getByText('아직 요구가 없습니다')).toBeVisible();
  await shot(member, '진짜-21-요구-목록-빈');

  // 기능 영역 만들기 — 빈 프로젝트에서도 요구 작성까지 이어진다
  await member.getByRole('button', { name: '기능 영역 추가' }).click();
  const areaPanel = member.getByRole('complementary', { name: '기능 영역 만들기' });
  await areaPanel.getByLabel('이름').fill('회원 관리');
  await shot(member, '기능-영역-만들기');
  await areaPanel.getByRole('button', { name: '저장' }).click();
  await expect(member.getByText('기능 영역을 저장했습니다')).toBeVisible();

  await member.getByRole('button', { name: '기능 영역 편집 — 회원 관리' }).click();
  const areaEdit = member.getByRole('complementary', { name: '기능 영역 편집' });
  await areaEdit.getByLabel(/^약칭/).fill('MB');
  await areaEdit.getByLabel(/^순서/).fill('1');
  // 기능 영역 편집 — 담당 칸(요구 상세와 같은 부품)과 [결재 요청]이 있다
  await expect(areaEdit.getByText('담당 없음')).toBeVisible();
  // 담당을 정하는 권한은 역할에 따라 다르다 — 단추나 까닭 가운데 하나가 보인다
  await expect(
    areaEdit
      .getByRole('button', { name: '담당 정하기' })
      .or(areaEdit.getByText('담당을 정할 권한이 없어 보기만 합니다')),
  ).toBeVisible();
  await expect(areaEdit.getByRole('button', { name: '결재 요청' })).toBeVisible();
  await shot(member, '기능-영역-기존-편집');
  await areaEdit.getByRole('button', { name: '저장', exact: true }).click();
  await expect(areaEdit).toHaveCount(0);
  // 요구 만들기 — 방금 만든 기능 영역이 골라져 있다
  await member.getByRole('button', { name: '요구 만들기', exact: true }).click();
  const panel = member.getByRole('complementary', { name: '요구 만들기' });
  await panel.getByLabel('이름').fill('초대로만 가입한다');
  await expect(panel.getByLabel('기능 영역', { exact: true }).locator('option:checked')).toHaveText(
    '회원 관리',
  );
  await shot(member, '진짜-22-요구-만들기-패널');
  await panel.getByRole('button', { name: '저장' }).click();

  // 상세 — 번호가 붙고 버전 1
  await expect(member.getByRole('heading', { name: /^REQ-\d+ 초대로만 가입한다$/ })).toBeVisible();
  await expect(member.getByText('버전 1', { exact: true })).toBeVisible();

  // 수용 기준 줄 더하기 → 버전 2
  await member.getByRole('tab', { name: /^수용 기준(?: \d+)?$/, exact: true }).click();
  // 줄 안에서 바로 적는다 — 더하기를 누르면 표 끝에 새 줄이 열린다(번호는 저장하면 서버가 매긴다)
  await member.getByRole('button', { name: '수용 기준 더하기' }).click();
  await member.getByLabel('새 수용 기준 줄').fill('초대 코드 없이 가입하면 거부한다');
  await member.getByRole('checkbox', { name: '시험' }).check();
  await shot(member, '수용-기준-줄-안-편집');
  await member.getByRole('combobox', { name: '우선순위', exact: true }).selectOption('1');
  await member.getByRole('combobox', { name: '중요도', exact: true }).selectOption('필수');
  await member.getByRole('button', { name: '수용 기준 저장' }).click();
  await expect(
    member
      .getByRole('table', { name: /^수용 기준(?: \d+)?$/ })
      .getByText('초대 코드 없이 가입하면 거부한다'),
  ).toBeVisible();
  await expect(member.getByText('버전 2', { exact: true })).toBeVisible();

  // 고치기 → 버전 3, 옛 버전은 이력에 그대로
  await member.getByRole('button', { name: '편집', exact: true }).click();
  const editor = member.getByRole('complementary', { name: '요구 편집' });
  await editor.getByLabel('이름').fill('초대받은 사람만 가입한다');
  await editor.getByRole('button', { name: '저장' }).click();
  await expect(
    member.getByRole('heading', { name: /^REQ-\d+ 초대받은 사람만 가입한다$/ }),
  ).toBeVisible();
  await expect(member.getByText('버전 3', { exact: true })).toBeVisible();
  // 기록 감사는 이 요구만 조회한다 — 이력 탭의 「모두」가 처음 열릴 때 함께 읽는다
  const recordId = new URL(member.url()).pathname.split('/').at(-1)!;
  const auditResponse = member.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith('/audit-logs') &&
      url.searchParams.get('target_id') === recordId &&
      url.searchParams.get('target_kind') === '요구'
    );
  });
  await member.getByRole('tab', { name: '이력', exact: true }).click();
  await member.getByRole('tab', { name: /^버전/ }).click();
  const versions = member.getByRole('table', { name: '버전 이력' });
  await expect(versions.getByRole('row')).toHaveCount(4);
  await shot(member, '진짜-23-요구-상세-버전-3');

  // 결재 요청 — 지금 버전(3)으로 올리면 머리에 「결재 요청됨 · 올린 사람 · 때」, 단추는 사라진다
  const requested = member.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/approval-requests') &&
      response.request().method() === 'POST',
  );
  await member.getByRole('button', { name: '결재 요청', exact: true }).click();
  const requestedResponse = await requested;
  expect(requestedResponse.status()).toBe(201);
  expect(requestedResponse.request().postDataJSON()).toEqual({ target_version: 3 });
  const approvalRequestId = (await requestedResponse.json()).id as string;
  await expect(member.getByText(/^결재 요청됨 · .+\(나\) · /)).toBeVisible();
  await expect(member.getByRole('button', { name: '결재 요청', exact: true })).toHaveCount(0);
  await shot(member, '결재-요청-뒤');

  // 승인하는 계정 — 소유자 계정(조직의 루트)의 창
  const approver = page;
  await approver.goto(
    new URL(member.url()).pathname.replace(/\/requirements\/.*$/, '/requirements'),
  );

  // 결재할 일 — 요구 목록 위 띠 → 옆 패널 → 줄을 누르면 그 요청으로 승인 화면
  await approver.getByRole('button', { name: /^결재할 일 \d+$/ }).click();
  const todo = approver.getByRole('complementary', { name: '결재할 일' });
  await expect(todo.getByRole('table', { name: '결재할 일 표' })).toBeVisible();
  await shot(approver, '결재할-일-패널');
  await todo.getByRole('button', { name: /초대받은 사람만 가입한다$/ }).click();
  await expect(approver).toHaveURL(new RegExp('approval_request=' + approvalRequestId));
  await expect(
    approver.getByText(/결재 요청에서 열었습니다 — .+ · 버전 3의 승인을 요청했습니다/),
  ).toBeVisible();

  // 승인 — 패스키로 다시 확인, 도전값에 결재 요청이 함께 묶인다
  const challenged = approver.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/approval-challenges' &&
      response.request().method() === 'POST',
  );
  await approver.getByRole('button', { name: '승인', exact: true }).click();
  const challenge = await challenged;
  expect(challenge.status()).toBe(201);
  expect(challenge.request().postDataJSON()).toMatchObject({
    target_kind: '요구',
    target_version: 3,
    approval_request_id: approvalRequestId,
  });
  await expect(approver.getByText(/버전 3이 승인본입니다/)).toBeVisible();
  // 「이력」 안의 하위 탭을 뜨자마자 누른다 — 주소가 따라오기 전에 눌러도 「이력」에 남아야 한다
  await approver.evaluate(() => {
    const observer = new MutationObserver(() => {
      const sub = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) =>
        tab.textContent?.startsWith('버전'),
      );
      if (!sub) return;
      observer.disconnect();
      sub.click();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await approver.getByRole('tab', { name: '이력', exact: true }).click();
  await expect(approver).toHaveURL(/[?&]tab=history/);
  await expect(approver.getByRole('tab', { name: /^버전/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(approver.getByRole('tab', { name: '이력', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    approver.getByRole('table', { name: '버전 이력' }).getByRole('cell', { name: '승인본' }),
  ).toBeVisible();
  await expect(approver.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
  await shot(approver, '진짜-24-요구-승인-뒤');

  // 작성한 계정의 창 — 승인본이 되어 편집 단추가 없다
  await member.reload();
  await expect(member.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
  await member.getByRole('tab', { name: '이력', exact: true }).click();
  await member.getByRole('tab', { name: '감사', exact: true }).click();
  expect((await auditResponse).status()).toBe(200);
  await expect(member.getByRole('table', { name: '감사 기록 표' })).toBeVisible();
  await shot(member, '요구-감사');

  // 머리 — 제목 옆 분류 · 요구 상태 칩(승인본이 있어 「승인」), 요약에 기능 영역 · 수용 기준 · 열린 변경 요청
  await expect(member.locator('[data-design-id="PG-REQ-03:status"]')).toHaveText('승인');
  await expect(member.locator('[data-design-id="PG-REQ-03:kindb"]')).toHaveText('기능');
  await expect(member.locator('[data-design-id="PG-REQ-03:n-ac"]')).toContainText(
    '1 · 검증 방법 없음 0',
  );
  await expect(member.getByRole('link', { name: '열린 변경 요청 0' })).toBeVisible();
  await expect(member.getByRole('button', { name: '범위에서 빼기' })).toBeVisible();
  await shot(member, '요구-상세-머리-승인본');

  // 하위 요구 만들기 — 머리 단추. 상위를 이 요구로 채운 패널, 저장하면 상위 링크까지 잇고 새 요구로 간다
  // 상위 · 하위 요구는 본문 탭의 오른쪽 카드
  await member.getByRole('tab', { name: '본문', exact: true }).click();
  const family = member.getByRole('region', { name: '상위 · 하위 요구' });
  await expect(family.getByText('없음 — 맨 위 요구')).toBeVisible();
  await expect(
    family.getByText(/승인된 적이 있는 요구라 상위 요구를 바꾸려면 변경 요청으로/),
  ).toBeVisible();
  await member.getByRole('button', { name: '하위 요구 만들기' }).click();
  const childPanel = member.getByRole('complementary', { name: '요구 만들기' });
  await expect(childPanel.getByText(/상위 요구: REQ-\d+ 초대받은 사람만 가입한다$/)).toBeVisible();
  await expect(
    childPanel.getByLabel('기능 영역', { exact: true }).locator('option:checked'),
  ).toHaveText('회원 관리');
  await childPanel.getByLabel('이름').fill('초대 링크는 한 번만 쓴다');
  const linked = member.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/trace-links' &&
      response.request().method() === 'POST',
  );
  await childPanel.getByRole('button', { name: '저장' }).click();
  const link = await linked;
  expect(link.status()).toBe(201);
  expect(link.request().postDataJSON()).toMatchObject({ kind: '상위', to_ver: 3, from_ver: 1 });
  await expect(
    member.getByRole('heading', { name: /^REQ-\d+ 초대 링크는 한 번만 쓴다$/ }),
  ).toBeVisible();
  const childFamily = member.getByRole('region', { name: '상위 · 하위 요구' });
  await expect(
    childFamily.getByRole('link', { name: /^REQ-\d+ 초대받은 사람만 가입한다$/ }),
  ).toBeVisible();
  await shot(member, '하위-요구-만든-뒤');

  // 목록으로 돌아가면 그 요구가 한 줄로 보인다 — 중요도(계산) · 담당 열, 상위 요구는 열 고르기
  await member.getByRole('link', { name: '요구사항' }).first().click();
  // 하위 요구 줄의 상위 요구 칸에도 이 이름이 보이므로 이름 단추로 줄을 고른다
  const row = member.getByRole('row').filter({
    has: member.getByRole('button', { name: '초대받은 사람만 가입한다', exact: true }),
  });
  await expect(row).toBeVisible();
  await expect(member.getByRole('columnheader', { name: '중요도' })).toBeVisible();
  await expect(row.getByText('필수', { exact: true })).toBeVisible();
  await expect(row.getByText('담당 없음')).toBeVisible();
  // 상태는 요구 상태 칩, 제목 옆에 요구 수
  await expect(row.getByText('승인', { exact: true })).toBeVisible();
  await expect(member.locator('[data-design-id="PG-REQ-01:n-hit"]')).toHaveText('전체 2');
  await member.getByText('열 고르기').click();
  await member.getByRole('checkbox', { name: '상위 요구' }).check();
  const childRow = member.getByRole('row', { name: /초대 링크는 한 번만 쓴다/ });
  await expect(
    childRow.getByRole('link', { name: /^REQ-\d+ 초대받은 사람만 가입한다$/ }),
  ).toBeVisible();
  // 찾기 — 수용 기준 줄에서 찾은 줄에 찾은 곳이 보인다
  await member.getByLabel('검색어', { exact: true }).fill('초대 코드 없이');
  await expect(row.getByText(/^찾은 곳: .*수용 기준 줄 1/)).toBeVisible();
  await shot(member, '요구-목록-찾은-곳');
  await member.getByLabel('검색어', { exact: true }).fill('');
  await expect(childRow).toBeVisible();
  await shot(member, '진짜-25-요구-목록');

  // 목록 조건 · 줄 수 · 공백 수는 서버 응답으로 보인다 — 거르면 제목 옆이 「찾음 n / 전체 n」
  const projectId = new URL(member.url()).pathname.split('/')[2];
  const listPath = '/api/v1/projects/' + projectId + '/requirements';
  const narrowed = member.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === listPath && url.searchParams.get('only') === '검증 방법 없음';
  });
  await member.goto(
    '/projects/' +
      projectId +
      '/requirements?' +
      new URLSearchParams({
        class: '기능',
        release: '1',
        moscow: '필수',
        include_discarded: 'true',
        only: '검증 방법 없음',
        sort: '-no',
      }),
  );
  const narrowedData = await (await narrowed).json();
  expect(narrowedData.gaps).toEqual(expect.objectContaining({ '검증 방법 없음': 0 }));
  await expect(member.locator('[data-design-id="PG-REQ-01:n-hit"]')).toHaveText(
    `찾음 ${narrowedData.total} / 전체 2`,
  );
  const cleared = member.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === listPath && !url.searchParams.has('only') && url.searchParams.has('sort')
    );
  });
  await member.getByRole('button', { name: '거르기 풀기' }).click();
  const clearedData = await (await cleared).json();
  expect(clearedData.total).toBe(2);
  // 목차의 [그 마디만 보기] — 서버가 그 기능 영역(지금 버전의 칸)으로 거른다. 다시 누르면 푼다
  const onlyArea = member.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === listPath && url.searchParams.has('area_id');
  });
  await member.getByRole('button', { name: '회원 관리만 보기' }).click();
  const inArea = await (await onlyArea).json();
  expect(inArea.total).toBe(2);
  await expect(member.getByRole('button', { name: '회원 관리만 보기' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await shot(member, '그-마디만-보기');
  await member.getByRole('button', { name: '회원 관리만 보기' }).click();
  await expect(member.getByRole('button', { name: '회원 관리만 보기' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(member.getByLabel('검색어', { exact: true })).toBeEnabled();
  await expect(member.getByText(/준비되지/)).toHaveCount(0);
  await row.getByRole('button', { name: '초대받은 사람만 가입한다', exact: true }).click();
  const peek = member.getByRole('complementary', { name: '고른 요구' });
  await expect(peek.getByRole('button', { name: '자세히' })).toBeVisible();
  await shot(member, '요구-목록-옆상세');
  await member.setViewportSize({ width: 1024, height: 900 });
  await shot(member, '요구-목록-옆상세-1024');
  await member.setViewportSize({ width: 768, height: 900 });
  await shot(member, '요구-목록-옆상세-768');
  await member.setViewportSize({ width: 1440, height: 900 });
  await member.evaluate(() => document.documentElement.classList.add('dark'));
  await shot(member, '요구-목록-옆상세-어두움');
  console.log(`목록의 그 줄: ${(await row.innerText()).replace(/\s+/g, ' ')}`);
  console.log(`실패한 API 응답(전부): ${JSON.stringify(failures, null, 1)}`);
  await memberContext.close();
});
