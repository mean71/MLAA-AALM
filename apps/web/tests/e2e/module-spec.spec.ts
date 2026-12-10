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

// 진짜 서버로 도는 줄 — 모듈과 그것을 가리키는 기록(앱 · 틀 · 계층 · 허용 의존 · API · 오류 코드 · 프로그램 · 테이블 · 다룸 링크)을
// 만들고 → 모듈 명세 탭에서 카드가 계산 표를 보이는 것 → 책임 · 명세 글을 고쳐 저장 → 저장 충돌 → 다시 적용 →
// 휴지통 단추가 없음 → 쓰기 권한이 없는 계정에는 편집 단추가 없는 것까지.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

/** 로그인한 계정의 쓰기 — 화면과 같은 연산(CSRF 머리 · 요청 ID) */
async function send(page: Page, method: string, url: string, body: unknown) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const xsrf = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1] ?? '';
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          'X-XSRF-TOKEN': decodeURIComponent(xsrf),
        },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, id: text ? (JSON.parse(text).id as string) : '' };
    },
    { method, url, body },
  );
}

test('모듈 명세 카드가 계산 표를 보이고, 책임 · 명세 글을 고치고, 충돌을 다시 적용한다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(240_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);
  const own = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await own.newPage();
  await addVirtualAuthenticator(own, member);
  await activateMember(member, issued, { standInForCheck: false });
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  const projectName = `모듈 명세 ${tag.slice(-6)}`;
  await member.getByLabel('프로젝트 이름').fill(projectName);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;
  const records = `/api/v1/projects/${projectId}/records`;

  const make = async (kind: string, title: string, values: Record<string, unknown>) => {
    const made = await send(member, 'POST', records, { kind, title, field_values: values });
    expect(made.status, `${kind} ${title}`).toBe(201);
    return made.id;
  };
  const element = (title: string, values: Record<string, unknown>) =>
    make('아키텍처 요소', title, { 'ael.phase': '목표', ...values });

  // 모듈을 먼저 만들어 번호가 가장 앞선다 — 탭을 열면 첫 줄로 열린다
  const module = await element('상세 설계', {
    'ael.kind': '컴포넌트',
    'ael.comp_kind': '모듈',
    'ael.folder': 'detailed',
  });
  const frame = await element('계층 틀', { 'ael.kind': '규칙 틀' });
  const layer = await element('서비스 계층', {
    'ael.kind': '계층',
    'ael.parent': frame,
    'ael.folder': 'service',
  });
  const app = await element('서버 앱', {
    'ael.kind': '컨테이너',
    'ael.frame': frame,
    'ael.frame_ver': 1,
    'ael.layout': '기능 먼저',
  });
  const group = await element('설계', {
    'ael.kind': '컴포넌트',
    'ael.comp_kind': '묶음 폴더',
    'ael.parent': app,
  });
  const other = await element('기록', {
    'ael.kind': '컴포넌트',
    'ael.comp_kind': '모듈',
    'ael.folder': 'records',
    'ael.parent': app,
  });
  // 모듈을 묶음 아래로 — 만든 뒤에 부모를 단다
  const current = await member.evaluate(
    async (id) => (await fetch('/api/v1/records/' + id)).json(),
    module,
  );
  expect(
    (
      await send(member, 'PUT', `/api/v1/records/${module}`, {
        base_version: current.version,
        title: current.title,
        field_values: { ...current.field_values, 'ael.parent': group },
      })
    ).status,
  ).toBe(200);
  await make('아키텍처 관계', '상세 설계 → 기록', {
    'arl.from': module,
    'arl.to': other,
    'arl.kind': '허용 의존',
  });
  const error = await make('오류 코드', '볼 수 없음', {
    'erc.code': 'not_visible',
    'erc.http': '404',
    'erc.message': '찾을 수 없습니다',
  });
  const api = await make('API', '모듈 명세 읽기', {
    'api.method': 'GET',
    'api.path': '/api/v1/modules/{id}',
    'api.module': module,
    'api.perm': 'P-VIEW-CONTENT',
    ape_lines: [{ 'ape.err': error }],
  });
  await make('프로그램 설계', '모듈 명세 서비스', {
    'pgm.module': module,
    'pgm.layer': layer,
    'pgm.kind': '서비스',
  });
  const table = await make('테이블', '기록', {
    'tbl.lname': '기록',
    'tbl.type': '기본',
    'tbl.view': '둘 다',
  });
  expect(
    (
      await send(member, 'POST', '/api/v1/trace-links', {
        from_id: api,
        from_ver: 1,
        to_id: table,
        to_ver: 1,
        kind: '다룸',
      })
    ).status,
  ).toBe(201);

  const failures = collectFailures(member);
  await member.goto(`/projects/${projectId}/design/detailed?tab=modules`);

  // 처음에는 첫 줄의 카드가 열린다 — 계산 표마다 줄
  const card = member.getByRole('region', { name: /^AEL-\d+ 상세 설계$/ });
  await expect(card.getByRole('heading', { name: /^AEL-\d+ 상세 설계$/ })).toBeVisible();
  await expect(card.getByText('초안 · 2판')).toBeVisible();
  const section = (name: string) => card.getByRole('region', { name, exact: true });
  await expect(section('모듈').getByText('설계', { exact: true })).toBeVisible();
  await expect(section('모듈').getByText('서버 앱')).toBeVisible();
  await expect(section('디자인 패턴').getByText('계층 틀')).toBeVisible();
  await expect(section('디자인 패턴').getByText('서비스 계층')).toBeVisible();
  await expect(section('HTTP').getByText('/api/v1/modules/{id}')).toBeVisible();
  await expect(section('HTTP').getByText('P-VIEW-CONTENT')).toBeVisible();
  await expect(section('오류').getByRole('link', { name: 'not_visible' })).toBeVisible();
  await expect(section('DB 대응').getByRole('link', { name: /기록$/ })).toHaveAttribute(
    'href',
    `/projects/${projectId}/design/data/tables/${table}`,
  );
  await expect(section('시험').getByText('이 모듈에 이어진 시험이 없습니다')).toBeVisible();
  await expect(section('파일').getByText('프로그램 1 — 서비스 1')).toBeVisible();
  await expect(section('이 모듈의 프로그램').getByText('모듈 명세 서비스')).toBeVisible();
  await expect(section('공개 면').getByText('공개 면 없음')).toBeVisible();
  await expect(section('책임').getByText('미정')).toBeVisible();
  await shot(member, 'dsn-40-module-list');

  // 앞선 모듈을 누르면 그 모듈의 카드 — 거기서는 뒤따르는 모듈로 보인다
  await section('앞선 모듈 · 뒤따르는 모듈').getByRole('button', { name: /기록/ }).click();
  const otherCard = member.getByRole('region', { name: /^AEL-\d+ 기록$/ });
  await expect(otherCard.getByText('뒤따르는 모듈', { exact: true })).toBeVisible();
  await member.getByRole('button', { name: '상세 설계', exact: true }).click();

  // 책임 · 명세 글을 고쳐 저장 — 휴지통 단추는 없다
  await card.getByRole('button', { name: '편집', exact: true }).click();
  const panel = member.getByRole('complementary', { name: /편집$/ });
  await expect(panel.getByRole('button', { name: '휴지통으로' })).toHaveCount(0);
  await panel.getByLabel('책임').fill('상세 설계 기록을 읽고 고친다');
  await panel.getByLabel('명세 글').fill('설정: 없음\n성능 예산: 카드 한 장 300ms 안');
  await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(member, 'dsn-40-module-edit');
  await panel.getByRole('button', { name: '저장', exact: true }).click();
  await expect(member.getByRole('status').filter({ hasText: '저장했습니다' })).toBeVisible();
  await expect(section('책임').getByText('상세 설계 기록을 읽고 고친다')).toBeVisible();
  await expect(section('명세 글').getByText(/성능 예산: 카드 한 장 300ms 안/)).toBeVisible();
  await expect(card.getByText('초안 · 3판')).toBeVisible();

  // 저장 충돌 — 편집을 연 사이 다른 저장이 책임을 바꿨다
  await card.getByRole('button', { name: '편집', exact: true }).click();
  const open = member.getByRole('complementary', { name: /편집$/ });
  await open.getByLabel('명세 글').fill('미룬 요구: 내보내기');
  const latest = await member.evaluate(
    async (id) => (await fetch('/api/v1/records/' + id)).json(),
    module,
  );
  const otherSave = await send(member, 'PUT', `/api/v1/records/${module}`, {
    base_version: latest.version,
    title: latest.title,
    field_values: { ...latest.field_values, 'ael.resp': '다른 사람이 쓴 책임' },
  });
  expect(otherSave.status).toBe(200);
  await open.getByRole('button', { name: '저장', exact: true }).click();
  await expect(open.getByText('다른 사람이 쓴 책임').first()).toBeVisible();
  await open.getByRole('button', { name: /다시 적용/ }).click();
  await open.getByRole('button', { name: '저장', exact: true }).click();
  await expect(section('책임').getByText('다른 사람이 쓴 책임')).toBeVisible();
  await expect(section('명세 글').getByText('미룬 요구: 내보내기')).toBeVisible();

  // 쓰기 권한이 없는 계정에는 읽기만 — 편집 단추가 없다
  const viewerAccount = await issueMember(page, `${tag}-v`, '조회자', projectName);
  const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const viewer = await viewerContext.newPage();
  await addVirtualAuthenticator(viewerContext, viewer);
  await activateMember(viewer, viewerAccount, { standInForCheck: false });
  await viewer.goto(`/projects/${projectId}/design/detailed?tab=modules`);
  const seen = viewer.getByRole('region', { name: /^AEL-\d+ 상세 설계$/ });
  await expect(seen.getByText('다른 사람이 쓴 책임')).toBeVisible();
  await expect(viewer.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
  await viewerContext.close();

  // 충돌을 만든 409 말고는 실패한 요청이 없다
  expect(failures.filter((line) => !line.includes('409'))).toEqual([]);
});
