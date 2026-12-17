import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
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

// 진짜 서버로 도는 줄 — 데이터 설계 자료(테이블 · 컬럼 · 관계 · 무결성 규칙)를 일괄 쓰기로 싣고(설계 자료 싣기와 같은 길),
// 메뉴의 데이터 설계에서 테이블을 찾아 → 상세에서 컬럼 · 관계 · 걸린 무결성 규칙을 보고 → 관계로 이어진 테이블 · 추적 링크로
// 건너가고 → 관계 모델의 주제 영역 지도와 무결성 탭을 보고 → 문서(테이블 정의서)로 본다. 마우스 없이 같은 일을 하는 줄도 있다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

/** 화면이 정하는 새 기록 ID — 시각이 앞에 든 꼴(v7) */
function uuid7(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let time = Date.now();
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = time & 0xff;
    time = Math.floor(time / 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function write(
  request: APIRequestContext,
  context: BrowserContext,
  url: string,
  data: unknown,
) {
  const xsrf = (await context.cookies()).find((c) => c.name === 'XSRF-TOKEN')?.value ?? '';
  const response = await request.post(url, {
    headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-XSRF-TOKEN': xsrf },
    data,
  });
  expect(response.status(), await response.text()).toBe(201);
  return response;
}

/** 주제 영역 둘 · 테이블 넷 · 컬럼 여섯 · 관계 셋 · 규칙 셋과 규칙 → 테이블 링크 하나 */
async function load(page: Page, context: BrowserContext, projectId: string) {
  const ids = { org: uuid7(), account: uuid7(), record: uuid7(), version: uuid7() };
  const table = (id: string, name: string, type: string, subject: string, description: string) => ({
    op: '만들기',
    client_key: id,
    record_id: id,
    kind: '테이블',
    title: name,
    description,
    field_values: {
      'tbl.lname': name,
      'tbl.type': type,
      'tbl.view': '둘 다',
      'tbl.subject': subject,
    },
  });
  const column = (table: string, order: number, name: string, pii = false) => {
    const id = uuid7();
    return {
      op: '만들기',
      client_key: id,
      record_id: id,
      kind: '컬럼',
      title: name,
      field_values: {
        'col.table': table,
        'col.order': order,
        'col.lname': name,
        'col.ldomain': '식별자',
        'col.notnull': true,
        'col.pii': pii,
        'col.enc': false,
        'col.view': '둘 다',
      },
    };
  };
  const relation = (name: string, parent: string, child: string, ident = false) => {
    const id = uuid7();
    return {
      op: '만들기',
      client_key: id,
      record_id: id,
      kind: '테이블 관계',
      title: name,
      field_values: {
        'trl.parent': parent,
        'trl.child': child,
        'trl.card': '1:N',
        'trl.optional': false,
        'trl.ident': ident,
        'trl.on_delete': '막음',
        'trl.deferrable': '지연 불가',
      },
    };
  };
  const ruleId = uuid7();
  const rule = (id: string, text: string, kind: string, where: string) => ({
    op: '만들기',
    client_key: id,
    record_id: id,
    kind: '무결성 규칙',
    title: text,
    field_values: {
      'itr.text': `[참조] ${text}\nDB 제약 후보: 외래 키`,
      'itr.kind': kind,
      'itr.where': where,
    },
  });
  const items = [
    table(ids.org, '조직', '기본', '그룹·계정', '가입 한 번에 생기는 일의 경계'),
    table(ids.account, '계정', '기본', '그룹·계정', '조직이 발급한 일하는 단위'),
    table(ids.record, '기록', '이력', '설계 기록', '요구 · 결정 · 설계의 기록 하나'),
    table(ids.version, '기록 버전', '이력', '설계 기록', '기록을 고칠 때마다 쌓이는 판'),
    column(ids.org, 1, '조직 ID'),
    column(ids.org, 2, '조직 이름'),
    column(ids.account, 1, '계정 ID'),
    column(ids.account, 2, '메일', true),
    column(ids.record, 1, '기록 ID'),
    column(ids.version, 1, '버전 번호'),
    relation('조직이 계정을 발급한다', ids.org, ids.account),
    relation('기록이 버전을 쌓는다', ids.record, ids.version, true),
    relation('조직이 기록을 가진다', ids.org, ids.record),
    rule(ruleId, '한 계정은 한 조직에만 속한다', '참조', 'DB 제약'),
    rule(uuid7(), '승인본은 고치지 않는다', '사용자 정의', '서비스'),
    rule(uuid7(), '번호는 접두와 자리 수를 따른다', '도메인', 'DB 제약 + 서비스'),
  ];
  await write(page.request, context, `/api/v1/projects/${projectId}/records:batch`, {
    mode: '전부 아니면 없음',
    items,
  });
  await write(page.request, context, '/api/v1/trace-links', {
    from_id: ruleId,
    to_id: ids.account,
    to_ver: 1,
    kind: '관련',
  });
  return ids;
}

/** 화면의 단추 · 링크 · 표 · 입력에 읽어 줄 이름이 있는가 — 이름 없는 것의 목록 */
async function unnamed(page: Page) {
  return page.locator('main').evaluate((root) => {
    const missing: string[] = [];
    for (const element of root.querySelectorAll<HTMLElement>(
      'a, button, table, input, select, [role="img"], [role="group"]',
    )) {
      if (element.closest('[aria-hidden="true"]')) continue;
      const label =
        element.getAttribute('aria-label') ??
        (element.getAttribute('aria-labelledby')
          ? document.getElementById(element.getAttribute('aria-labelledby')!)?.textContent
          : null) ??
        (element instanceof HTMLInputElement || element instanceof HTMLSelectElement
          ? (element.labels?.[0]?.textContent ?? null)
          : element.textContent);
      if (!label || !label.trim()) missing.push(element.outerHTML.slice(0, 120));
    }
    return missing;
  });
}

async function memberProject(
  page: Page,
  context: BrowserContext,
  browser: import('@playwright/test').Browser,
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
  await member.getByLabel('프로젝트 이름').fill(`데이터 설계 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  return { member, memberContext, projectId };
}

test('데이터 설계에서 테이블을 찾아 상세로 가고, 관계 · 규칙 · 추적 링크로 건너가고, 문서로 본다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  const failures = collectFailures(member);
  await load(member, memberContext, projectId);

  await test.step('메뉴에서 데이터 설계로 — 현황의 수와 다음 할 일', async () => {
    await member.getByRole('link', { name: '데이터 설계' }).click();
    await expect(member).toHaveURL(/\/design\/data$/);
    await expect(member.getByRole('heading', { name: '데이터 설계', level: 1 })).toBeVisible();
    await expect(member.getByText('테이블 4 · 컬럼 6 · 관계 3 · 무결성 규칙 3')).toBeVisible();
    await expect(member.getByRole('region', { name: '다음 할 일' })).toContainText(
      '개인정보 살피기',
    );
    await expect(member.getByRole('table', { name: '주제 영역 표' })).toContainText('그룹·계정');
    await expect(member.getByRole('table', { name: '논리 ↔ 물리 표' })).toContainText(
      '엔티티 → 테이블',
    );
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '데이터-설계-현황');
  });

  await test.step('테이블 정의서에서 찾는다', async () => {
    await member.getByRole('link', { name: '테이블 정의서 테이블 · 컬럼' }).click();
    await expect(member.getByRole('heading', { name: '테이블 정의서', level: 2 })).toBeVisible();
    await expect(
      member.getByRole('button', { name: /개인정보인데 암호화하지 않은 컬럼 1/ }),
    ).toBeVisible();
    await member
      .getByRole('search', { name: '테이블 찾기' })
      .getByRole('searchbox', { name: '검색어' })
      .fill('발급한');
    const table = member.getByRole('table', { name: '테이블 표' });
    await expect(table.getByRole('row')).toHaveCount(2);
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '테이블-정의서');
    await table.getByRole('link', { name: /^TBL-/ }).click();
  });

  await test.step('상세에서 컬럼 · 관계 · 걸린 규칙을 보고 이웃 테이블로 건너간다', async () => {
    await expect(member.getByRole('heading', { name: /^TBL-\d+ 계정$/ })).toBeVisible();
    const columns = member.getByRole('table', { name: '컬럼 표' });
    await expect(columns.getByRole('row').nth(1)).toContainText('계정 ID');
    await expect(columns).toContainText('개인정보');
    await expect(member.getByText('이 테이블을 대상으로 한 규칙 1개')).toBeVisible();
    const relations = member.getByRole('table', { name: '이 테이블의 관계' });
    await expect(relations).toContainText('조직이 계정을 발급한다');
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '테이블-상세');
    await relations.getByRole('link', { name: /조직$/ }).click();
    await expect(member.getByRole('heading', { name: /^TBL-\d+ 조직$/ })).toBeVisible();
    await member.getByRole('tab', { name: '추적 링크' }).click();
    await expect(member).toHaveURL(/tab=trace/);
  });

  await test.step('관계 모델의 주제 영역 지도에서 영역을 연다', async () => {
    await member.getByRole('link', { name: '데이터 설계' }).click();
    await member.getByRole('link', { name: '관계 모델 ERD · 관계 표' }).click();
    const map = member.getByRole('region', { name: '주제 영역 지도' });
    await map
      .getByRole('button', { name: /^그룹·계정 — 테이블 2/ })
      .click({ modifiers: ['Shift'] }); // 한 번 누름은 고르기 · Shift 누름이 연 영역에 더함
    await expect(member.getByRole('table', { name: '그룹·계정 영역의 관계 표' })).toContainText(
      '조직이 기록을 가진다',
    );
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '관계-모델');
    // 연 영역을 ERD로 — 상자 · 선 수를 읽어 주고, 상자를 고르면 옆 패널에 관계가 보인다
    await member.getByRole('button', { name: '연 영역을 ERD로 보기' }).click();
    const figure = member.getByRole('group', { name: /^그룹·계정 ERD — 상자 \d+ · 선 \d+$/ });
    await expect(figure).toBeVisible();
    await figure.getByRole('button', { name: /^조직 — 테이블/ }).click();
    await expect(member.getByRole('complementary', { name: '고른 테이블' })).toContainText(
      'ERD의 관계',
    );
    await member.getByRole('button', { name: '전체', exact: true }).click();
    await expect(figure).toContainText('컬럼 2');
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '관계-그림');
  });

  await test.step('[0048 5-13] 논리 · 물리를 둘 다 켜고 관계 표 → 테이블 정의서 컬럼 → 테이블 상세에서 ERD로 돌아온다', async () => {
    const models = member.getByRole('group', { name: /^읽는 이름/ });
    await models.getByRole('button', { name: '물리' }).click();
    await expect(models.getByRole('button', { name: '논리' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(models.getByRole('button', { name: '물리' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await member
      .getByRole('group', { name: '보기' })
      .getByRole('button', { name: '관계 표' })
      .click();
    await expect(member.getByRole('table', { name: '그룹·계정 영역의 관계 표' })).toContainText(
      '조직이 기록을 가진다',
    );
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '관계-목록-둘-다');
    await member.getByRole('link', { name: '테이블 정의서 테이블 · 컬럼' }).click();
    await member.getByRole('group', { name: '대상' }).getByRole('button', { name: '컬럼' }).click();
    const columns = member.getByRole('table', { name: '컬럼 표' });
    const row = columns.getByRole('row').filter({ hasText: '계정 ID' }).first();
    await expect(row).toBeVisible();
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '테이블-정의서-컬럼');
    await row.getByRole('link').first().click();
    await expect(member.getByRole('heading', { name: /^TBL-\d+ 계정$/ })).toBeVisible();
    await member.getByRole('link', { name: 'ERD에서 보기' }).click();
    await expect(member).toHaveURL(/tab=erd/);
    await expect(member.getByRole('region', { name: '주제 영역 지도' })).toBeVisible();
  });

  await test.step('무결성 화면에서 강제 위치로 거른다(탭 줄에는 없음 — 주소로 연다)', async () => {
    await expect(
      member.getByRole('navigation', { name: '데이터 설계의 탭' }).getByRole('link'),
    ).toHaveCount(4);
    await member.goto(`/projects/${projectId}/design/data?tab=integrity`);
    await expect(member.getByRole('tab', { name: '사용자 정의 무결성 1' })).toBeVisible();
    await member.getByRole('tab', { name: '도메인 무결성 1' }).click();
    await expect(member.getByRole('table', { name: '규칙 표' })).toContainText('DB 제약 + 서비스');
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '무결성');
  });

  await test.step('문서로 본다 — 데이터베이스 설계서의 장 차례, 테이블 정의서 구성', async () => {
    await member.getByRole('link', { name: '문서 보기 · 내보내기' }).click();
    await expect(member.getByRole('article', { name: '데이터베이스 설계서' })).toBeVisible();
    await expect(member.getByRole('list', { name: '목차' })).toContainText('9. 컬럼 정의서');
    await expect(member.getByRole('heading', { name: '5. 속성 정의서' })).toBeVisible();
    await expect(member.getByRole('table', { name: '컬럼 정의서' })).toContainText('계정 ID');
    await expect(member.getByRole('table', { name: '관계 정의서' }).getByRole('row')).toHaveCount(
      4,
    );
    const saved = member.waitForEvent('download');
    await member.getByRole('button', { name: 'Markdown' }).click();
    expect((await saved).suggestedFilename()).toContain('데이터베이스 설계서.md');
    await shot(member, '데이터베이스-설계서');
    await member.getByLabel('구성').selectOption('table-spec');
    await expect(member.getByRole('heading', { name: '테이블 목록 (4)' })).toBeVisible();
  });

  expect(failures).toEqual([]);
  await memberContext.close();
});

test('마우스 없이 — 데이터 설계를 글쇠만으로 찾아 테이블 상세까지 간다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(150_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  await load(member, memberContext, projectId);
  await member.goto(`/projects/${projectId}/design/data?tab=tables`);
  await expect(member.getByRole('heading', { name: '테이블 정의서', level: 2 })).toBeVisible();
  // 찾기 칸까지 Tab으로 가서 적고, 표의 첫 번호 링크까지 Tab으로 간 뒤 Enter
  const search = member
    .getByRole('search', { name: '테이블 찾기' })
    .getByRole('searchbox', { name: '검색어' });
  for (let i = 0; i < 80 && !(await search.evaluate((el) => el === document.activeElement)); i += 1)
    await member.keyboard.press('Tab');
  await expect(search).toBeFocused();
  await member.keyboard.type('기록 버전');
  const link = member
    .getByRole('table', { name: '테이블 표' })
    .getByRole('link', { name: /^TBL-/ });
  await expect(link).toHaveCount(1);
  for (let i = 0; i < 80 && !(await link.evaluate((el) => el === document.activeElement)); i += 1)
    await member.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await member.keyboard.press('Enter');
  await expect(member.getByRole('heading', { name: /^TBL-\d+ 기록 버전$/ })).toBeVisible();
  // 상세의 탭은 화살표로 옮긴다
  const body = member.getByRole('tab', { name: '본문' });
  await body.focus();
  await member.keyboard.press('ArrowRight');
  await expect(member.getByRole('tab', { name: '추적 링크' })).toBeFocused();
  await memberContext.close();
});

/** 고름 칸에서 글이 든 선택지를 고른다(선택지 글은 「번호 이름」) */
async function pick(panel: import('@playwright/test').Locator, label: RegExp, text: string) {
  const select = panel.getByLabel(label);
  const option = select.locator('option', { hasText: text }).first();
  await select.selectOption({ label: (await option.innerText()).trim() });
}

/** 공통 휴지통 확인에서 옮긴다 */
async function moveToTrash(page: Page) {
  const confirm = page.getByRole('group', { name: '휴지통으로 옮기기' });
  await expect(confirm).toContainText('휴지통에서 복원할 수 있습니다');
  await confirm.getByRole('button', { name: '휴지통으로 옮기기' }).click();
}

/** 데이터 설계 휴지통에서 그 종류의 그 줄을 복원한다 */
async function restore(page: Page, base: string, kind: string, name: RegExp) {
  await page.goto(`${base}?tab=tables`);
  await page.getByRole('button', { name: '휴지통' }).click();
  const trash = page.getByRole('region', { name: '데이터 설계 휴지통' });
  await trash.getByRole('button', { name: kind, exact: true }).click();
  const table = trash.getByRole('table', { name: `휴지통의 ${kind}` });
  await table.getByRole('row', { name }).getByRole('button', { name: /^복원/ }).click();
  await expect(trash.getByText('복원했습니다')).toBeVisible();
  await expect(table.getByRole('row', { name })).toHaveCount(0);
  return trash;
}

test('데이터 설계를 화면에서 쓴다 — 테이블 · 컬럼 · 관계 · 규칙을 만들고 고치고 휴지통에 옮기고 복원한다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  const failures = collectFailures(member);
  await load(member, memberContext, projectId);
  const base = `/projects/${projectId}/design/data`;

  await test.step('테이블을 만들고 그 상세로 간다', async () => {
    await member.goto(`${base}?tab=tables`);
    await member.getByRole('button', { name: '테이블 만들기' }).click();
    const panel = member.getByRole('complementary', { name: '테이블 만들기' });
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel.getByText('이름을 적어 주세요')).toBeVisible();
    await panel.getByLabel('이름', { exact: true }).fill('주문');
    await panel.getByLabel(/^물리 이름/).fill('orders');
    await panel.getByLabel(/^테이블 유형/).selectOption('행위');
    await panel.getByLabel(/^주제 영역/).fill('그룹·계정');
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '테이블-만들기');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByRole('heading', { name: /^TBL-\d+ 주문$/ })).toBeVisible();
  });

  await test.step('컬럼을 더하고 고친다', async () => {
    await member.getByRole('button', { name: '컬럼 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '컬럼 더하기' });
    await expect(panel.getByLabel(/^순서/)).toHaveValue('1');
    await panel.getByLabel('이름', { exact: true }).fill('주문 ID');
    await panel.getByLabel(/^물리 이름/).fill('id');
    await panel.getByLabel('필수(NOT NULL)').check();
    await panel.getByRole('button', { name: '저장' }).click();
    const columns = member.getByRole('table', { name: '컬럼 표' });
    await expect(columns).toContainText('주문 ID');
    await member.getByRole('button', { name: '컬럼 더하기' }).click();
    const second = member.getByRole('complementary', { name: '컬럼 더하기' });
    await expect(second.getByLabel(/^순서/)).toHaveValue('2');
    await second.getByLabel('이름', { exact: true }).fill('주문한 계정');
    // 참조 컬럼은 테이블을 먼저 고르고 그 테이블의 컬럼을 고른다
    await pick(second, /^FK 참조 컬럼 — 테이블/, '계정');
    await pick(second, /^FK 참조 컬럼 — 컬럼/, '계정 ID');
    await second.getByRole('button', { name: '저장' }).click();
    await expect(columns).toContainText('주문한 계정');
    await member.getByRole('button', { name: '주문 ID 편집' }).click();
    const edit = member.getByRole('complementary', { name: '컬럼 주문 ID 편집' });
    await expect(edit.getByLabel(/^물리 이름/)).toHaveValue('id');
    await expect(edit.getByLabel('필수(NOT NULL)')).toBeChecked();
    await edit.getByLabel(/^물리 데이터 타입/).fill('uuid');
    await edit.getByRole('button', { name: '저장' }).click();
    await expect(edit).toBeHidden();
  });

  await test.step('테이블 설명을 고친다', async () => {
    await member.getByRole('button', { name: '편집', exact: true }).click();
    const panel = member.getByRole('complementary', { name: /^TBL-\d+ 편집$/ });
    await expect(panel.getByLabel('이름', { exact: true })).toHaveValue('주문');
    await panel.getByLabel(/^설명/).fill('계정이 낸 주문 한 건');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(member.getByText('계정이 낸 주문 한 건')).toBeVisible();
  });

  await test.step('컬럼을 휴지통으로 옮기고 휴지통에서 복원한다', async () => {
    await member.getByRole('button', { name: '주문 ID 삭제' }).click();
    await moveToTrash(member);
    const columns = member.getByRole('table', { name: '컬럼 표' });
    await expect(columns).not.toContainText('주문 ID');
    const detailUrl = member.url();
    await member.goto(`${base}?tab=tables`);
    await member.getByRole('button', { name: '휴지통' }).click();
    const trash = member.getByRole('region', { name: '데이터 설계 휴지통' });
    await trash.getByRole('button', { name: '컬럼', exact: true }).click();
    await expect(trash.getByRole('table', { name: '휴지통의 컬럼' })).toContainText('주문 ID');
    await shot(member, '데이터-설계-휴지통');
    await restore(member, base, '컬럼', /주문 ID/);
    await member.goto(detailUrl);
    await expect(member.getByRole('table', { name: '컬럼 표' })).toContainText('주문 ID');
  });

  await test.step('관계를 더하고 고치고 휴지통에 옮기고 복원한다', async () => {
    await member.goto(`${base}?tab=erd&view=표`);
    await member.getByRole('button', { name: '관계 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '관계 더하기' });
    await panel.getByLabel('이름', { exact: true }).fill('계정이 주문을 낸다');
    await pick(panel, /^부모 테이블/, '계정');
    await pick(panel, /^자식 테이블/, '주문');
    await panel.getByRole('button', { name: '저장' }).click();
    const relations = member.getByRole('table', { name: '관계 표' });
    await expect(relations).toContainText('계정이 주문을 낸다');
    await member.getByRole('button', { name: '계정이 주문을 낸다 편집' }).click();
    const edit = member.getByRole('complementary', { name: '관계 편집' });
    await expect(edit.getByLabel(/^카디널리티/)).toHaveValue('1:N');
    await edit.getByLabel('식별 관계').check();
    await edit.getByRole('button', { name: '저장' }).click();
    await expect(edit).toBeHidden();
    const row = relations.getByRole('row', { name: /계정이 주문을 낸다/ });
    await expect(row).toContainText('식별');
    // 자식 테이블에서 부모를 가리키는 컬럼이 FK 컬럼 칸에 보인다
    await expect(row).toContainText('주문한 계정');
    await member.getByRole('button', { name: '계정이 주문을 낸다 삭제' }).click();
    await moveToTrash(member);
    await expect(relations).not.toContainText('계정이 주문을 낸다');
    await restore(member, base, '테이블 관계', /계정이 주문을 낸다/);
    await member.goto(`${base}?tab=erd&view=표`);
    await expect(member.getByRole('table', { name: '관계 표' })).toContainText(
      '계정이 주문을 낸다',
    );
  });

  await test.step('규칙을 더하고 고치고 휴지통에 옮기고 복원한다', async () => {
    await member.goto(`/projects/${projectId}/design/data?tab=integrity`);
    await member.getByRole('button', { name: '규칙 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '규칙 더하기' });
    await panel.getByLabel('이름', { exact: true }).fill('주문의 계정 필수');
    await panel.getByLabel(/^규칙/).fill('주문은 계정 없이 남지 않는다');
    await panel.getByLabel(/^강제 위치/).selectOption('서비스');
    await panel.getByRole('button', { name: '저장' }).click();
    const rules = member.getByRole('table', { name: '규칙 표' });
    await expect(rules).toContainText('주문은 계정 없이 남지 않는다');
    const row = rules.getByRole('row', { name: /주문은 계정 없이/ });
    const no = (await row.getByRole('cell').first().innerText()).trim();
    await member.getByRole('button', { name: `${no} 편집` }).click();
    const edit = member.getByRole('complementary', { name: '규칙 편집' });
    await expect(edit.getByLabel('이름', { exact: true })).toHaveValue('주문의 계정 필수');
    await edit.getByLabel(/^강제 위치/).selectOption('DB 제약 + 서비스');
    await edit.getByRole('button', { name: '저장' }).click();
    await expect(rules.getByRole('row', { name: /주문은 계정 없이/ })).toContainText(
      'DB 제약 + 서비스',
    );
    await member.getByRole('button', { name: `${no} 삭제` }).click();
    await moveToTrash(member);
    await expect(rules).not.toContainText('주문은 계정 없이 남지 않는다');
    await restore(member, base, '무결성 규칙', /주문의 계정 필수/);
    await member.goto(`/projects/${projectId}/design/data?tab=integrity`);
    await expect(member.getByRole('table', { name: '규칙 표' })).toContainText(
      '주문은 계정 없이 남지 않는다',
    );
  });

  await test.step('테이블을 휴지통에 옮기면 정의서로 돌아가고, 휴지통에서 복원한다', async () => {
    await member.goto(`${base}?tab=tables`);
    await member
      .getByRole('search', { name: '테이블 찾기' })
      .getByRole('searchbox', { name: '검색어' })
      .fill('주문');
    await member
      .getByRole('table', { name: '테이블 표' })
      .getByRole('row', { name: /주문/ })
      .getByRole('link', { name: /^TBL-/ })
      .click();
    await member.getByRole('button', { name: '삭제', exact: true }).click();
    await moveToTrash(member);
    await expect(member.getByRole('heading', { name: '테이블 정의서', level: 2 })).toBeVisible();
    await restore(member, base, '테이블', /주문/);
  });

  expect(failures).toEqual([]);
  await memberContext.close();
});

const DB_DDL = `
CREATE TABLE app.organization (id uuid NOT NULL PRIMARY KEY, name text NOT NULL);
CREATE TABLE app.member_account (id uuid NOT NULL PRIMARY KEY, email text NOT NULL);
CREATE TABLE app.login_session (
  id uuid NOT NULL PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES app.member_account (id)
);
COMMENT ON TABLE app.member_account IS '구성원 계정';
`;

test('실제 DB의 정의 글을 읽어 설계와 견주고, 짝을 손으로 맞추고, DB에만 있는 테이블을 설계로 들인다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  const failures = collectFailures(member);
  await load(member, memberContext, projectId);
  const base = `/projects/${projectId}/design/data`;

  await test.step('설계 테이블에 물리 이름을 적어 DB 테이블과 짝을 맞춘다', async () => {
    await member.goto(`${base}?tab=tables`);
    await member
      .getByRole('search', { name: '테이블 찾기' })
      .getByRole('searchbox', { name: '검색어' })
      .fill('조직');
    await member
      .getByRole('table', { name: '테이블 표' })
      .getByRole('row')
      .filter({ has: member.getByRole('cell', { name: /^(논리 이름\s*)?조직$/ }) })
      .getByRole('link', { name: /^TBL-/ })
      .click();
    await member.getByRole('button', { name: '편집', exact: true }).click();
    const panel = member.getByRole('complementary', { name: /^TBL-\d+ 편집$/ });
    await panel.getByLabel(/^물리 이름/).fill('organization');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel).toBeHidden();
  });

  await test.step('정의 글을 붙여 넣어 읽으면 짝이 맞은 수와 짝 없는 수를 먼저 본다', async () => {
    await member.goto(`${base}?tab=compare`);
    await member.getByLabel('DDL', { exact: true }).fill(DB_DDL);
    await member.getByRole('button', { name: '읽기' }).click();
    await expect(member.getByRole('heading', { name: '설계 ↔ 실제 DB', level: 2 })).toBeFocused();
    const compare = member.getByRole('region', { name: '설계 ↔ 실제 DB' });
    await expect(compare).toContainText(
      /짝이 맞은 테이블 1\(이름 짝 1 · 추정 짝 0\) · 짝 없는 테이블 5\(설계에만 3 · DB에만 2\)/,
    );
    const table = member.getByRole('table', { name: '설계 ↔ 실제 DB 표' });
    await expect(table.getByRole('row', { name: /organization/ })).toContainText('정의가 다름');
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '스키마-비교');
  });

  await test.step('DB에만 있는 테이블을 설계 초안으로 들이면 짝 없는 수가 준다', async () => {
    await member
      .getByRole('button', { name: 'DB에만 있는 테이블 2을(를) 초안으로 가져오기' })
      .click();
    await member
      .getByRole('group', { name: '초안으로 가져오기' })
      .getByRole('button', { name: '초안으로 가져오기' })
      .click();
    // 일괄 쓰기 두 번(만들기 · 외래 키 잇기)을 기다린다 — 로컬 실측 6테이블 약 7초
    await expect(member.getByText(/테이블 2 · 컬럼 4을 초안으로 들였습니다/)).toBeVisible({
      timeout: 60_000,
    });
    const compare = member.getByRole('region', { name: '설계 ↔ 실제 DB' });
    await expect(compare).toContainText(
      /짝이 맞은 테이블 3\(이름 짝 3 · 추정 짝 0\) · 짝 없는 테이블 3\(설계에만 3 · DB에만 0\)/,
    );
    await expect(compare).toContainText(/짝 가운데 같음 2 · 정의가 다름 1/);
    await member.goto(`${base}?tab=tables`);
    await expect(member.getByRole('table', { name: '테이블 표' })).toContainText('구성원 계정');
  });

  expect(failures).toEqual([]);
  await memberContext.close();
});

const VALUE_DDL = `
CREATE TABLE app.organization (id uuid NOT NULL PRIMARY KEY, name text NOT NULL);
CREATE TABLE app.member_account (id uuid NOT NULL PRIMARY KEY, email text NOT NULL);
`;

test('DB 값을 설계에 적는다 — 추정 짝을 물리 이름으로 적으면 이름 짝이 되고, 형 미정 칸을 채우면 0이 된다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  const failures = collectFailures(member);
  const base = `/projects/${projectId}/design/data`;
  // 설계: 「조직」은 물리 이름이 있고(이름 짝) 형이 하나 빔, 「구성원 계정」은 물리 이름이 없고 컬럼 이름만 있음(추정 짝)
  const org = uuid7();
  const account = uuid7();
  const table = (id: string, name: string, pname?: string) => ({
    op: '만들기',
    client_key: id,
    record_id: id,
    kind: '테이블',
    title: name,
    field_values: {
      'tbl.lname': name,
      'tbl.type': '기본',
      'tbl.view': '둘 다',
      ...(pname ? { 'tbl.pname': pname } : {}),
    },
  });
  const column = (tableId: string, order: number, pname: string, ptype?: string) => {
    const id = uuid7();
    return {
      op: '만들기',
      client_key: id,
      record_id: id,
      kind: '컬럼',
      title: pname,
      field_values: {
        'col.table': tableId,
        'col.order': order,
        'col.lname': pname,
        'col.pname': pname,
        ...(ptype ? { 'col.ptype': ptype } : {}),
        'col.notnull': true,
        'col.pii': false,
        'col.enc': false,
        'col.view': '둘 다',
      },
    };
  };
  await write(member.request, memberContext, `/api/v1/projects/${projectId}/records:batch`, {
    mode: '전부 아니면 없음',
    items: [
      table(org, '조직', 'organization'),
      table(account, '구성원 계정'),
      column(org, 1, 'id'),
      column(org, 2, 'name', 'text'),
      column(account, 1, 'id'),
      column(account, 2, 'email'),
    ],
  });
  const compare = member.getByRole('region', { name: '설계 ↔ 실제 DB' });

  await test.step('정의 글을 읽으면 추정 짝 줄에 고르기 칸과 [이 짝으로 적기]가 있다', async () => {
    await member.goto(`${base}?tab=compare`);
    await member.getByLabel('DDL', { exact: true }).fill(VALUE_DDL);
    await member.getByRole('button', { name: '읽기' }).click();
    await expect(compare).toContainText(/짝이 맞은 테이블 2\(이름 짝 1 · 추정 짝 1\)/);
    await expect(
      member.getByRole('checkbox', { name: '구성원 계정 ↔ app.member_account 짝 고르기' }),
    ).toBeVisible();
    await expect(
      member.getByRole('button', { name: '형 미정 1칸을 DB 값으로 채우기' }),
    ).toBeVisible();
    expect(await unnamed(member)).toEqual([]);
    await shot(member, 'DB값-추정-짝');
  });

  await test.step('쓰기 권한이 없는 계정에는 적기 · 채우기 단추와 고르기 칸이 없다', async () => {
    const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const viewer = await viewerContext.newPage();
    const issued = await issueMember(page, `${tag}-v`, '조회자', `데이터 설계 ${tag.slice(-6)}`);
    await addVirtualAuthenticator(viewerContext, viewer);
    await activateMember(viewer, issued, { standInForCheck: false });
    await viewer.goto(`${base}?tab=compare`);
    await viewer.getByLabel('DDL', { exact: true }).fill(VALUE_DDL);
    await viewer.getByRole('button', { name: '읽기' }).click();
    const seen = viewer.getByRole('region', { name: '설계 ↔ 실제 DB' });
    await expect(seen).toContainText(/짝이 맞은 테이블 2\(이름 짝 1 · 추정 짝 1\)/);
    await expect(seen.getByRole('table', { name: '설계 ↔ 실제 DB 표' })).toContainText('추정 짝');
    await expect(seen.getByRole('checkbox')).toHaveCount(0);
    await expect(seen.getByRole('button', { name: /적기/ })).toHaveCount(0);
    await expect(seen.getByRole('button', { name: /채우기/ })).toHaveCount(0);
    await viewerContext.close();
  });

  await test.step('추정 짝 하나를 적으면 이름 짝이 된다', async () => {
    await member
      .getByRole('button', { name: '구성원 계정을(를) app.member_account(으)로 적기' })
      .click();
    const confirm = member.getByRole('group', { name: '적기 확인' });
    await expect(confirm).toContainText(
      '설계 테이블 구성원 계정의 물리 이름을 app.member_account(으)로 적습니다(새 버전)',
    );
    await expect(confirm.getByRole('button', { name: '적기' })).toBeFocused();
    await shot(member, 'DB값-확인-줄');
    await confirm.getByRole('button', { name: '적기' }).click();
    await expect(member.getByText('적었습니다 — 테이블 1 · 컬럼 0(새 버전)')).toBeVisible();
    await expect(compare).toContainText(/짝이 맞은 테이블 2\(이름 짝 2 · 추정 짝 0\)/);
    await expect(compare.getByRole('checkbox')).toHaveCount(0);
  });

  await test.step('형 미정 칸을 DB 값으로 채우면 형 미정이 0이 된다 — 값이 있던 칸은 그대로', async () => {
    await member.getByRole('button', { name: '형 미정 3칸을 DB 값으로 채우기' }).click();
    const confirm = member.getByRole('group', { name: '적기 확인' });
    await expect(confirm).toContainText('컬럼 기록 3개에 새 버전');
    await confirm.getByRole('button', { name: '적기' }).click();
    await expect(member.getByText('적었습니다 — 테이블 0 · 컬럼 3(새 버전)')).toBeVisible();
    await expect(member.getByRole('button', { name: /^형 미정 \d+칸/ })).toHaveCount(0);
    await expect(compare).toContainText(/짝 가운데 같음 2 · 정의가 다름 0/);
    await member.getByRole('button', { name: '조직 컬럼 보기' }).click();
    const columns = member.getByRole('table', { name: '조직 컬럼 대조' });
    await expect(columns).not.toContainText('형 미정');
  });

  expect(failures).toEqual([]);
  await memberContext.close();
});

test('키와 제약 · 인덱스를 만들고 고치고 휴지통에 옮기고 복원하면 수가 따라온다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  const failures = collectFailures(member);
  const ids = await load(member, memberContext, projectId);
  const base = `/projects/${projectId}/design/data`;
  await member.goto(`${base}?tab=tables`);
  await member
    .getByRole('table', { name: '테이블 표' })
    .getByRole('row')
    .filter({ has: member.getByRole('cell', { name: /^(논리 이름\s*)?계정$/ }) })
    .getByRole('link', { name: /^TBL-/ })
    .click();
  await expect(member.getByRole('heading', { name: /^TBL-\d+ 계정$/ })).toBeVisible();
  const detailUrl = member.url();
  const keys = member.getByRole('table', { name: '키 · 제약' });
  const indexes = member.getByRole('table', { name: '인덱스' });

  const addConstraint = async (name: string, kind: string, column?: RegExp, expr?: string) => {
    await member.getByRole('button', { name: '제약 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '제약 더하기' });
    await panel.getByLabel('이름', { exact: true }).fill(name);
    await panel.getByLabel(/^제약 종류/).selectOption(kind);
    if (expr) await panel.getByLabel(/^CHECK 식/).fill(expr);
    if (column) await panel.getByRole('checkbox', { name: column }).check();
    if (kind === 'CHECK') await shot(member, '데이터-설계-제약-패널');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel).toBeHidden();
    await expect(keys).toContainText(name);
  };
  const addIndex = async (name: string, columns: RegExp[], why: string) => {
    await member.getByRole('button', { name: '인덱스 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '인덱스 더하기' });
    await panel.getByLabel('이름', { exact: true }).fill(name);
    await panel.getByLabel(/^인덱스 목적/).selectOption('조회 성능');
    await panel.getByLabel(/^둔 까닭/).fill(why);
    for (const column of columns) await panel.getByRole('checkbox', { name: column }).check();
    if (columns.length > 1) await shot(member, '데이터-설계-인덱스-패널');
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel).toBeHidden();
    await expect(indexes).toContainText(name);
  };

  await test.step('기본 키 · 유일 키 · CHECK 하나씩과 인덱스 둘을 만든다', async () => {
    await addConstraint('pk_account', '기본 키', /^계정 ID/);
    await addConstraint('uq_account__email', '유일 키', /^메일/);
    await addConstraint('ck_account__email', 'CHECK', undefined, "email like '%@%'");
    await addIndex('ix_account__email', [/^메일/], '메일로 계정을 찾는다');
    await addIndex('ix_account__email_id', [/^메일/, /^계정 ID/], '메일 순 목록');
    await expect(indexes.getByRole('row', { name: /ix_account__email_id/ })).toContainText(
      '1. 메일 · 2. 계정 ID',
    );
  });

  await test.step('문서의 제약 정의서와 인덱스 정의서에 만든 것이 보인다', async () => {
    await member.goto(`${base}?tab=tables`);
    await member.getByRole('link', { name: '문서 보기 · 내보내기' }).click();
    await expect(member.getByRole('table', { name: '제약 정의서' })).toContainText('pk_account');
    await expect(member.getByRole('table', { name: '인덱스 정의서' }).getByRole('row')).toHaveCount(
      3,
    );
    await expect(
      member.getByRole('row').filter({ hasText: 'ix_account__email_id' }).first(),
    ).toContainText(/메일.*계정 ID/);
    await shot(member, '테이블-정의서-키와-인덱스');
    await member.goto(detailUrl);
  });

  await test.step('기본 키를 하나 더 만들면 패널에 까닭이 보이고 저장되지 않는다', async () => {
    await member.getByRole('button', { name: '제약 더하기' }).click();
    const panel = member.getByRole('complementary', { name: '제약 더하기' });
    await panel.getByLabel('이름', { exact: true }).fill('pk_account2');
    await panel.getByLabel(/^제약 종류/).selectOption('기본 키');
    await panel.getByRole('checkbox', { name: /^메일/ }).check();
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel).toContainText('기본 키가 이미 있습니다');
    await panel.getByRole('button', { name: '취소' }).click();
    await panel.getByRole('button', { name: '버리고 나가기' }).click();
    await expect(panel).toBeHidden();
  });

  await test.step('인덱스의 컬럼 순서를 고친다', async () => {
    await member.getByRole('button', { name: 'ix_account__email_id 편집' }).click();
    const panel = member.getByRole('complementary', { name: /^IDX-\d+ 편집$/ });
    await panel.getByRole('checkbox', { name: /^메일/ }).uncheck();
    await panel.getByRole('checkbox', { name: /^메일/ }).check();
    await panel.getByRole('button', { name: '저장' }).click();
    await expect(panel).toBeHidden();
    await expect(indexes.getByRole('row', { name: /ix_account__email_id/ })).toContainText(
      '1. 계정 ID · 2. 메일',
    );
    await shot(member, '데이터-설계-인덱스-제약');
  });

  await test.step('컬럼 · 제약 · 인덱스를 고친 것을 그 줄의 이력에서 본다', async () => {
    await member.getByRole('button', { name: '메일 편집' }).click();
    const column = member.getByRole('complementary', { name: '컬럼 메일 편집' });
    // 적는 동안에는 이력을 열지 않는다
    await expect(member.getByRole('button', { name: '메일 이력' })).toBeDisabled();
    await column.getByLabel('논리 자료형(도메인)').fill('메일 주소');
    await column.getByRole('button', { name: '저장' }).click();
    await expect(column).toBeHidden();
    await member.getByRole('button', { name: 'uq_account__email 편집' }).click();
    const constraint = member.getByRole('complementary', { name: /^[A-Z]+-\d+ 편집$/ });
    await constraint.getByRole('checkbox', { name: /^계정 ID/ }).check();
    await constraint.getByRole('button', { name: '저장' }).click();
    await expect(constraint).toBeHidden();

    for (const [button, title, changed, file] of [
      ['메일 이력', '컬럼 메일 이력', '메일 주소', '컬럼-이력'],
      ['uq_account__email 이력', '제약 uq_account__email 이력', '계정 ID', '제약-이력'],
      ['ix_account__email_id 이력', '인덱스 ix_account__email_id 이력', '계정 ID', '인덱스-이력'],
    ] as const) {
      await member.getByRole('button', { name: button, exact: true }).click();
      const opened = member.getByRole('region', { name: title });
      await expect(opened.getByRole('heading', { name: title })).toBeFocused();
      const compare = opened.getByRole('region', { name: '두 버전 비교' });
      await expect(compare.getByRole('table').first()).toContainText(changed);
      await expect(compare.getByRole('status')).not.toHaveText('달라진 것 없음');
      await opened.scrollIntoViewIfNeeded();
      await shot(member, `데이터-설계-${file}`);
      expect(await unnamed(member)).toEqual([]);
    }
    // 이력 틀의 나머지 종류도 줄 기록으로 답한다
    const lineFrame = member.getByRole('region', { name: '인덱스 ix_account__email_id 이력' });
    await lineFrame.getByRole('tab', { name: '모두' }).click();
    await expect(lineFrame.getByRole('table', { name: '이력 줄기' })).toContainText('버전 2');
    await lineFrame.getByRole('tab', { name: '감사' }).click();
    await expect(lineFrame.getByRole('tab', { name: '감사' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(lineFrame.getByText('불러오는 중')).toHaveCount(0);
    await shot(member, '데이터-설계-인덱스-이력-감사');
    // 한 번에 한 줄 — 앞서 연 것은 닫혔다
    await expect(member.getByRole('region', { name: '컬럼 메일 이력' })).toBeHidden();
    await member.setViewportSize({ width: 390, height: 844 });
    expect(
      await member.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await member.getByRole('button', { name: '메일 이력' }).scrollIntoViewIfNeeded();
    await shot(member, '데이터-설계-줄-이력-휴대폰');
    await member.setViewportSize({ width: 1440, height: 900 });
    await member.getByRole('button', { name: '이력 닫기' }).click();
    await expect(member.getByRole('button', { name: 'ix_account__email_id 이력' })).toBeFocused();
    await member.getByRole('tab', { name: '이력' }).click();
    await expect(member.getByText('본문의 각 줄의 이력에서 봅니다')).toBeVisible();
    await member.goto(detailUrl);
  });

  await test.step('휴지통에 옮기고 복원하면 본문과 현황의 수가 따라온다', async () => {
    await member.getByRole('button', { name: 'ix_account__email 삭제', exact: true }).click();
    await moveToTrash(member);
    await expect(member.getByRole('heading', { name: '인덱스 1' })).toBeVisible();
    await member.getByRole('button', { name: 'pk_account 삭제', exact: true }).click();
    await moveToTrash(member);
    await expect(keys).not.toContainText('pk_account');
    await member.goto(`${base}?tab=overview`);
    const size = member.getByRole('region', { name: '규모' });
    await expect(size).toContainText(/2\s*키 · 제약/);
    await expect(size).toContainText(/1\s*인덱스/);
    await restore(member, base, '키 · 제약', /pk_account/);
    await restore(member, base, '인덱스', /ix_account__email/);
    await member.goto(`${base}?tab=overview`);
    await expect(size).toContainText(/3\s*키 · 제약/);
    await expect(size).toContainText(/2\s*인덱스/);
    await member.goto(detailUrl);
    await expect(keys).toContainText('pk_account');
    await expect(indexes).toContainText('ix_account__email');
  });

  expect(failures.filter((failure) => !failure.startsWith('422 '))).toEqual([]);
  await memberContext.close();
});

/** 기록 한 건을 패스키로 승인한다 — 그 창의 가상 인증기로 서명해 승인 기록을 남긴다(데이터 설계 화면에는 승인 단추가 없다) */
async function approveRecord(page: Page, projectId: string, recordId: string, version: number) {
  const status = await page.evaluate(
    async ({ projectId, recordId, version }) => {
      const xsrf = decodeURIComponent(
        document.cookie
          .split('; ')
          .find((part) => part.startsWith('XSRF-TOKEN='))
          ?.slice('XSRF-TOKEN='.length) ?? '',
      );
      const post = (url: string, body: unknown) =>
        fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
            'X-XSRF-TOKEN': xsrf,
          },
          body: JSON.stringify(body),
        });
      const bytes = (text: string) => {
        const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
        const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
        return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer;
      };
      const text = (buffer: ArrayBuffer) =>
        btoa(String.fromCharCode(...new Uint8Array(buffer)))
          .replaceAll('+', '-')
          .replaceAll('/', '_')
          .replaceAll('=', '');
      const opened = await post('/api/v1/approval-challenges', {
        target_kind: '기록(종류 무관)',
        target_id: recordId,
        target_version: version,
        project_id: projectId,
      });
      if (opened.status !== 201) return `도전값 ${opened.status} ${await opened.text()}`;
      const challenge = await opened.json();
      const options = challenge.public_key;
      const credential = (await navigator.credentials.get({
        publicKey: {
          challenge: bytes(options.challenge),
          rpId: options.rpId,
          timeout: options.timeout,
          userVerification: options.userVerification,
          allowCredentials: options.allowCredentials?.map((item: { type: string; id: string }) => ({
            type: item.type,
            id: bytes(item.id),
          })),
        },
      })) as PublicKeyCredential;
      const response = credential.response as AuthenticatorAssertionResponse;
      const approved = await post('/api/v1/approvals', {
        challenge_id: challenge.id,
        credential: {
          id: credential.id,
          rawId: text(credential.rawId),
          type: 'public-key',
          response: {
            clientDataJSON: text(response.clientDataJSON),
            authenticatorData: text(response.authenticatorData),
            signature: text(response.signature),
            userHandle: response.userHandle ? text(response.userHandle) : undefined,
          },
          clientExtensionResults: {},
        },
      });
      return approved.status === 201 ? 'ok' : `승인 ${approved.status} ${await approved.text()}`;
    },
    { projectId, recordId, version },
  );
  expect(status).toBe('ok');
}

test('승인된 테이블을 변경 요청으로 고친다 — 테이블 칸과 컬럼을 한 건에 담아 올리고, 승인되면 새 버전이 된다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(300_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  const failures = collectFailures(member);
  const ids = await load(member, memberContext, projectId);
  const base = `/projects/${projectId}/design/data`;
  const detail = `${base}/tables/${ids.account}`;
  const columns = (
    await (await member.request.get(`/api/v1/records/${ids.account}/table-detail`)).json()
  ).columns as { id: string; title?: string }[];
  const idColumn = columns.find((column) => column.title === '계정 ID')!;
  const reason = '물리 이름과 키 컬럼 형을 DB에 맞춤';
  let changePath = '';

  await test.step('소유자가 테이블 하나와 컬럼 하나를 승인한다(메일 컬럼은 초안으로 둔다)', async () => {
    await page.goto(`/projects/${projectId}`);
    await approveRecord(page, projectId, ids.account, 1);
    await approveRecord(page, projectId, idColumn.id, 1);
  });

  await test.step('승인본 머리에는 편집 대신 [변경 요청으로 올리기]가 있고, 승인본 컬럼은 바로 고치지 않는다', async () => {
    await member.goto(detail);
    await expect(member.getByRole('heading', { name: /^TBL-\d+ 계정$/ })).toBeVisible();
    await expect(member.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
    await expect(member.getByRole('button', { name: '삭제', exact: true })).toHaveCount(0);
    await expect(member.getByRole('button', { name: '변경 요청으로 올리기' })).toBeVisible();
    const table = member.getByRole('table', { name: '컬럼 표' });
    await expect(table.getByRole('button', { name: '계정 ID 편집' })).toHaveCount(0);
    await expect(table.getByRole('button', { name: '계정 ID 삭제' })).toHaveCount(0);
    await expect(table.getByRole('button', { name: '메일 삭제' })).toBeVisible();
    await expect(table).toContainText('테이블의 변경 요청으로 고칩니다');
    await expect(table.getByRole('button', { name: '메일 편집' })).toBeVisible();
    await shot(member, '승인본-머리-변경-요청');
  });

  await test.step('테이블 칸과 승인본 컬럼을 담고 까닭을 적어 변경 요청 한 건으로 올린다', async () => {
    await member.getByRole('button', { name: '변경 요청으로 올리기' }).click();
    const tablePanel = member.getByRole('complementary', { name: /^TBL-\d+ 변경 요청에 담기$/ });
    await expect(tablePanel.getByLabel(/^설명/)).toHaveCount(0);
    await tablePanel.getByLabel(/^물리 이름/).fill('accounts');
    await tablePanel.getByRole('button', { name: '바뀌는 것에 담기' }).click();
    await expect(tablePanel).toBeHidden();
    await member.getByRole('button', { name: '계정 ID 편집' }).click();
    const columnPanel = member.getByRole('complementary', {
      name: '컬럼 계정 ID 변경 요청에 담기',
    });
    await columnPanel.getByLabel(/^물리 데이터 타입/).fill('uuid');
    await shot(member, '변경-요청-편집-컬럼');
    await columnPanel.getByRole('button', { name: '바뀌는 것에 담기' }).click();
    const panel = member.getByRole('complementary', { name: '변경 요청으로 올리기' });
    const rows = panel.getByRole('table', { name: '바뀌는 것' });
    await expect(rows).toContainText('accounts');
    await expect(rows).toContainText('uuid');
    await expect(panel).toContainText('기록 2개 · 칸 2개가 변경 요청 한 건에 담깁니다');
    await panel.getByLabel(/^올리는 까닭/).fill(reason);
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '변경-요청-올리기-전-확인');
    const sent = member.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/api/v1/projects/${projectId}/change-requests`,
    );
    await panel.getByRole('button', { name: '올리기' }).click();
    const response = await sent;
    expect(response.status(), await response.text()).toBe(201);
    const body = response.request().postDataJSON();
    expect(body.targets).toEqual([
      {
        target_id: ids.account,
        seen_ver: 1,
        changes: [{ path: { field: 'tbl.pname' }, new_value: 'accounts' }],
      },
      {
        target_id: idColumn.id,
        seen_ver: 1,
        changes: [{ path: { field: 'col.ptype' }, new_value: 'uuid' }],
      },
    ]);
    expect(body.reason).toBe(reason);
    changePath = `/projects/${projectId}/changes/${(await response.json()).id}`;
    await expect(member.getByText('변경 요청으로 올렸습니다')).toBeVisible();
    await expect(member.getByRole('link', { name: '변경 요청 보기' })).toHaveAttribute(
      'href',
      changePath,
    );
    // 승인되기 전에는 승인본 그대로
    await expect(member.getByRole('table', { name: '컬럼 표' })).not.toContainText('uuid');
    await member.getByRole('tab', { name: '이력' }).click();
    await expect(member.getByRole('table', { name: '지금 열린 것' })).toContainText(reason);
    await shot(member, '변경-요청-올린-뒤-이력');
  });

  await test.step('같은 승인본에서 다른 바뀜을 담아 둔 사이 첫 요청이 반영된다', async () => {
    await member.getByRole('tab', { name: '본문' }).click();
    await member.getByRole('button', { name: '변경 요청으로 올리기' }).click();
    const tablePanel = member.getByRole('complementary', { name: /^TBL-\d+ 변경 요청에 담기$/ });
    await tablePanel.getByLabel(/^스키마/).fill('auth');
    await tablePanel.getByRole('button', { name: '바뀌는 것에 담기' }).click();

    await page.goto(changePath);
    await expect(page.getByRole('table', { name: '바뀌는 것 비교' })).toBeVisible();
    // 승인하는 사람은 두 대상(테이블 · 컬럼)의 비교를 모두 본다
    const targets = page.getByRole('table', { name: '대상 기록' });
    await expect(targets.getByRole('button', { name: '이 기록의 비교 보기' })).toHaveCount(2);
    await targets.getByRole('button', { name: '이 기록의 비교 보기' }).nth(1).click();
    await expect(page.getByText(/아직 보지 않은 대상 기록/)).toHaveCount(0);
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
    const result = await applied;
    expect(result.status(), await result.text()).toBe(200);
    await expect(page.getByText(/^승인했습니다/)).toBeVisible();
  });

  await test.step('본 버전이 낡은 요청은 거부되고, 새로 불러오면 승인된 새 버전이 보인다', async () => {
    const panel = member.getByRole('complementary', { name: '변경 요청으로 올리기' });
    await panel.getByRole('button', { name: '올리기' }).click();
    await expect(panel.getByRole('alert')).toContainText(
      '그 사이 다른 사람이 이 테이블이나 컬럼을 고쳤습니다',
    );
    await shot(member, '변경-요청-본-버전-낡음');
    await panel.getByRole('button', { name: '그만두기' }).click();
    await member
      .getByRole('group', { name: '담은 바뀜을 버릴까요' })
      .getByRole('button', { name: '버리기' })
      .click();
    await member.reload();
    await expect(member.getByRole('table', { name: '컬럼 표' })).toContainText('uuid');
    await expect(member.getByText('버전 2', { exact: false }).first()).toBeVisible();
    const table = await (await member.request.get(`/api/v1/records/${ids.account}`)).json();
    expect(table.version).toBe(2);
    expect(table.field_values['tbl.pname']).toBe('accounts');
    const column = await (await member.request.get(`/api/v1/records/${idColumn.id}`)).json();
    expect(column.version).toBe(2);
    expect(column.field_values['col.ptype']).toBe('uuid');
  });

  await test.step('데이터 설계를 쓸 수 없는 계정에는 단추가 없다', async () => {
    const viewerAccount = await issueMember(
      page,
      `${tag}-v`,
      '조회자',
      `데이터 설계 ${tag.slice(-6)}`,
    );
    const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const viewer = await viewerContext.newPage();
    await addVirtualAuthenticator(viewerContext, viewer);
    await activateMember(viewer, viewerAccount, { standInForCheck: false });
    await viewer.goto(detail);
    await expect(viewer.getByRole('heading', { name: /^TBL-\d+ 계정$/ })).toBeVisible();
    await expect(viewer.getByRole('button', { name: '변경 요청으로 올리기' })).toHaveCount(0);
    await expect(viewer.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
    await viewerContext.close();
  });

  expect(failures.filter((failure) => !failure.startsWith('409 '))).toEqual([]);
  await memberContext.close();
});

