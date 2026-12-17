import { createHash, randomBytes } from 'node:crypto';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { codeFor } from './helpers';

// 사람 ↔ 에이전트 한 바퀴 — 사람이 화면에서 가입하고 프로젝트 · 작업을 만들고, 에이전트를 연결해 토큰을 받는다 →
// 에이전트가 MCP로 다음 작업을 받아 요구 초안 · 추적 링크 · 작업 상태를 쓰고 결정 요청을 올린다 →
// 사람이 에이전트 패널의 「답할 결정 요청」에서 답한다 → 에이전트가 답을 읽는다 → 사람이 화면에서 결과를 확인한다.
// 사람은 왼쪽 메뉴를 접어 두고 옮겨 갈 때만 펼치며, 에이전트 패널도 접어 두고 뜻있는 변화가 있을 때만 잠깐 펼쳐 본다.
// 단계마다 서버 응답 시간(ms)만 잰다 — 화면은 서버 요청의 첫 바이트까지, MCP는 호출 한 번의 왕복.

const CLIENT = '0199a5c0-0000-7000-8000-000000000001';
const BACK = 'http://127.0.0.1:51234/callback';
const WORK = '주문 목록 화면';
const REQ = '주문 목록을 날짜 차례로 본다';
const AC = '주문 목록은 주문한 날짜가 늦은 것부터 보인다';
const QUESTION = '주문 목록은 한 쪽에 몇 줄씩 보일까요';

/** 에이전트에게 하는 말 — 녹화에서는 이 문장을 그대로 에이전트 프로그램에 보낸다 */
export const SAY = {
  next: 'MLAA 프로젝트에서 다음에 할 작업을 next_work로 받아서 무엇인지 짧게 알려 줘.',
  draft: `그 작업을 위한 요구 초안을 써 줘. 먼저 요구사항 문서 「주문 조회」(상태 후보)를 만들고, 그 아래에 요구 「${REQ}」(기능 · 후보 · 차례 1, 수용 기준 한 줄 「${AC}」 — 필수 · 정리 전)를 저장해. 그다음 「${WORK}」 작업에서 그 요구로 「관련」 추적 링크를 이어 줘.`,
  status: `「${WORK}」 작업의 상태를 「진행 중」으로 고쳐 줘.`,
  question: `한 쪽에 보일 줄 수는 사람이 정해야 해. 「${WORK}」 작업을 막는 결정 요청을 올려 줘 — 제목 「주문 목록의 한 쪽 줄 수」, 물음 「${QUESTION}」, 분류 화면, 종류 제품 동작, 선택지 1 「25줄」(한 화면에 들어온다) · 2 「100줄」(넘기기가 줄지만 느려진다), 추천 1, 근거 1 「다른 목록 화면은 25줄씩 보인다」(확인함).`,
  answer: '결정 답했어, 이어가',
  resume:
    '새 세션이야. 앞 대화는 없어. next_work와 work_status로 이 프로젝트에서 내가 하던 일과 그 작업이 무엇을 기다리는지 이어 받아 줘.',
};

/** 에이전트를 진짜로 돌리는 쪽(녹화) — 없으면 시험이 MCP를 바로 부른다 */
export type AgentHook = {
  connect: (url: string, access: string) => Promise<void>;
  ask: (instruction: string) => Promise<unknown>;
  disconnect: () => Promise<void>;
};

export type FlowHooks = {
  /** 장면 경계 — 녹화가 장면을 자르는 자리(시험에서는 아무것도 하지 않는다) */
  scene?: (name: string, note: string) => Promise<void>;
  agent?: AgentHook;
};
export type StepTiming = { step: string; calls: number; serverMs: number };

