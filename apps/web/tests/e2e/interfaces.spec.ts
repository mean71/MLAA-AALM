import { expect, test, type Page } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  issueMember,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 인터페이스 설계 자료(오류 코드 · 조회 정의 · API · API 칸)를 일괄 쓰기로 싣고(사람이 화면에서 쓰는 것과 같은 쓰기 길),
// 메뉴에서 인터페이스 설계로 가서 → 경로를 찾아 → 줄을 펼쳐 요청 · 응답 칸과 오류 코드를 보고 → 이어진 조회 정의로 건너가고 →
// 문서로 본다. 같은 일을 키보드만으로 한 번 더 한다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

/** 시각이 앞에 든 기록 ID(v7) — 일괄 쓰기의 새 기록 ID는 화면이 정한다 */
function uuid7(): string {
  const hex = Date.now().toString(16).padStart(12, '0');
  const random = crypto.randomUUID().replace(/-/g, '');
  const variant = ((parseInt(random.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return (
    hex.slice(0, 8) +
    '-' +
    hex.slice(8, 12) +
    '-7' +
    random.slice(13, 16) +
    '-' +
    variant +
    random.slice(17, 20) +
    '-' +
    random.slice(20, 32)
  );
}

/** 그 창의 로그인 세션으로 쓰기 요청을 보낸다 — 위조 방지 값과 요청 번호를 붙인다 */
async function send(page: Page, path: string, body: unknown): Promise<number> {
  return page.evaluate(
    async ({ url, payload }) => {
      const xsrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? '';
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          'X-XSRF-TOKEN': decodeURIComponent(xsrf),
        },
        body: JSON.stringify(payload),
      });
      return response.status;
    },
    { url: path, payload: body },
  );
}

