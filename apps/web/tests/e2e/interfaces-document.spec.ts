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

// 진짜 서버로 도는 줄 — 인터페이스 정의서(문서 보기)를 받는 사람의 눈으로 읽는다.
// 인터페이스 · 칸 · 오류 코드 · 외부 연계 · 전문 항목을 일괄 쓰기로 싣고(사람이 화면에서 쓰는 것과 같은 쓰기 길) →
// 문서 탭에서 API 줄을 펼쳐 요청 · 응답 칸과 오류 코드를 읽고 → 묶음 없는 인터페이스 절을 펼치고 →
// 외부 연계 절과 전문 항목 표를 읽는다. 문서를 열 때 API 상세를 한꺼번에 부르지 않는지(펼친 줄만 읽는지)도 센다.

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
  const result = await page.evaluate(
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
      return { status: response.status, text: response.ok ? '' : await response.text() };
    },
    { url: path, payload: body },
  );
  // 거부되면 까닭을 시험 기록에 남긴다
  if (result.text) console.log(result.status, result.text);
  return result.status;
}

test('인터페이스 정의서에서 API마다 요청 · 응답 칸과 오류 코드, 묶음 없는 인터페이스, 외부 연계의 전문 항목을 읽는다', async ({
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
  await member.getByLabel('프로젝트 이름').fill(`정의서 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;

  const ids = {
    error: uuid7(),
    list: uuid7(),
    empty: uuid7(),
    loose: uuid7(),
    table: uuid7(),
    column: uuid7(),
    partner: uuid7(),
    external: uuid7(),
  };
  await test.step('인터페이스 · 외부 연계 자료를 일괄 쓰기로 싣는다', async () => {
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
    const message = (key: string, order: number, name: string, extra: object) =>
      create(key, uuid7(), '전문 항목', name, {
        'exf.ext': ids.external,
        'exf.order': order,
        'exf.name': name,
        'exf.type': '글자',
        'exf.required': order === 1,
        ...extra,
      });
    // 한 번의 일괄 쓰기에는 같은 쓰기 행위만 — 아키텍처 · 데이터 설계 · 인터페이스를 따로 싣는다
    const batch = (items: object[]) =>
      send(member, `/api/v1/projects/${projectId}/records:batch`, {
        mode: '전부 아니면 없음',
        items,
      });
    expect(
      await batch([
        create('p1', ids.partner, '아키텍처 요소', '메일 발송 서비스', {
          'ael.kind': '바깥 시스템',
          'ael.phase': '현행',
        }),
      ]),
    ).toBe(201);
    expect(
      await batch([
        create('t1', ids.table, '테이블', '받는 사람', {
          'tbl.lname': '받는 사람',
          'tbl.type': '기본',
          'tbl.view': '둘 다',
        }),
        create('c1', ids.column, '컬럼', '메일 주소', {
          'col.table': ids.table,
          'col.order': 1,
          'col.lname': '메일 주소',
          'col.notnull': true,
          'col.pii': true,
          'col.enc': false,
          'col.view': '둘 다',
        }),
      ]),
    ).toBe(201);
    const status = await batch([
      create('e1', ids.error, '오류 코드', 'not_visible', {
        'erc.code': 'not_visible',
        'erc.http': '404',
        'erc.message': '찾을 수 없습니다',
      }),
      create('a1', ids.list, 'API', '기록 목록', {
        'api.method': 'GET',
        'api.path': '/api/v1/projects/{project_id}/records',
        'api.tag': '기록 엔진',
        'api.summary': '보기 권한이 있는 기록을 쪽마다 돌려준다',
        'api.perm': 'P-VIEW-CONTENT',
        'api.paging': '쪽 번호 · 쪽 크기 50, 상한 100',
        ape_lines: [{ 'ape.err': ids.error }],
      }),
      create('a2', ids.empty, 'API', '기록 지우기', {
        'api.method': 'DELETE',
        'api.path': '/api/v1/records/{record_id}',
        'api.tag': '기록 엔진',
      }),
      create('a3', ids.loose, 'API', '상태 확인', {
        'api.method': 'GET',
        'api.path': '/api/v1/health',
      }),
      field('f1', '경로', 'project_id', { 'apf.fmt': 'uuid', 'apf.example': '0193a1b2-…' }),
      field('f2', '질의', 'q'),
      field('f3', '응답 본문', 'items', {
        'apf.status': '200',
        'apf.calc_rule': '보기 권한이 있는 기록만 번호 차례로',
      }),
      create('x1', ids.external, '외부 연계', '가입 인증 메일 보내기', {
        'ext.partner': ids.partner,
        'ext.dir': '보냄',
        'ext.method': 'API',
        'ext.proto': 'HTTPS',
        'ext.error': '세 번 다시 보내고 운영 알림',
      }),
      message('m2', 2, '제목', { 'exf.len': '200' }),
      message('m1', 1, '받는 주소', { 'exf.len': '320', 'exf.ours': ids.column }),
    ]);
    expect(status).toBe(201);
  });

  // 문서를 열 때 API 상세(인터페이스 하나)를 몇 번 부르는지 센다 — 펼친 줄만 읽어야 한다
  const detailReads: string[] = [];
  member.on('request', (request) => {
    if (request.method() === 'GET' && /\/api\/v1\/records\/[^/]+\/interface$/.test(request.url()))
      detailReads.push(request.url());
  });

  const paper = member.getByRole('article', { name: '인터페이스 정의서' });
  await test.step('문서 탭을 연다 — 첫 묶음 절만 실리고 API 상세는 아직 읽지 않는다', async () => {
    await member.goto(`/projects/${projectId}/design/interfaces`);
    await member.getByRole('tab', { name: '문서' }).click();
    const tagTable = paper.getByRole('table', { name: '기록 엔진 인터페이스' });
    await expect(tagTable).toContainText('/api/v1/projects/{project_id}/records');
    await expect(paper.getByText('3.2 묶음 없음')).toBeVisible();
    await expect(paper.getByText('연계 1건')).toBeVisible();
    expect(detailReads).toEqual([]);
  });

  await test.step('API 줄을 펼쳐 요청 · 응답 칸과 오류 코드를 읽는다', async () => {
    const tagTable = paper.getByRole('table', { name: '기록 엔진 인터페이스' });
    await tagTable.getByRole('button', { name: /기록 목록 상세 펼치기$/ }).click();
    const detail = paper.getByRole('group', { name: /기록 목록 상세$/ });
    await expect(detail.getByRole('table', { name: /기록 목록 요약$/ })).toContainText(
      '보기 권한이 있는 기록을 쪽마다 돌려준다',
    );
    await expect(detail.getByRole('table', { name: /기록 목록 요약$/ })).toContainText(
      '쪽 번호 · 쪽 크기 50, 상한 100',
    );
    const request = detail.getByRole('table', { name: /기록 목록 요청 칸$/ });
    await expect(request.getByRole('row', { name: /project_id/ })).toContainText('uuid');
    await expect(request.getByRole('row', { name: /^질의 q/ })).toContainText('미정');
    await expect(detail.getByRole('table', { name: /기록 목록 응답 칸 — 200$/ })).toContainText(
      '보기 권한이 있는 기록만 번호 차례로',
    );
    await expect(detail.getByRole('table', { name: /기록 목록 오류 코드$/ })).toContainText(
      'not_visible',
    );
    expect(detailReads).toHaveLength(1);
    await shot(member, 'interfaces-document-api');
  });

  await test.step('칸이 없는 API는 빈 절의 글을 보이고, 키보드로 펼치고 접는다', async () => {
    const tagTable = paper.getByRole('table', { name: '기록 엔진 인터페이스' });
    const open = tagTable.getByRole('button', { name: /기록 지우기 상세 펼치기$/ });
    await open.focus();
    await member.keyboard.press('Enter');
    const detail = paper.getByRole('group', { name: /기록 지우기 상세$/ });
    await expect(detail.getByText('요청 칸 없음')).toBeVisible();
    await expect(detail.getByText('응답 칸 없음')).toBeVisible();
    await expect(detail.getByText('적힌 오류 코드 없음')).toBeVisible();
    await expect(detail.getByRole('table', { name: /기록 지우기 요약$/ })).toContainText('미정');
    const close = tagTable.getByRole('button', { name: /기록 지우기 상세 접기$/ });
    await expect(close).toBeFocused();
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await member.keyboard.press('Enter');
    await expect(detail).toHaveCount(0);
  });

  await test.step('묶음 없는 인터페이스 절을 펼쳐 읽는다', async () => {
    await paper.getByText('3.2 묶음 없음').click();
    const loose = paper.getByRole('table', { name: '묶음 없음 인터페이스' });
    await expect(loose).toContainText('/api/v1/health');
    await expect(loose.getByRole('row')).toHaveCount(2);
  });

  await test.step('외부 연계 절을 펼쳐 연계 표와 전문 항목 표를 읽는다', async () => {
    await paper.getByText('연계 1건').click();
    const externals = paper.getByRole('table', { name: '외부 연계 표' });
    const row = externals.getByRole('row', { name: /가입 인증 메일 보내기/ });
    for (const value of ['메일 발송 서비스', '보냄', 'API', 'HTTPS', '미정', '세 번 다시 보내고'])
      await expect(row).toContainText(value);
    await paper.getByText(/^4\.2\.1 가입 인증 메일 보내기/).click();
    const fields = paper.getByRole('table', { name: '가입 인증 메일 보내기 전문 항목' });
    await expect(fields.getByRole('row').nth(1)).toContainText('받는 주소');
    await expect(fields.getByRole('row').nth(1)).toContainText('메일 주소');
    await expect(fields.getByRole('row').nth(1)).toContainText('예');
    await expect(fields.getByRole('row').nth(2)).toContainText('제목');
    await expect(fields.getByRole('row').nth(2)).toContainText('미정');
    expect(detailReads).toHaveLength(2);
    await shot(member, 'interfaces-document-external');
  });

  // 가입 · 활성화 단계의 로그인 확인(401)과 시험 DB의 빈 약관(404)은 이 흐름의 대상이 아니다
  expect(failures.filter((line) => /\/api\/v1\/(projects|records|trace-links)/.test(line))).toEqual(
    [],
  );
  await memberContext.close();
});