/** 단계마다 그 사이에 끝난 /api 요청의 서버 시간(요청을 보낸 뒤 첫 바이트까지)을 더한다 */
class Timer {
  rows: StepTiming[] = [];
  private current: StepTiming | null = null;
  watch(page: Page) {
    page.on('requestfinished', (request) => {
      if (!this.current || !new URL(request.url()).pathname.startsWith('/api/')) return;
      const t = request.timing();
      if (t.responseStart > 0 && t.requestStart >= 0) {
        this.current.calls += 1;
        this.current.serverMs += t.responseStart - t.requestStart;
      }
    });
  }
  start(step: string) {
    this.current = { step, calls: 0, serverMs: 0 };
    this.rows.push(this.current);
  }
  add(ms: number) {
    if (!this.current) return;
    this.current.calls += 1;
    this.current.serverMs += ms;
  }
}

/** MCP 도구 한 번 — JSON-RPC tools/call. 응답은 JSON이거나 SSE 한 줄이다 */
async function tool(
  page: Page,
  timer: Timer,
  projectId: string,
  access: string,
  name: string,
  args: Record<string, unknown>,
) {
  const started = performance.now();
  const response = await page.request.post(`/api/mcp/p/${projectId}`, {
    headers: {
      Authorization: `Bearer ${access}`,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
    },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  });
  timer.add(performance.now() - started);
  expect(response.status(), `${name} HTTP`).toBe(200);
  const raw = await response.text();
  const json = raw.trimStart().startsWith('{')
    ? JSON.parse(raw)
    : JSON.parse(
        raw
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5))
          .join(''),
      );
  const result = json.result;
  expect(result?.isError, `${name}: ${raw.slice(0, 400)}`).not.toBe(true);
  return (result.structuredContent ?? JSON.parse(result.content[0].text)) as Record<string, any>;
}

/** 왼쪽 메뉴는 접어 두고 옮겨 갈 때만 펼친다 — 펼침 → 고름 → 접힘 */
async function viaMenu(page: Page, link: string) {
  await page.getByRole('button', { name: '메뉴 펴기', exact: true }).click();
  await page.waitForTimeout(400);
  await page
    .getByRole('navigation', { name: '왼쪽 메뉴' })
    .getByRole('link', { name: link, exact: true })
    .click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '메뉴 접기', exact: true }).click();
}

const agentPanel = (page: Page) =>
  page
    .getByRole('region', { name: '에이전트', exact: true })
    .or(page.getByRole('dialog', { name: '에이전트', exact: true }));

/** 에이전트 패널을 잠깐 펼쳐 바뀐 묶음을 훑고 다시 접는다 */
async function peek(page: Page, look: (panel: ReturnType<typeof agentPanel>) => Promise<void>) {
  const button = page.getByRole('button', { name: '에이전트 패널', exact: true });
  const panel = agentPanel(page);
  await page.waitForTimeout(300);
  // 새로 불러온 뒤에는 열림 기억대로 저절로 열릴 수 있다 — 이미 열려 있으면 누르지 않는다
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(panel).toBeVisible();
  await look(panel);
  await page.waitForTimeout(1500);
  await panel.getByRole('button', { name: '에이전트 닫기', exact: true }).click();
  await expect(panel).toHaveCount(0);
}