test('[0048 5-1] 저장 위치가 있는 테이블과 없는 테이블이 섞이면 세 화면이 실린 값을 보인다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  const { member, memberContext, projectId } = await memberProject(page, context, browser, tag);
  const failures = collectFailures(member);
  const base = `/projects/${projectId}/design/data`;
  const [db, org, account, log] = [uuid7(), uuid7(), uuid7(), uuid7()];
  const table = (id: string, name: string, store?: string) => ({
    op: '만들기',
    client_key: id,
    record_id: id,
    kind: '테이블',
    title: name,
    field_values: {
      'tbl.lname': name,
      'tbl.type': '기본',
      'tbl.view': '둘 다',
      ...(store ? { 'tbl.store': store } : {}),
    },
  });
  await write(member.request, memberContext, `/api/v1/projects/${projectId}/records:batch`, {
    mode: '전부 아니면 없음',
    items: [
      {
        op: '만들기',
        client_key: db,
        record_id: db,
        kind: '아키텍처 요소',
        title: '주 DB',
        field_values: {
          'ael.kind': '배포 노드',
          'ael.phase': '목표',
          'ael.env': '운영',
          'ael.tech': 'PostgreSQL 18',
        },
      },
    ],
  });
  // 한 요청의 건은 모두 같은 쓰기 행위여야 한다 — 아키텍처 쓰기와 데이터 설계 쓰기를 요청 둘로 나눈다
  await write(member.request, memberContext, `/api/v1/projects/${projectId}/records:batch`, {
    mode: '전부 아니면 없음',
    items: [table(org, '조직', db), table(account, '구성원 계정', db), table(log, '접속 기록')],
  });

  await test.step('테이블 정의서 — 저장 위치마다 한 줄, 빈 테이블은 끝에 미정 한 줄', async () => {
    await member.goto(`${base}?tab=tables`);
    const band = member.locator('[data-design-id="PG-DSN-21:t-db"]');
    await expect(band).toContainText('주 DB — 테이블 2');
    await expect(band).toContainText('저장 위치 미정 — 테이블 1');
  });

  await test.step('관계 모델 머리 — 저장 위치의 이름과 테이블 수, 미정 수', async () => {
    await member.goto(`${base}?tab=erd`);
    await expect(member.locator('[data-design-id="PG-DSN-20:store"]')).toHaveText(
      '저장 위치 주 DB 2 · 미정 1',
    );
  });

  await test.step('테이블 상세 — 저장 위치는 그 기록의 이름, 없으면 미정', async () => {
    await member.goto(`${base}/tables/${org}`);
    await expect(member.locator('[data-design-id="PG-DSN-22-T1:f-store"]')).toContainText('주 DB');
    await member.goto(`${base}/tables/${log}`);
    await expect(member.locator('[data-design-id="PG-DSN-22-T1:f-store"]')).toContainText('미정');
  });

  expect(failures).toEqual([]);
  await memberContext.close();
});
