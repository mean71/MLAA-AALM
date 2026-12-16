import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import {
  activateMember,
  addVirtualAuthenticator,
  enterRequirements,
  issueMember,
  signupOwnerAndLogin,
} from './helpers';

// 내용 보안 정책 — 빌드한 화면 문서에 넣은 정책(meta)이 화면을 막지 않는지 본다.
// 소유자 가입 → 패스키 → 로그아웃 · 로그인 → 구성원 발급 · 활성화(다른 창) → 구성원이 프로젝트를 만들고 자료를 싣는다 →
// 주요 모듈 화면을 자료가 있는 상태로 연다(그림 · 간트 · 의존 그래프 · 화면 그림 · 인터페이스 상세 · 변경 요청 비교) →
// 문서 보기마다 내려받기와 인쇄를 한다. 모든 창에서 정책 위반 사건과 콘솔의 정책 글을 모으고, 끝에 하나도 없어야 한다.
// 다른 흐름 시험처럼 화면 개발 서버(5173)와 시험용 서버를 띄운 채 돈다. 개발 서버에는 정책이 없으므로 이 시험은
// 스스로 화면을 빌드해, 같은 주소에서 /api 밖의 요청에 빌드 산출 파일을 대신 답한다(주소가 같아 패스키 · 쿠키 · 메일
// 링크가 그대로다. 새 포트를 열지 않는다). 따로 빌드한 화면을 띄울 필요가 없다.
// MLAA_CSP_SHOTS(폴더)를 주면 위반이 난 화면과 그림 화면의 사진, 인쇄 모양의 PDF를 남긴다.

const SHOTS = process.env.MLAA_CSP_SHOTS;

interface Violation {
  directive: string;
  blocked: string;
  screen: string;
  source: string;
  sample: string;
}

/** 창(브라우저 맥락) 하나에 위반 모으기를 건다 — 그 맥락에서 새로 여는 창 · 탭에도 걸린다 */
async function watchPolicy(context: BrowserContext, found: string[]) {
  await context.exposeBinding('__mlaaCspReport', ({ page }, violation: Violation) => {
    found.push(
      `지시자=${violation.directive} · 막힌 자원=${violation.blocked || '(없음)'} · ` +
        `화면=${violation.screen || page.url()} · 위치=${violation.source || '(모름)'}` +
        (violation.sample ? ` · 조각=${violation.sample}` : ''),
    );
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const report = (window as unknown as { __mlaaCspReport?: (v: unknown) => Promise<void> })
        .__mlaaCspReport;
      void report?.({
        directive: event.effectiveDirective || event.violatedDirective,
        blocked: event.blockedURI,
        screen: event.documentURI,
        source: event.sourceFile
          ? `${event.sourceFile}:${event.lineNumber}:${event.columnNumber}`
          : '',
        sample: event.sample,
      });
    });
  });
  const listen = (page: Page) => {
    page.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) {
        found.push(`콘솔(${message.type()}) · 화면=${page.url()} · ${message.text()}`);
      }
    });
  };
  context.pages().forEach(listen);
  context.on('page', listen);
}

/** 이 창의 화면 요청에 빌드 산출을 답한다 — /api는 시험용 서버로 그대로. 점이 없는 경로는 index.html(배포와 같음) */
async function serveBuild(context: BrowserContext, origin: string, root: string) {
  await context.route(
    (url) => url.origin === origin && !url.pathname.startsWith('/api/'),
    async (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      const file = resolve(root, `.${path}`);
      if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) {
        await route.fulfill({ path: file });
      } else if (!path.includes('.')) {
        await route.fulfill({ path: join(root, 'index.html') });
      } else {
        await route.fulfill({ status: 404, body: '' });
      }
    },
  );
}