test('인터페이스를 찾아 펼쳐 칸을 읽고, 이어진 조회 정의로 건너가고, 문서로 본다', async ({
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
  await member.getByLabel('프로젝트 이름').fill(`인터페이스 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await expect(member).toHaveURL(/\/projects\/[^/]+\/requirements$/);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;

  const ids = {
    error: uuid7(),
    query: uuid7(),
    list: uuid7(),
    create: uuid7(),
  };
  await test.step('인터페이스 설계 자료를 일괄 쓰기로 싣는다', async () => {
    const create = (key: string, id: string, kind: string, title: string, values: object) => ({
      op: '만들기',
      client_key: key,
      record_id: id,
      kind,
      title,
      field_values: values,
    });
    const field = (key: string, loc: string, name: string, extra: object = {}) =>
      create(key, uuid7(), 'API 칸', name, {
        'apf.api': ids.list,
        'apf.loc': loc,
        'apf.name': name,
        'apf.type': '글자',
        'apf.required': loc === '경로',
        ...extra,
      });
    const status = await send(member, `/api/v1/projects/${projectId}/records:batch`, {
      mode: '전부 아니면 없음',
      items: [
        create('e1', ids.error, '오류 코드', 'not_visible', {
          'erc.code': 'not_visible',
          'erc.http': '404',
          'erc.message': '찾을 수 없습니다',
        }),
        create('q1', ids.query, '조회 정의', '기록 목록 — 보기 권한이 있는 사람', {
          'qry.purpose': '기록 목록 — 보기 권한이 있는 사람',
          'qry.scope': '보기 권한이 있는 기록만',
        }),
        create('a1', ids.list, 'API', '기록 목록', {
          'api.method': 'GET',
          'api.path': '/api/v1/projects/{project_id}/records',
          'api.tag': '기록 엔진',
          'api.perm': 'P-VIEW-CONTENT',
          ape_lines: [{ 'ape.err': ids.error }],
        }),
        create('a2', ids.create, 'API', '기록 만들기', {
          'api.method': 'POST',
          'api.path': '/api/v1/projects/{project_id}/records',
          'api.tag': '기록 엔진',
        }),
        field('f1', '경로', 'project_id'),
        field('f2', '질의', 'q'),
        field('f3', '응답 본문', 'items', { 'apf.status': '200' }),
      ],
    });
    expect(status).toBe(201);
    expect(
      await send(member, '/api/v1/trace-links', {
        from_id: ids.list,
        to_id: ids.query,
        to_ver: 1,
        kind: '관련',
      }),
    ).toBe(201);
  });

  await test.step('메뉴에서 인터페이스 설계로 가서 현황과 경로 표를 본다', async () => {
    await member.getByRole('link', { name: '인터페이스 설계' }).click();
    await expect(member).toHaveURL(/\/design\/interfaces$/);
    await expect(member.getByRole('heading', { name: '인터페이스 설계', level: 1 })).toBeVisible();
    const strip = member.getByRole('region', { name: '현황' });
    await expect(strip.getByText('HTTP 경로')).toBeVisible();
    await expect(member.getByRole('region', { name: '모듈 분포' })).toContainText('모듈 미정 2');
    const table = member.getByRole('table', { name: '경로 표' });
    await expect(table.getByRole('row', { name: /^기록 엔진/ })).toBeVisible();
    await expect(table.getByText('짝 없음')).toHaveCount(1);
    await shot(member, 'interfaces-paths');
  });

  await test.step('경로를 찾아 펼쳐 요청 · 응답 칸과 오류 코드를 본다', async () => {
    await member.getByLabel('검색어').fill('기록 목록');
    const table = member.getByRole('table', { name: '경로 표' });
    await expect(table.getByRole('button', { name: /펼치기$/ })).toHaveCount(1);
    await table.getByRole('button', { name: /GET .* 펼치기$/ }).click();
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 목록$/ });
    await expect(detail.getByRole('heading', { level: 3 })).toBeFocused();
    await expect(detail.getByRole('table', { name: '요청 칸 표' })).toContainText('project_id');
    await expect(detail.getByRole('table', { name: '응답 칸 표 — 200' })).toContainText('items');
    await expect(detail.getByRole('table', { name: '오류 코드 표' })).toContainText('not_visible');
    await expect(detail.getByText('원천 없음').first()).toBeVisible();
    await shot(member, 'interfaces-open');
  });

  await test.step('추적 링크 탭에서 이어진 조회 정의로 건너간다', async () => {
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 목록$/ });
    await detail.getByRole('tab', { name: '추적 링크' }).click();
    const up = detail.getByRole('table', { name: '위쪽 표' });
    await expect(up).toContainText('조회 정의');
    await up.getByRole('link', { name: /^QRY-\d+/ }).click();
    await expect(member).toHaveURL(/view=ops/);
    const ops = member.getByRole('table', { name: '연산 표' });
    await expect(ops.getByText('보기 권한이 있는 기록만')).toBeVisible();
    await expect(ops.getByRole('button', { name: '경로 열기' })).toBeVisible();
  });

  await test.step('오류 코드 탭과 문서 탭', async () => {
    await member.getByRole('tab', { name: '오류 코드' }).click();
    const errors = member.getByRole('table', { name: '오류 코드 모아 보기' });
    await expect(errors.getByRole('row', { name: /not_visible/ })).toContainText('1');
    await member.getByRole('tab', { name: '문서' }).click();
    const paper = member.getByRole('article', { name: '인터페이스 정의서' });
    await expect(paper.getByRole('heading', { name: '인터페이스 정의서' })).toBeVisible();
    await expect(paper.getByRole('table', { name: '기록 엔진 인터페이스' })).toContainText(
      '/api/v1/projects/{project_id}/records',
    );
    await expect(paper.getByText('해당 없음 — 적힌 외부 연계 없음')).toBeVisible();
    await shot(member, 'interfaces-document');
  });

  await test.step('키보드만으로 — 제공 탭으로 돌아가 경로를 펼치고 접는다', async () => {
    await member.goto(
      `/projects/${projectId}/design/interfaces?q=${encodeURIComponent('기록 만들기')}`,
    );
    const table = member.getByRole('table', { name: '경로 표' });
    const open = table.getByRole('button', { name: /POST .* 펼치기$/ });
    await open.focus();
    await member.keyboard.press('Enter');
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 만들기$/ });
    await expect(detail.getByRole('heading', { level: 3 })).toBeFocused();
    await expect(detail.getByText('오류 코드 없는 API')).toBeVisible();
    await detail.getByRole('button', { name: '접기' }).focus();
    await member.keyboard.press('Enter');
    await expect(table.getByRole('button', { name: /POST .* 펼치기$/ })).toBeFocused();
  });

  // 가입 · 활성화 단계의 로그인 확인(401)과 시험 DB의 빈 약관(404)은 이 흐름의 대상이 아니다
  expect(failures.filter((line) => /\/api\/v1\/(projects|records|trace-links)/.test(line))).toEqual(
    [],
  );
  await memberContext.close();
});
