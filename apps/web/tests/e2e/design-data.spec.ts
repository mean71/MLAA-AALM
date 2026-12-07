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
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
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
    await expect(
      member.getByRole('table', { name: '주제 영역마다의 진행 — 세로 주제 영역, 가로 상태' }),
    ).toContainText('그룹·계정');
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
    await map.getByRole('button', { name: /^그룹·계정 — 테이블 2/ }).click();
    await expect(member.getByRole('table', { name: '그룹·계정 영역의 관계 표' })).toContainText(
      '조직이 기록을 가진다',
    );
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '관계-모델');
    // 연 영역을 그림으로 — 상자 · 선 수를 읽어 주고, 상자를 고르면 옆 패널에 관계가 보인다
    await member.getByRole('button', { name: '연 영역을 그림으로 보기' }).click();
    const figure = member.getByRole('group', { name: /^그룹·계정 ERD — 상자 \d+ · 선 \d+$/ });
    await expect(figure).toBeVisible();
    await figure.getByRole('button', { name: /^조직 — 테이블/ }).click();
    await expect(member.getByRole('complementary', { name: '고른 테이블' })).toContainText(
      '그림의 관계',
    );
    await member.getByRole('button', { name: '전체', exact: true }).click();
    await expect(figure).toContainText('컬럼 2');
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '관계-그림');
  });

  await test.step('무결성 탭에서 강제 위치로 거른다', async () => {
    await member.getByRole('link', { name: '무결성 규칙 · 강제 위치' }).click();
    await expect(member.getByRole('tab', { name: '사용자 정의 무결성 1' })).toBeVisible();
    await member.getByRole('tab', { name: '도메인 무결성 1' }).click();
    await expect(member.getByRole('table', { name: '규칙 표' })).toContainText('DB 제약 + 서비스');
    expect(await unnamed(member)).toEqual([]);
    await shot(member, '무결성');
  });

  await test.step('문서로 본다 — 테이블 목록과 주제 영역마다 컬럼 정의', async () => {
    await member.getByRole('link', { name: '문서 보기 · 내보내기' }).click();
    await expect(member.getByRole('heading', { name: '테이블 목록 (4)' })).toBeVisible();
    await expect(member.getByRole('heading', { name: '그룹·계정 — 컬럼 정의 (4)' })).toBeVisible();
    await shot(member, '테이블-정의서-문서');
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