/** 새 기록 ID — 서버가 받는 꼴(시각 순 UUID 7판). 일괄 쓰기의 새 기록 ID는 화면이 정한다 */
function newId(): string {
  const hex = Date.now().toString(16).padStart(12, '0');
  const random = crypto.randomUUID().replace(/-/g, '');
  const variant = ((parseInt(random.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7${random.slice(13, 16)}-${variant}${random.slice(17, 20)}-${random.slice(20, 32)}`;
}

/** 로그인한 계정의 쓰기 — 화면과 같은 쓰기 머리(위조 방지 값 · 요청 번호) */
async function post(page: Page, url: string, body: unknown): Promise<{ id: string }> {
  const xsrf = (await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN')?.value ?? '';
  const response = await page.request.post(url, {
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': crypto.randomUUID(),
      'X-XSRF-TOKEN': decodeURIComponent(xsrf),
    },
    data: JSON.stringify(body),
  });
  expect(response.status(), `${url} ${await response.text()}`).toBeLessThan(300);
  return response.json();
}

async function picture(page: Page, name: string) {
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
  }
}

interface Loaded {
  requirementId: string;
  decisionId: string;
  screenId: string;
  loginWorkId: string;
}

/** 요구 · 결정 · 아키텍처(요소 셋 · 관계 하나) · 시퀀스 하나 · 테이블 둘과 관계 하나 */
async function loadDesign(page: Page, projectId: string) {
  const base = `/api/v1/projects/${projectId}`;
  const records = `${base}/records`;
  const area = await post(page, records, {
    kind: '요구사항 문서',
    title: '로그인',
    field_values: { 'rg.status': '후보' },
  });
  const requirement = await post(page, records, {
    kind: '요구',
    title: '패스키로 로그인한다',
    field_values: {
      'req.class': '기능',
      'req.status': '후보',
      'req.group': area.id,
      'req.order': 1,
    },
  });
  const members = await (await page.request.get(`${base}/members`)).json();
  const decision = await post(page, records, {
    kind: '결정',
    title: '화면은 정적 파일로 낸다',
    field_values: { 'dec.date': '2026-12-11', 'dec.owner': members.items[0].mem_id },
  });

  const element = (title: string, kind: string, extra: object = {}) =>
    post(page, records, {
      kind: '아키텍처 요소',
      title,
      field_values: { 'ael.kind': kind, 'ael.phase': '현행', ...extra },
    });
  const user = await element('사용자 브라우저', '사람');
  const system = await element('업무 시스템', '대상 시스템');
  const server = await element('서버 앱', '컨테이너', {
    'ael.parent': system.id,
    'ael.ckind': '서버 앱',
  });
  await post(page, records, {
    kind: '아키텍처 관계',
    title: '업무 화면 사용',
    field_values: {
      'arl.from': user.id,
      'arl.to': system.id,
      'arl.kind': '통신',
      'arl.what': '업무 화면 사용',
      'arl.tech': 'HTTPS',
    },
  });

  await post(page, records, {
    kind: '시퀀스',
    title: '로그인 흐름',
    field_values: {
      sqp_lines: [
        { client_line_key: 'p1', 'sqp.no': '1', 'sqp.el': user.id },
        { client_line_key: 'p2', 'sqp.no': '2', 'sqp.el': server.id },
      ],
      sqm_lines: [
        {
          client_line_key: 'm1',
          'sqm.no': '1',
          'sqm.from': '1',
          'sqm.to': '2',
          'sqm.text': '패스키 응답을 보낸다',
          'sqm.sync': true,
          'sqm.reply': false,
        },
        {
          client_line_key: 'm2',
          'sqm.no': '2',
          'sqm.from': '2',
          'sqm.to': '1',
          'sqm.text': '세션을 준다',
          'sqm.sync': true,
          'sqm.reply': true,
        },
      ],
      sqf_lines: [],
    },
  });

  const table = (name: string) =>
    post(page, records, {
      kind: '테이블',
      title: name,
      description: `${name}의 기록`,
      field_values: {
        'tbl.lname': name,
        'tbl.type': '기본',
        'tbl.view': '둘 다',
        'tbl.subject': '그룹·계정',
      },
    });
  const org = await table('조직');
  const account = await table('계정');
  await post(page, records, {
    kind: '테이블 관계',
    title: '조직이 계정을 발급한다',
    field_values: {
      'trl.parent': org.id,
      'trl.child': account.id,
      'trl.card': '1:N',
      'trl.optional': false,
      'trl.ident': false,
      'trl.on_delete': '막음',
      'trl.deferrable': '지연 불가',
    },
  });
  return { requirementId: requirement.id, decisionId: decision.id };
}

/** WBS — 요약 작업 하나 아래 기간이 있는 작업 둘, 뒤 작업이 앞 작업을 기다린다(일정 흐름 시험과 같은 모양) */
async function loadWork(page: Page, projectId: string) {
  const records = `/api/v1/projects/${projectId}/records`;
  const work = (values: Record<string, unknown>) =>
    post(page, records, {
      kind: 'WBS 요소',
      title: String(values['wbs.name']),
      field_values: values,
    });
  const top = await work({
    'wbs.name': '로그인',
    'wbs.level': '요약',
    'wbs.order': 1,
    'wbs.phase': '설계',
    'wbs.done': '패스키로 들어가고 나갈 수 있다',
  });
  const first = await work({
    'wbs.name': '패스키 등록 화면',
    'wbs.level': '작업 패키지',
    'wbs.order': 1,
    'wbs.parent': top.id,
    'wbs.done': '기기에서 패스키를 등록한다',
    'wbs.start_plan': '2026-12-04',
    'wbs.due': '2026-12-08',
  });
  const second = await work({
    'wbs.name': '로그인 화면',
    'wbs.level': '작업 패키지',
    'wbs.order': 2,
    'wbs.parent': top.id,
    'wbs.done': '등록한 패스키로 들어간다',
    'wbs.start_plan': '2026-12-09',
    'wbs.due': '2026-12-11',
  });
  await post(page, `/api/v1/records/${second.id}/dependencies`, {
    before_id: first.id,
    kind: '실행 선행',
    base_version: 1,
  });
  return second.id;
}

/** 화면 설계 — 틀 화면 · 목록 화면과 그 화면 설계서(화면 설계 흐름 시험과 같은 자료) */
async function loadScreens(page: Page, projectId: string) {
  const parent = newId();
  const screen = newId();
  await post(page, `/api/v1/projects/${projectId}/records:batch`, {
    mode: '전부 아니면 없음',
    items: [
      {
        op: '만들기',
        client_key: 'parent',
        record_id: parent,
        kind: '화면',
        title: '설계',
        field_values: { 'scr.ext_no': 'PG-DSN-00', 'scr.page_kind': '틀' },
      },
      {
        op: '만들기',
        client_key: 'screen',
        record_id: screen,
        kind: '화면',
        title: '요구 목록',
        field_values: {
          'scr.ext_no': 'PG-REQ-01',
          'scr.page_kind': '목록',
          'scr.parent': parent,
          'scr.purpose': '요구를 찾아 고른다',
          'scr.done': '찾던 요구가 열려 있다',
        },
      },
      {
        op: '만들기',
        client_key: 'design',
        record_id: newId(),
        kind: '화면 설계서',
        title: '요구 목록 화면 설계',
        field_values: {
          'sds.screen': screen,
          sci_lines: [
            { 'sci.no': '1', 'sci.name': '머리', 'sci.kind': '영역' },
            {
              'sci.no': '2',
              'sci.name': '요구사항',
              'sci.kind': '표시',
              'sci.parent': '1',
              'sci.ui_type': '화면 제목',
            },
            {
              'sci.no': '3',
              'sci.name': '요구 만들기',
              'sci.kind': '버튼',
              'sci.parent': '1',
              'sci.ui_type': '버튼',
            },
            { 'sci.no': '4', 'sci.name': '목록', 'sci.kind': '영역' },
            {
              'sci.no': '5',
              'sci.name': '요구 표',
              'sci.kind': '표',
              'sci.parent': '4',
              'sci.ui_type': '표(그리드)',
              'sci.columns': '번호\n이름\n상태',
            },
          ],
          scl_lines: [
            { 'scl.area': '1', 'scl.place': '위' },
            { 'scl.area': '4', 'scl.place': '본문', 'scl.width': 12 },
          ],
          sca_lines: [
            {
              'sca.no': '1',
              'sca.item': '3',
              'sca.trigger': '누름',
              'sca.cond': '쓰기 권한이 있을 때',
              'sca.process': '요구 쓰기 화면을 연다',
              'sca.message': '저장했습니다',
              'sca.on_fail': '적던 값을 남긴다',
            },
          ],
          scv_lines: [{ 'scv.no': '1', 'scv.item': '5', 'scv.rule': '한 쪽에 100줄까지' }],
          scs_lines: [
            { 'scs.state': '빈', 'scs.text': '요구가 아직 없습니다', 'scs.next': '요구 만들기' },
          ],
          scp_lines: [
            { 'scp.role': '쓰기 권한', 'scp.target': '요구 만들기', 'scp.allowed': true },
          ],
        },
      },
    ],
  });
  return screen;
}

/** 인터페이스 — 오류 코드 · 조회 정의 · API 둘 · API 칸 셋과 API → 조회 정의 링크(인터페이스 흐름 시험과 같은 자료) */
async function loadInterfaces(page: Page, projectId: string) {
  const ids = { error: newId(), query: newId(), list: newId(), create: newId() };
  const create = (key: string, id: string, kind: string, title: string, values: object) => ({
    op: '만들기',
    client_key: key,
    record_id: id,
    kind,
    title,
    field_values: values,
  });
  const field = (key: string, loc: string, name: string, extra: object = {}) =>
    create(key, newId(), 'API 칸', name, {
      'apf.api': ids.list,
      'apf.loc': loc,
      'apf.name': name,
      'apf.type': '글자',
      'apf.required': loc === '경로',
      ...extra,
    });
  await post(page, `/api/v1/projects/${projectId}/records:batch`, {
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
  await post(page, '/api/v1/trace-links', {
    from_id: ids.list,
    to_id: ids.query,
    to_ver: 1,
    kind: '관련',
  });
}

/** 문서 보기의 내보내기 — 누르면 실제 파일이 오고 JSON으로 읽힌다 */
async function exportProject(page: Page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '이 프로젝트 전체(JSON)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/ 전체 \d{4}-\d{2}-\d{2}\.json$/);
  const content = readFileSync(await file.path(), 'utf8');
  expect(content.length).toBeGreaterThan(2);
  expect(() => JSON.parse(content) as unknown).not.toThrow();
  await expect(page.getByText(/내려받았습니다 — /)).toBeVisible();
}

let buildRoot = '';

test.beforeAll(() => {
  test.setTimeout(240_000);
  const web = resolve(test.info().project.testDir, '../..');
  // 남은 산출을 믿지 않고 늘 새로 빌드한다. 끄는 환경 변수가 있어도 켠 채로 만든다
  execSync('pnpm build', { cwd: web, stdio: 'inherit', env: { ...process.env, MLAA_CSP: '' } });
  buildRoot = join(web, 'build', 'client');
});

test('빌드한 화면의 내용 보안 정책이 가입부터 그림 · 내려받기 · 인쇄까지 아무것도 막지 않는다', async ({
  page: owner,
  context,
  browser,
  baseURL,
}) => {
  test.setTimeout(480_000);
  const origin = new URL(baseURL!).origin;
  await serveBuild(context, origin, buildRoot);
  context.setDefaultTimeout(20_000);
  const found: string[] = [];
  await watchPolicy(context, found);

  await owner.goto('/');
  // 건너뛰지 않는다 — 정책이 없는 화면을 본 것이면 실패다
  await expect(owner.locator('meta[data-mlaa-csp]')).toHaveCount(1);

  /** 걸음 하나 — 그 걸음에서 위반이 늘면 그 창의 사진을 남긴다 */
  const step = async (name: string, page: Page, body: () => Promise<void>) => {
    await test.step(name, async () => {
      const before = found.length;
      await body();
      // 늦게 오는 사건(지연 불러오기 · 그림)을 받으려고 잠깐 둔다
      await page.waitForTimeout(300);
      for (const line of found.slice(before)) console.log('위반 ·', name, '·', line);
      if (found.length > before) await picture(page, `위반-${name}`);
    });
  };

  const tag = String(Date.now());

  await step('소유자 가입 · 패스키 등록 · 로그인', owner, async () => {
    await addVirtualAuthenticator(context, owner);
    await signupOwnerAndLogin(owner, `csp-${tag}`);
  });

  await step('소유자 로그아웃 뒤 패스키로 다시 로그인', owner, async () => {
    await owner.getByRole('button', { name: '내 계정 메뉴' }).click();
    await owner.getByRole('button', { name: '로그아웃' }).click();
    await expect(owner.getByRole('heading', { name: '로그인' })).toBeVisible();
    await owner.getByRole('button', { name: '패스키로 로그인' }).click();
    const account = owner.getByRole('button', { name: '내 계정 메뉴' });
    const workAccount = owner.getByRole('heading', { name: '내 업무 계정 만들기' });
    await expect(account.or(workAccount)).toBeVisible();
    if (await workAccount.isVisible()) await owner.goto('/');
    await expect(account).toBeVisible();
  });

  // 일하는 구성원은 다른 창(브라우저 맥락) — 변경 요청의 승인은 올린 사람이 아닌 소유자가 한다
  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  memberContext.setDefaultTimeout(20_000);
  await watchPolicy(memberContext, found);
  await serveBuild(memberContext, origin, buildRoot);
  const member = await memberContext.newPage();

  await step('구성원 발급 · 활성화(다른 창)', member, async () => {
    const issued = await issueMember(owner, `csp-${tag}`, '조직 관리자');
    await addVirtualAuthenticator(memberContext, member);
    // 새 창에서 활성화 링크를 바로 열면 첫 조회 둘이 위조 방지 쿠키를 서로 바꿔 확인이 거절될 수 있다(정책과 무관).
    // 첫 화면을 먼저 열어 쿠키를 받아 둔다
    await member.goto('/', { waitUntil: 'networkidle' });
    await activateMember(member, issued, { standInForCheck: false });
  });

  let projectId = '';
  const at = (path: string) => `/projects/${projectId}${path}`;
  let loaded = {} as Loaded;

  await step('프로젝트 만들기 → 대시보드', member, async () => {
    await member.getByRole('button', { name: '프로젝트 만들기' }).click();
    await member.getByLabel('프로젝트 이름').fill(`보안 정책 ${tag.slice(-6)}`);
    await member.getByRole('button', { name: '만들기', exact: true }).click();
    await enterRequirements(member);
    projectId = new URL(member.url()).pathname.split('/')[2]!;
    const design = await loadDesign(member, projectId);
    loaded = {
      ...design,
      loginWorkId: await loadWork(member, projectId),
      screenId: await loadScreens(member, projectId),
    };
    await loadInterfaces(member, projectId);
    await member.goto(at(''));
    await expect(member.getByRole('heading', { name: '프로젝트 대시보드' })).toBeVisible();
  });

  await step('요구사항 — 목록과 상세', member, async () => {
    await member.goto(at('/requirements'));
    await expect(member.locator('[data-design-id="PG-REQ-01:title"]')).toBeVisible();
    await expect(
      member.getByRole('table', { name: '요구 표' }).getByText('패스키로 로그인한다'),
    ).toBeVisible();
    await member.goto(at(`/requirements/${loaded.requirementId}`));
    await expect(
      member.getByRole('heading', { name: /^REQ-\d+ 패스키로 로그인한다$/ }),
    ).toBeVisible();
  });

  await step('의사결정 — 목록과 상세', member, async () => {
    await member.goto(at('/decisions'));
    await expect(member.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(member.getByText('화면은 정적 파일로 낸다').first()).toBeVisible();
    await member.goto(at(`/decisions/${loaded.decisionId}`));
    await expect(
      member.getByRole('heading', { name: /^DEC-\d+ 화면은 정적 파일로 낸다$/ }),
    ).toBeVisible();
  });

  await step('WBS · 일정 — 간트 막대 · 네트워크 · 의존 그래프', member, async () => {
    await member.goto(at('/work?view=gantt'));
    await expect(member.getByRole('heading', { name: 'WBS · 일정', level: 1 })).toBeVisible();
    await expect(
      member.getByRole('button', { name: /^1\.2 로그인 화면 · 시작 예정 / }).first(),
    ).toBeVisible();
    await picture(member, '그림-간트');
    await member.getByRole('tab', { name: '네트워크' }).click();
    await expect(
      member.getByRole('group', { name: /^작업 네트워크 — 상자 3 · 선 1/ }),
    ).toBeVisible();
    await picture(member, '그림-작업-네트워크');
    await member.goto(at(`/work/${loaded.loginWorkId}`));
    await expect(member.getByRole('heading', { name: '1.2 로그인 화면' })).toBeVisible();
    await member.getByRole('tab', { name: '선후 작업' }).click();
    await member.getByRole('tab', { name: '그래프' }).click();
    await expect(member.getByRole('group', { name: '의존 그래프 — 상자 2 · 선 1' })).toBeVisible();
    await picture(member, '그림-의존-그래프');
  });

  await step('아키텍처 — 정의서와 맥락 뷰 그림', member, async () => {
    await member.goto(at('/architecture'));
    await expect(member.getByRole('heading', { name: '아키텍처 설계', level: 1 })).toBeVisible();
    await member.goto(at('/architecture/views/context'));
    await expect(member.getByRole('group', { name: /뷰 그림 — 상자/ })).toBeVisible();
    await expect(member.getByRole('button', { name: /^사용자 브라우저 — 사람/ })).toBeVisible();
    const system = member.getByRole('button', { name: /^업무 시스템 — 대상 시스템/ });
    await system.click();
    await expect(member.getByRole('complementary', { name: '고른 요소의 이웃' })).toContainText(
      '사용자 브라우저',
    );
    await picture(member, '그림-아키텍처-맥락-뷰');
  });

  await step('상세 설계 — 모듈 명세 카드', member, async () => {
    const records = `/api/v1/projects/${projectId}/records`;
    const module = await post(member, records, {
      kind: '아키텍처 요소',
      title: '로그인 모듈',
      field_values: {
        'ael.kind': '컴포넌트',
        'ael.comp_kind': '모듈',
        'ael.phase': '목표',
        'ael.folder': 'login',
      },
    });
    await post(member, records, {
      kind: 'API',
      title: '로그인 확인',
      field_values: {
        'api.method': 'GET',
        'api.path': '/api/v1/login-checks/{id}',
        'api.module': module.id,
        'api.perm': 'P-VIEW-CONTENT',
      },
    });
    await member.goto(at('/design/detailed?tab=modules'));
    const card = member.getByRole('region', { name: /^AEL-\d+ 로그인 모듈$/ });
    await expect(card.getByText('/api/v1/login-checks/{id}')).toBeVisible();
    await picture(member, '모듈-명세');
  });

  await step('상세 설계 — 시퀀스 그림', member, async () => {
    await member.goto(at('/design/detailed?tab=sequences'));
    await expect(member.getByRole('heading', { name: '상세 설계', level: 1 })).toBeVisible();
    const card = member.getByRole('region', { name: /로그인 흐름/ });
    await expect(
      card.getByRole('img', { name: '시퀀스 그림 — 참여자 2 · 메시지 2' }),
    ).toBeVisible();
    await picture(member, '그림-시퀀스');
  });

  await step('데이터 설계 — ERD 그림', member, async () => {
    await member.goto(at('/design/data'));
    await expect(member.getByRole('heading', { name: '데이터 설계', level: 1 })).toBeVisible();
    await member.getByRole('link', { name: '관계 모델 ERD · 관계 목록' }).click();
    await member
      .getByRole('region', { name: '주제 영역 지도' })
      .getByRole('button', { name: /^그룹·계정 — 테이블 2/ })
      .click({ modifiers: ['Shift'] }); // 한 번 누름은 고르기 · Shift 누름이 연 영역에 더함
    await member.getByRole('button', { name: '연 영역을 그림으로 보기' }).click();
    const figure = member.getByRole('group', { name: /^그룹·계정 ERD — 상자 \d+ · 선 \d+$/ });
    await expect(figure).toBeVisible();
    await expect(figure.getByRole('button', { name: /^조직 — 테이블/ })).toBeVisible();
    await picture(member, '그림-ERD');
  });

  await step('데이터 설계 — 설계 ↔ 실제 DB', member, async () => {
    await member.goto(at('/design/data?tab=compare'));
    await member
      .getByLabel('DDL', { exact: true })
      .fill('create table app.organization (id uuid primary key);');
    await member.getByRole('button', { name: '읽기' }).click();
    await expect(member.getByRole('table', { name: '설계 ↔ 실제 DB 표' })).toBeVisible();
  });

  await step('화면 설계 — 목록 · 화면 그림 · 동작 표', member, async () => {
    await member.goto(at('/design/screens'));
    await expect(member.locator('[data-design-id="PG-DSN-11:title"]')).toBeVisible();
    await member.getByRole('link', { name: '요구 목록' }).click();
    await expect(member).toHaveURL(new RegExp(`/design/screens/${loaded.screenId}$`));
    await expect(
      member.getByRole('heading', { level: 1, name: 'PG-REQ-01 요구 목록' }),
    ).toBeVisible();
    await expect(
      member.getByRole('img', { name: /^화면 그림 — PG-REQ-01 요구 목록 · / }),
    ).toBeVisible();
    await expect(member.getByRole('table', { name: '동작 표' })).toContainText('요구 만들기');
    await picture(member, '그림-화면-설계');
  });

  await step('인터페이스 — 경로 표 · 펼친 상세 · 문서', member, async () => {
    await member.goto(at('/design/interfaces'));
    await expect(member.getByRole('heading', { name: '인터페이스 설계', level: 1 })).toBeVisible();
    const table = member.getByRole('table', { name: '경로 표' });
    await expect(table.getByRole('row', { name: /^기록 엔진/ })).toBeVisible();
    await table.getByRole('button', { name: /GET .*projects.* 펼치기$/ }).click();
    const detail = member.getByRole('region', { name: /^API-\d+ 기록 목록$/ });
    await expect(detail.getByRole('table', { name: '요청 칸 표' })).toContainText('project_id');
    await expect(detail.getByRole('table', { name: '오류 코드 표' })).toContainText('not_visible');
    await picture(member, '인터페이스-상세');
    await member.getByRole('tab', { name: '문서' }).click();
    await expect(
      member.getByRole('article', { name: '인터페이스 정의서' }).getByRole('table').first(),
    ).toBeVisible();
  });

  const before = '패스키로 로그인한다';
  const after = '등록한 패스키로 로그인한다';
  const reason = '어느 패스키로 들어가는지 밝힌다';
  let changePath = '';

  await step('요구 승인(소유자 창)', owner, async () => {
    await owner.goto(at(`/requirements/${loaded.requirementId}`));
    await expect(owner.getByRole('heading', { name: new RegExp(before) })).toBeVisible();
    await owner.getByRole('button', { name: '승인', exact: true }).click();
    await expect(owner.getByText(/^승인했습니다/)).toBeVisible();
  });

  await step('변경 요청 — 올리기 · 바뀌는 것 비교 · 목록', member, async () => {
    await member.goto(at(`/requirements/${loaded.requirementId}`));
    await member.getByRole('button', { name: '변경 요청으로 올리기' }).click();
    const proposal = member.getByRole('complementary', { name: '변경 요청 올리기' });
    await proposal.getByLabel('이름').fill(after);
    await proposal.getByLabel('바꾸려는 이유').fill(reason);
    await proposal.getByRole('button', { name: '올리기' }).click();
    await expect(member).toHaveURL(/\/changes\/[^/]+$/);
    changePath = new URL(member.url()).pathname;
    const compare = member.getByRole('table', { name: '바뀌는 것 비교' });
    await expect(compare.getByRole('cell', { name: before, exact: true })).toBeVisible();
    await expect(compare.getByRole('cell', { name: after, exact: true })).toBeVisible();
    await picture(member, '변경-요청-비교');
    await member.goto(at('/changes'));
    await expect(member.locator('[data-design-id="PG-CHG-01:title"]')).toBeVisible();
    const list = member.getByRole('table', { name: '변경 요청 표' });
    await expect(list).toContainText(reason);
    await list.getByRole('button', { name: '요약 펴기' }).first().click();
    await picture(member, '변경-요청-목록');
  });

  await step('변경 요청 상세(소유자 창) — 영향과 비교', owner, async () => {
    await owner.goto(changePath);
    await expect(owner.getByRole('table', { name: '바뀌는 것 비교' })).toBeVisible();
    await expect(owner.getByRole('region', { name: '영향과 판단' })).toBeVisible();
  });

  // 내보내기는 문서 보기에만 있다(지금 형식은 프로젝트 전체 JSON 하나) — 문서 넷에서 각각 내려받는다
  // 인쇄는 브라우저의 인쇄 창이라 가로채어 불린 것만 세고, 인쇄 모양(print 매체)으로 다시 그려 PDF로 만든다
  await member.addInitScript(() => {
    window.print = () => {
      const root = document.documentElement;
      root.dataset.mlaaPrinted = String(Number(root.dataset.mlaaPrinted ?? '0') + 1);
    };
  });

  await step('요구사항 정의서 — 내려받기와 인쇄', member, async () => {
    await member.goto(at('/documents/requirements'));
    await expect(member.locator('[data-design-id="PG-REQ-12:title"]')).toBeVisible();
    await exportProject(member);
    await member.getByRole('button', { name: '인쇄 미리보기' }).click();
    await expect(member.locator('html')).toHaveAttribute('data-mlaa-printed', '1');
    await member.emulateMedia({ media: 'print' });
    await expect(member.locator('[data-design-id="PG-REQ-12:title"]')).toBeVisible();
    await picture(member, '인쇄-요구사항-정의서');
    const pdf = await member.pdf({ printBackground: true });
    expect(pdf.length).toBeGreaterThan(1000);
    if (SHOTS) writeFileSync(join(SHOTS, '인쇄-요구사항-정의서.pdf'), pdf);
    await member.emulateMedia({ media: 'screen' });
  });

  await step('요구 추적표 — 내려받기', member, async () => {
    await member.goto(at('/traceability/document'));
    await expect(member.locator('[data-design-id="PG-TRC-02:title"]')).toBeVisible();
    await exportProject(member);
  });

  await step('WBS 표 — 내려받기', member, async () => {
    await member.goto(at('/documents/wbs'));
    await expect(member.getByRole('heading', { name: 'WBS 표', level: 1 })).toBeVisible();
    await expect(member.getByText('로그인 화면').first()).toBeVisible();
    await exportProject(member);
  });

  await step('의사결정 관리대장 — 내려받기', member, async () => {
    await member.goto(at('/documents/decisions'));
    await expect(
      member.getByRole('heading', { name: '의사결정 관리대장', level: 1 }),
    ).toBeVisible();
    await exportProject(member);
  });

  await memberContext.close();
  expect(found, `내용 보안 정책 위반:\n${found.join('\n')}`).toEqual([]);
});