export async function humanAgentFlow(
  context: BrowserContext,
  page: Page,
  tag: string,
  hooks: FlowHooks = {},
) {
  const scene = hooks.scene ?? (async () => {});
  const timer = new Timer();
  timer.watch(page);
  // 가상 인증기 — 기기가 계정을 찾아 주는 패스키, 사용자 확인됨
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId: device } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const email = `flow-${tag}@example.com`;
  const name = `민서 ${tag.slice(-4)}`;
  const projectName = `주문 관리 ${tag.slice(-4)}`;
  // 넓은 화면 첫 방문에 패널이 열리므로, 사람이 접어 두는 상태에서 시작한다
  await context.addInitScript(() => {
    if (localStorage.getItem('mlaa.agent.open') === null)
      localStorage.setItem('mlaa.agent.open', '0');
  });

  // ① 가입 — 메일로 받은 번호로 확인
  timer.start('① 가입 · 메일 인증');
  await scene(
    '가입-메일-인증',
    '가입 양식 — 메일로 받은 인증번호를 넣어 확인하고 조직 · 이름을 적는다',
  );
  await page.goto('/signup');
  await page.getByLabel('이메일').fill(email);
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();
  await page.getByLabel('인증번호').fill(await codeFor(email));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await expect(page.getByText('확인됨')).toBeVisible();
  await page.getByLabel('조직 이름').fill(`주문팀 ${tag.slice(-4)}`);
  await page.getByLabel('내 표시 이름').fill(name);
  await page.getByLabel('이용약관에 동의합니다').check();
  await page.getByLabel('만 14세 이상입니다').check();
  await page.getByRole('button', { name: '가입', exact: true }).click();

  // ② 패스키 — 소유자 계정 패스키 · 복구 코드 · 로그인 → 내 업무 계정 만들기 → 업무 계정 패스키
  timer.start('② 패스키 · 업무 계정');
  await scene('패스키', '소유자 계정 패스키를 등록하고 복구 코드를 보관한 뒤 패스키로 로그인한다');
  await page.getByRole('button', { name: '소유자 계정 패스키 등록' }).click();
  await page.getByLabel('복구 코드를 보관했습니다').check();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  await expect(page.getByRole('heading', { name: '내 업무 계정 만들기' })).toBeVisible();
  await scene(
    '업무-계정',
    '가입의 마지막 단계 — 내 업무 계정을 만들고 그 계정의 패스키를 따로 등록해 들어간다',
  );
  await page.getByRole('button', { name: '내 업무 계정 만들기' }).click();
  await expect(page.getByText('만들어짐 · 패스키 없음')).toBeVisible();
  // 한 기기에 두 계정의 패스키가 있으면 로그인 때 고르는 창이 뜬다 — 소유자 계정의 패스키는 다른 기기에 있는 것으로 친다
  const { credentials: ownerKeys } = await cdp.send('WebAuthn.getCredentials', {
    authenticatorId: device,
  });
  for (const key of ownerKeys)
    await cdp.send('WebAuthn.removeCredential', {
      authenticatorId: device,
      credentialId: key.credentialId,
    });
  const ownerKey = ownerKeys[0]!;
  await page.getByRole('button', { name: '업무 계정 패스키 등록' }).click();
  await expect(page.getByRole('heading', { name: '첫 접속(활성화)' })).toBeVisible();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '번호 받기' }).click();
  await expect(page.getByText('번호를 보냈습니다')).toBeVisible();
  await page.getByLabel('인증번호').fill(await codeFor(email, 1));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await page.getByRole('button', { name: '패스키 등록' }).click();
  await expect(page.getByRole('heading', { name: '로그인' })).toBeVisible();
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  await expect(page.getByRole('button', { name: '내 계정 메뉴' })).toBeVisible();
  const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };

  // ③ 프로젝트 등록 — 왼쪽 메뉴는 이때부터 접어 둔다
  timer.start('③ 프로젝트 등록');
  await scene('프로젝트-등록', '왼쪽 메뉴를 접고, 프로젝트를 만든다');
  await page.getByRole('button', { name: '메뉴 접기', exact: true }).click();
  await page.getByRole('button', { name: '프로젝트 만들기' }).click();
  await page.getByLabel('프로젝트 이름').fill(projectName);
  await page.getByRole('button', { name: '만들기', exact: true }).click();
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}/);
  const projectId = new URL(page.url()).pathname.split('/')[2]!;
  // 화면을 옮겨도 접힌 메뉴가 그대로다
  await expect(page.getByRole('button', { name: '메뉴 펴기', exact: true })).toBeVisible();

  // ④ 일정에 작업 하나 — 담당은 나
  timer.start('④ 작업 만들기 · 담당 지정');
  await scene(
    '작업-만들기',
    '일정(WBS)에 작업 하나를 만들고 담당을 나로 정한다 — 메뉴 펼침 → 고름 → 접힘',
  );
  await viaMenu(page, 'WBS · 일정');
  await page.getByRole('button', { name: '작업 더하기' }).click();
  const card = page.getByRole('region', { name: '새 작업' });
  await card.getByLabel('작업 이름').fill(WORK);
  await card.getByLabel('완료 기준').fill('주문을 날짜 차례로 보고, 상태로 거른다');
  await card.getByRole('button', { name: '저장' }).click();
  // 넓은 화면은 간트로 열린다 — 간트 · 네트워크에는 작업 이름 링크가 없으니(줄을 고르면 옆 상자) 표 보기에서 연다
  await page.getByRole('tab', { name: '표', exact: true }).click();
  await page.locator('#main').getByRole('link', { name: WORK }).first().click();
  await page.getByRole('button', { name: '담당 지정' }).click();
  // 나 = 구성원이 나 하나인 새 프로젝트의 담당 후보
  const pick = page.getByLabel('담당', { exact: true });
  const mine = (await pick.locator('option').allInnerTexts())
    .map((text) => text.trim())
    .find((text) => text && !text.includes('없음'))!;
  await pick.selectOption({ label: mine });
  await expect(page.getByText(`담당: ${mine}`)).toBeVisible();
  const workId = new URL(page.url()).pathname.split('/').at(-1)!;

  // ④-2 조직 소유자가 내 업무 계정에 이 프로젝트의 승인자 역할을 준다 — 결정 요청에 답하려면 승인 권한이 있어야 한다.
  // 소유자 계정의 패스키는 다른 기기(다른 창)에 있다
  timer.start('④-2 승인자 역할 받기');
  const ownerContext = await context
    .browser()!
    .newContext({ viewport: { width: 1440, height: 900 } });
  const ownerPage = await ownerContext.newPage();
  const ownerCdp = await ownerContext.newCDPSession(ownerPage);
  await ownerCdp.send('WebAuthn.enable');
  const { authenticatorId: ownerDevice } = await ownerCdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await ownerCdp.send('WebAuthn.addCredential', {
    authenticatorId: ownerDevice,
    credential: ownerKey,
  });
  await ownerPage.goto('/login');
  await ownerPage.getByRole('button', { name: '패스키로 로그인' }).click();
  await expect(ownerPage.getByRole('link', { name: '사용자 관리', exact: true })).toBeVisible();
  await ownerPage
    .getByRole('navigation', { name: '왼쪽 메뉴' })
    .getByRole('link', { name: '사용자 관리', exact: true })
    .click();
  await ownerPage
    .getByRole('table', { name: '계정 표' })
    .getByRole('row')
    .filter({ hasText: mine })
    .filter({ hasNotText: '소유자 계정' })
    .getByRole('link', { name: mine })
    .click();
  await ownerPage.getByRole('tab', { name: /^역할/ }).click();
  await ownerPage.getByRole('button', { name: '역할 주기' }).click();
  const grant = ownerPage.getByRole('region', { name: '역할 주기' });
  const projectRow = grant.getByRole('group', { name: '프로젝트 1' });
  if (!(await projectRow.count()))
    await grant.getByRole('button', { name: '프로젝트 더하기' }).click();
  await projectRow.getByLabel('프로젝트', { exact: true }).selectOption({ value: projectId });
  await projectRow.getByRole('checkbox', { name: /^승인자/ }).check();
  await grant.getByRole('button', { name: '저장', exact: true }).click();
  await expect(ownerPage.getByText('역할을 주었습니다')).toBeVisible();
  await ownerContext.close();

  // ⑤ 연결하는 법 → 동의 → 토큰
  timer.start('⑤ 연결 · 동의 · 토큰');
  await scene(
    '연결하는-법-동의',
    '프로젝트 설정의 에이전트 연결 — 연결하는 법을 읽고, 에이전트의 연결 요청에 패스키로 동의한다',
  );
  await viaMenu(page, '프로젝트 설정');
  await page.getByRole('tab', { name: /에이전트/ }).click();
  await expect(page.locator('details', { has: page.getByText('연결하는 법') })).toHaveAttribute(
    'open',
    '',
  );
  await page.waitForTimeout(1500);
  // 에이전트(프로그램)가 여는 주소 — 돌아갈 주소는 시험이 가로채 받는다
  await context.route(`${BACK}**`, (route) =>
    route.fulfill({
      contentType: 'text/plain; charset=utf-8',
      body: '연결됨 — 이 창은 닫아도 됩니다',
    }),
  );
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const origin = new URL(page.url()).origin;
  const authorize = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT,
    redirect_uri: BACK,
    scope: 'mcp:read mcp:write',
    state: tag,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: `${origin}/api/mcp/p/${projectId}`,
  });
  await page.goto(`/api/oauth2/authorize?${authorize.toString()}`);
  await expect(page.getByRole('heading', { name: '에이전트 연결 동의' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('checkbox', { name: /^쓰기/ }).check();
  await page.getByLabel('연결 이름').fill('내 노트북의 에이전트');
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: '패스키로 확인하고 허락' }).click();
  await page.waitForURL(new RegExp(`^${BACK}\\?code=.+state=${tag}`));
  const code = new URL(page.url()).searchParams.get('code')!;
  const started = performance.now();
  const tokenResponse = await page.request.post('/api/oauth2/token', {
    form: {
      grant_type: 'authorization_code',
      client_id: CLIENT,
      code,
      redirect_uri: BACK,
      code_verifier: verifier,
    },
  });
  timer.add(performance.now() - started);
  expect(tokenResponse.status()).toBe(200);
  const tokens = (await tokenResponse.json()) as { access_token: string; refresh_token: string };
  let access = tokens.access_token;
  const call = (toolName: string, args: Record<string, unknown>) =>
    tool(page, timer, projectId, access, toolName, args);
  const agent = hooks.agent;
  const mcpUrl = `${origin}/api/mcp/p/${projectId}`;
  if (agent) await agent.connect(mcpUrl, access);
  await page.goto(`/projects/${projectId}`);
  await expect(page.getByRole('heading', { name: '프로젝트 대시보드' })).toBeVisible();
  const said: Record<string, unknown> = {};

  // ⑥ 에이전트 — 다음 작업 받기
  timer.start('⑥ next_work');
  await scene('AI-next-work', '에이전트가 MCP로 다음 작업을 받는다 — 사람이 만든 작업이 나온다');
  if (agent) said.next = await agent.ask(SAY.next);
  else expect(JSON.stringify(await call('next_work', {}))).toContain(WORK);
  await peek(page, async (panel) => {
    await expect(
      panel
        .getByRole('table', { name: '지금 시작할 수 있는 일' })
        .getByRole('link', { name: WORK }),
    ).toBeVisible();
  });

  // ⑦ 에이전트 — 요구 초안 · 추적 링크
  timer.start('⑦ record_create · trace_link_create');
  await scene(
    '초안-링크-쓰기',
    '에이전트가 요구 초안을 쓰고 작업에서 그 요구로 추적 링크를 잇는다 — 사람은 요구 목록에서 새 초안을 본다',
  );
  if (agent) said.draft = await agent.ask(SAY.draft);
  else {
    const area = await call('record_create', {
      kind: '요구사항 문서',
      title: '주문 조회',
      field_values: { 'rg.status': '후보' },
      mode: 'confirm',
      request_id: `area-${tag}`,
    });
    const requirement = await call('record_create', {
      kind: '요구',
      title: REQ,
      field_values: {
        'req.class': '기능',
        'req.status': '후보',
        'req.group': area.id,
        'req.order': 1,
        aci_lines: [
          {
            client_line_key: 'a1',
            'aci.text': AC,
            'aci.line_no': '1',
            'aci.line_kind': '수용 기준',
            'aci.moscow': '필수',
            'aci.cleanup': '정리 전',
          },
        ],
      },
      mode: 'confirm',
      request_id: `req-${tag}`,
    });
    await call('trace_link_create', {
      from_id: workId,
      to_id: requirement.id,
      to_ver: 1,
      kind: '관련',
      mode: 'confirm',
      request_id: `link-${tag}`,
    });
  }
  // 사람 — 요구 목록에 새 초안이 생겼다
  await viaMenu(page, '요구사항');
  await expect(
    page.getByRole('table', { name: '요구 표' }).getByRole('button', { name: REQ }),
  ).toBeVisible();
  await page.waitForTimeout(1200);
  // 확인용 조회(시간에 넣지 않음) — 요구 상세로 갈 아이디
  const found = await tool(page, new Timer(), projectId, access, 'record_list', {
    kind: '요구',
    q: REQ,
  });
  const requirementId = JSON.stringify(found).match(/"id":"([0-9a-f-]{36})"/)![1]!;

  // ⑧ 에이전트 — 작업 상태 고침
  timer.start('⑧ record_update');
  await scene(
    '상태-고침',
    '에이전트가 작업을 「진행 중」으로 고친다 — 사람은 일정에서 작업 상태를 본다',
  );
  if (agent) said.status = await agent.ask(SAY.status);
  else {
    const work = await call('record_get', { record_id: workId });
    await call('record_update', {
      record_id: workId,
      base_version: work.version,
      title: WORK,
      field_values: { ...work.field_values, 'wbs.status': '진행 중' },
      mode: 'confirm',
      request_id: `work-${tag}`,
    });
  }
  await viaMenu(page, 'WBS · 일정');
  await expect(
    page.locator('#main').getByRole('button', { name: new RegExp(`${WORK} .*· 진행 중$`) }),
  ).toBeVisible();
  await page.waitForTimeout(1200);

  // ⑨ 결정 요청 주고받기
  timer.start('⑨ 결정 요청 올림');
  await scene(
    '결정-요청-올림',
    '에이전트가 작업을 막는 결정 요청을 올린다 — 사람은 패널을 펼쳐 답할 결정 요청을 본다',
  );
  if (agent) said.question = await agent.ask(SAY.question);
  else {
    const blocked = await call('record_get', { record_id: workId });
    await call('record_create', {
      kind: '결정 요청',
      title: '주문 목록의 한 쪽 줄 수',
      field_values: {
        'ji.question': QUESTION,
        'ji.class': '화면',
        'ji.kind': '제품 동작',
        'ji.blocks': workId,
        'ji.blocks_ver': blocked.version,
        'ji.reco': 1,
        opt_lines: [
          {
            client_line_key: 'o1',
            'opt.no': '1',
            'opt.name': '25줄',
            'opt.effect': '한 화면에 들어온다',
          },
          {
            client_line_key: 'o2',
            'opt.no': '2',
            'opt.name': '100줄',
            'opt.effect': '넘기기가 줄지만 느려진다',
          },
        ],
        jb_lines: [
          {
            client_line_key: 'b1',
            'jb.no': '1',
            'jb.text': '다른 목록 화면은 25줄씩 보인다',
            'jb.mark': '확인함',
          },
        ],
      },
      mode: 'confirm',
      request_id: `dq-${tag}`,
    });
  }
  // 패널은 펼칠 때 다시 읽지 않는다(머리줄 건수와 같은 조회가 떠 있음) — 사람이 브라우저로 돌아와 새로 불러온 것으로 둔다
  await page.reload({ waitUntil: 'networkidle' });
  await peek(page, async (panel) => {
    await panel.getByRole('button', { name: /^내 차례/ }).click();
    await expect(panel.getByRole('table', { name: '답할 결정 요청' })).toContainText(QUESTION);
  });

  timer.start('⑩ 사람이 답함');
  await scene(
    '결정-요청-답함',
    '사람이 패널의 「답할 결정 요청」에서 결정 요청으로 가 일괄 응답으로 답한다',
  );
  await page.getByRole('button', { name: '에이전트 패널', exact: true }).click();
  await agentPanel(page)
    .getByRole('table', { name: '답할 결정 요청' })
    .getByRole('link')
    .first()
    .click();
  await page.getByRole('link', { name: /^일괄 응답/ }).click();
  await expect(page.getByRole('heading', { name: '일괄 응답' })).toBeVisible();
  const group = page.getByRole('group', { name: new RegExp(QUESTION) });
  await group.getByRole('radio', { name: /^25줄/ }).check();
  await group.getByLabel('덧붙이는 말').fill('다른 목록과 맞춘다');
  await page.getByRole('button', { name: '보내기' }).click();
  await expect(page.getByRole('heading', { name: '보낸 결과' })).toBeVisible();

  // 사람이 터미널에서 한 줄로 알리면, 에이전트는 다음 일에서 막힘이 풀린 작업을 다시 받아 이어 간다
  timer.start('⑪ 알림을 받아 이어 감');
  await scene(
    '알림-받아-이어-감',
    '사람이 「결정 답했어, 이어가」라고 알리고, 에이전트가 next_work로 막힘이 풀린 작업을 다시 받는다',
  );
  let answered: unknown;
  if (agent) answered = said.answer = await agent.ask(SAY.answer);
  else {
    answered = await call('next_work', {});
    expect(JSON.stringify(answered)).toContain(workId);
  }

  // ⑫ 끊겼다 다시 붙음 — 세션이 끝나고 새로 붙어도 서버의 작업 줄 · 결정 요청에서 이어 받는다
  timer.start('⑫ 다시 붙어 이어 받기');
  await scene(
    '다시-붙어-이어-받기',
    '에이전트 세션을 끝냈다가 새로 붙는다 — 새로 고침 토큰으로 다시 들어와 next_work · work_status로 하던 일을 이어 받는다',
  );
  if (agent) await agent.disconnect();
  const again = performance.now();
  const refreshed = await page.request.post('/api/oauth2/token', {
    form: { grant_type: 'refresh_token', client_id: CLIENT, refresh_token: tokens.refresh_token },
  });
  timer.add(performance.now() - again);
  expect(refreshed.status()).toBe(200);
  access = ((await refreshed.json()) as { access_token: string }).access_token;
  let resumed: unknown;
  let status: unknown;
  if (agent) {
    await agent.connect(mcpUrl, access);
    resumed = said.resume = await agent.ask(SAY.resume);
  } else {
    resumed = await call('next_work', {});
    status = await call('work_status', { record_id: workId });
    // 답이 달리면 결정 요청이 작업을 더 막지 않는다 — 에이전트는 「풀렸다」를 다음 일에서 안다(고른 답 자체를 읽는 도구는 없다)
    expect(JSON.stringify(resumed)).toContain(workId);
  }

  // ⑪ 화면에서 확인 — 패널 · 버전 기록의 들어온 길 · 문서 보기
  timer.start('⑬ 화면 확인');
  await scene(
    '패널-훑어보기',
    '사람이 패널을 펼쳐 바뀐 표(모드 상태 · 지금 시작할 수 있는 일)를 훑고 접는다',
  );
  await page.goto(`/projects/${projectId}`);
  await peek(page, async (panel) => {
    await expect(panel.getByText(/모드 상태/)).toBeVisible();
  });
  await scene('버전-기록', '요구의 버전 이력 — 만든 길이 에이전트로 남았다');
  await page.goto(`/projects/${projectId}/requirements/${requirementId}`);
  await page.getByRole('tab', { name: '이력', exact: true }).click();
  await page.getByRole('tab', { name: /^버전/ }).click();
  const versions = page.getByRole('table', { name: '버전 이력' });
  await expect(versions.getByRole('cell', { name: 'MCP', exact: true }).first()).toBeVisible();
  const origin1 = await versions.innerText();
  await page.waitForTimeout(1500);
  await scene('문서-보기-반영', '요구사항 문서 보기 — 에이전트가 쓴 요구가 종이 모양으로 반영됐다');
  await viaMenu(page, '요구사항');
  await page.getByRole('button', { name: '문서로 보기' }).click();
  await expect(
    page.getByRole('article', { name: '요구사항 정의서' }).getByText(REQ).first(),
  ).toBeVisible();
  await page.waitForTimeout(1500);
  await scene('끝', '');

  return {
    timings: timer.rows,
    answered,
    resumed,
    status,
    said,
    origin: origin1,
    projectId,
    workId,
  };
}
