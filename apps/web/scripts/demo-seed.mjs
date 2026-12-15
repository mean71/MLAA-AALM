// 시연 자료 싣기 — 자료 파일(JSON)을 읽어 서비스의 화면 · API로만 싣는다. DB에 직접 넣지 않는다.
// 계정마다 브라우저 창(맥락) 하나와 가상 인증기(패스키)를 두고, 가입 · 첫 접속은 화면으로, 나머지 쓰기는 그 계정의 로그인 세션으로 API를 부른다.
// 승인은 화면과 같이 도전값 → 패스키 서명 → 승인 기록으로 한다. 요구를 쓴 계정과 승인하는 계정은 다르다.
// 다시 돌리면 이미 된 것은 건너뛴다 — 계정의 패스키와 만든 기록 ID는 상태 파일(--state)에 남긴다. 상태 파일은 비밀이다(공유 · 커밋 금지).
// --relink <계정 열쇠>: 다 실은 뒤 그 업무 계정을 사람에게 넘긴다 — 소유자가 연결을 끊고 같은 구성원으로 다시 이어(계정 복구 길) 활성화 링크를
// 그 구성원의 메일로 보낸다. 사람은 자기 기기에서 첫 접속으로 패스키를 등록한다. 넘긴 계정은 이 스크립트가 다시 쓰지 않는다.
// 쓰는 법: docs/로컬-시연.md 「시연 자료 싣기」
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import {
  changeOf,
  designBatches,
  designItem,
  designOrder,
  designRecordId,
  resolveRefs,
  managementDigest,
  parseArgs,
  requirementDone,
  requirementFields,
  summaryLine,
  validateSeed,
  versionsBeforeRecheck,
} from './demo-seed-plan.mjs';

const started = Date.now();
const log = (text) =>
  console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s] ${text}`);

const options = parseArgs(process.argv.slice(2));
const data = JSON.parse(readFileSync(options.data, 'utf8'));
// 설계 기록만 든 자료처럼 요구 절이 없는 자료도 싣는다
data.areas ??= [];
data.requirements ??= [];
const problems = validateSeed(data);
if (problems.length) {
  console.error(`자료 파일에 문제가 ${problems.length}개 — 싣지 않는다`);
  for (const p of problems) console.error(` · ${p}`);
  process.exit(1);
}
const state = existsSync(options.state)
  ? JSON.parse(readFileSync(options.state, 'utf8'))
  : { base: options.base, accounts: {}, ids: {} };
if (state.base !== options.base) {
  throw new Error(
    `상태 파일의 주소(${state.base})가 --base와 다르다 — 주소마다 상태 파일을 따로 둔다`,
  );
}
const saveState = () => {
  mkdirSync(path.dirname(options.state), { recursive: true });
  writeFileSync(options.state, JSON.stringify(state, null, 1));
};
const emailOf = (account) => `${account.email}@${data.email_domain ?? 'example.com'}`;
const approverKey = data.approver ?? 'approver';
const accountsByKey = new Map(data.accounts.map((a) => [a.key, a]));

const handedOver = Object.entries(state.accounts)
  .filter(([, account]) => account.handed_over)
  .map(([key]) => key);
if (handedOver.length && !options.relink) {
  throw new Error(
    `사람에게 넘긴 계정이 있다(${handedOver.join(' · ')}) — 그 계정의 패스키는 이제 사람의 기기에 있어 다시 싣지 않는다. 빈 DB에서 새 상태 파일로 싣는다`,
  );
}

const browser = await chromium.launch({ channel: 'chrome', headless: !options.headed });
const sessions = new Map();

// ── 메일(인증번호 · 활성화 링크) ─────────────────────────────────────
let prompt;
async function mailBodies(page, email) {
  const response = await page.request.get(
    `${options.base}/api/dev/mails?to=${encodeURIComponent(email)}`,
  );
  if (!response.ok()) {
    throw new Error(
      `보낸 메일 보기(로컬 서버 전용)를 읽지 못했다 — HTTP ${response.status()}. 시연 환경이면 --mail prompt`,
    );
  }
  return (await response.json()).mails.map((mail) => mail.body);
}
/** 그 주소로 새로 온 메일에서 값을 꺼낸다 — before: 요청 전 메일 수 */
async function fromMail(page, email, before, pick, ask) {
  if (options.mail === 'prompt') {
    prompt ??= readline.createInterface({ input: process.stdin, output: process.stdout });
    return (await prompt.question(`${ask}(${email}): `)).trim();
  }
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const bodies = await mailBodies(page, email);
    if (bodies.length > before) {
      const value = pick(bodies[0]);
      if (value) return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${email}로 온 메일에서 ${ask}를 찾지 못했다`);
}
const mailCount = async (page, email) =>
  options.mail === 'dev' ? (await mailBodies(page, email)).length : 0;
const codeIn = (body) => body.match(/(?<![\w#/-])\d{6,8}(?![\w-])/)?.[0];
const activationIn = (body) => body.match(/activate#([^\s"\\]+)/)?.[1];

// ── 계정의 창 · 패스키 ──────────────────────────────────────────────
async function openWindow(key) {
  const context = await browser.newContext({
    baseURL: options.base,
    locale: 'ko-KR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  for (const credential of state.accounts[key]?.credentials ?? []) {
    await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
  }
  const session = { key, context, page, cdp, authenticatorId };
  sessions.set(key, session);
  return session;
}
/** 패스키(서명 횟수 포함)를 상태 파일에 남긴다 — 다음 실행에서 같은 계정으로 로그인한다 */
async function keepCredentials(session) {
  const { credentials } = await session.cdp.send('WebAuthn.getCredentials', {
    authenticatorId: session.authenticatorId,
  });
  state.accounts[session.key] = { ...state.accounts[session.key], credentials };
  saveState();
}
async function login(session) {
  const { page } = session;
  await page.goto('/login');
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  await enterHome(page);
}

// 소유자 계정은 로그인한 뒤 가입의 마지막 단계(내 업무 계정 만들기)에 머문다 — 그 화면이 보여도 로그인은 끝난 것이라
// 홈으로 옮겨 이어 간다. 업무 계정은 자료의 계정 목록대로 사용자 발급에서 만든다.
async function enterHome(page) {
  const menu = page.getByRole('button', { name: '내 계정 메뉴' });
  const lastStep = page.getByRole('heading', { name: '내 업무 계정 만들기' });
  await menu.or(lastStep).first().waitFor({ timeout: 30_000 });
  if (await lastStep.isVisible()) {
    await page.goto('/');
    await menu.waitFor({ timeout: 30_000 });
  }
}

// ── API(그 계정의 세션으로) ─────────────────────────────────────────
async function api(session, method, url, body, allow = [], idempotencyKey) {
  const result = await session.page.evaluate(
    async ({ method, url, body, idempotencyKey }) => {
      const xsrf = document.cookie
        .split(';')
        .map((part) => part.trim().split('='))
        .find(([name]) => name === 'XSRF-TOKEN');
      const headers = { Accept: 'application/json, application/problem+json' };
      if (method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        headers['Idempotency-Key'] = idempotencyKey ?? crypto.randomUUID();
        headers['X-XSRF-TOKEN'] = xsrf ? decodeURIComponent(xsrf.slice(1).join('=')) : '';
      }
      const response = await fetch(url, {
        method,
        headers,
        credentials: 'include',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { raw: text.slice(0, 300) };
      }
      return { status: response.status, json };
    },
    { method, url: `/api/v1${url}`, body, idempotencyKey },
  );
  if (result.status >= 400 && !allow.includes(result.status)) {
    const error = new Error(
      `${session.key}: ${method} ${url} → ${result.status} ${JSON.stringify(result.json).slice(0, 400)}`,
    );
    error.status = result.status;
    throw error;
  }
  return result;
}
const get = async (session, url) => (await api(session, 'GET', url)).json;
async function getAll(session, url) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const sep = url.includes('?') ? '&' : '?';
    const body = await get(session, `${url}${sep}page=${page}&size=100`);
    items.push(...(body.items ?? []));
    if (!body.total || items.length >= body.total || !body.items?.length) return items;
  }
}

/** 패스키로 승인 — 화면의 승인과 같다: 도전값 → 패스키 서명 → 승인 기록. 승인 ID를 돌려준다 */
async function approve(session, target) {
  const { status, json } = await session.page.evaluate(async (target) => {
    const b64 = (buffer) =>
      btoa(String.fromCharCode(...new Uint8Array(buffer)))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
    const bytes = (text) => {
      const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
      const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
      return Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer;
    };
    const xsrf = () => {
      const found = document.cookie
        .split(';')
        .map((part) => part.trim().split('='))
        .find(([name]) => name === 'XSRF-TOKEN');
      return found ? decodeURIComponent(found.slice(1).join('=')) : '';
    };
    const post = async (url, body) => {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json, application/problem+json',
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
          'X-XSRF-TOKEN': xsrf(),
        },
        body: JSON.stringify(body),
      });
      return { status: response.status, json: await response.json().catch(() => null) };
    };
    const challenge = await post('/api/v1/approval-challenges', target);
    if (challenge.status >= 400) return challenge;
    const key = challenge.json.public_key;
    const credential = await navigator.credentials.get({
      publicKey: {
        challenge: bytes(key.challenge),
        rpId: key.rpId,
        timeout: key.timeout,
        userVerification: key.userVerification,
        allowCredentials: key.allowCredentials?.map((item) => ({
          type: item.type,
          id: bytes(item.id),
        })),
      },
    });
    const response = credential.response;
    return post('/api/v1/approvals', {
      challenge_id: challenge.json.id,
      credential: {
        id: credential.id,
        rawId: b64(credential.rawId),
        type: 'public-key',
        response: {
          clientDataJSON: b64(response.clientDataJSON),
          authenticatorData: b64(response.authenticatorData),
          signature: b64(response.signature),
          userHandle: response.userHandle ? b64(response.userHandle) : undefined,
        },
        clientExtensionResults: {},
      },
      ...(target.role_id ? { role_id: target.role_id } : {}),
    });
  }, target);
  if (status >= 400) {
    throw new Error(
      `${session.key}: 승인 ${target.target_kind} → ${status} ${JSON.stringify(json).slice(0, 300)}`,
    );
  }
  return json.id;
}

// ── 가입 · 발급 · 첫 접속(화면) ─────────────────────────────────────
async function signupOwner(owner) {
  const session = await openWindow(owner.key);
  const { page } = session;
  const email = emailOf(owner);
  await page.goto('/signup');
  await page.getByLabel('이메일').fill(email);
  const before = await mailCount(page, email);
  await page.getByRole('button', { name: '번호 받기' }).click();
  await page.getByText('번호를 보냈습니다').waitFor();
  await page.getByLabel('인증번호').fill(await fromMail(page, email, before, codeIn, '인증번호'));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await page.getByText('확인됨').waitFor();
  await page.getByLabel('조직 이름').fill(data.organization.name);
  await page.getByLabel('내 표시 이름').fill(owner.name);
  await page.getByLabel('이용약관에 동의합니다').check();
  await page.getByLabel('만 14세 이상입니다').check();
  await page.getByRole('button', { name: '가입', exact: true }).click();
  await page.getByRole('button', { name: '소유자 계정 패스키 등록' }).click();
  await page.getByLabel('복구 코드를 보관했습니다').check();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  await enterHome(page);
  await keepCredentials(session);
  return session;
}

async function activate(account, activationCode) {
  const session = sessions.get(account.key) ?? (await openWindow(account.key));
  const { page } = session;
  try {
    return await activateSteps(account, activationCode, session);
  } catch (error) {
    const shot = path.join(
      path.dirname(path.resolve(options.state)),
      `seed-fail-${account.key}.png`,
    );
    await page.screenshot({ path: shot }).catch(() => {});
    throw new Error(`${account.name} 첫 접속 실패(화면 ${shot}): ${error.message}`);
  }
}

async function activateSteps(account, activationCode, session) {
  const { page } = session;
  const email = emailOf(account);
  await page.goto(`/activate#${activationCode}`);
  await page.getByRole('heading', { name: '첫 접속(활성화)' }).waitFor();
  await page.getByRole('button', { name: '다음' }).click();
  const before = await mailCount(page, email);
  await page.getByRole('button', { name: '번호 받기' }).click();
  await page.getByText('번호를 보냈습니다').waitFor();
  await page.getByLabel('인증번호').fill(await fromMail(page, email, before, codeIn, '인증번호'));
  await page.getByRole('button', { name: '번호 확인' }).click();
  await page.getByRole('heading', { name: '패스키 등록' }).waitFor();
  await page.getByRole('button', { name: '패스키 등록' }).click();
  await page.getByRole('heading', { name: '로그인' }).waitFor();
  await keepCredentials(session);
  await page.getByRole('button', { name: '패스키로 로그인' }).click();
  await page.getByRole('button', { name: '내 계정 메뉴' }).waitFor({ timeout: 30_000 });
  return session;
}

/** 역할 주기(승인 전용 역할) — 화면과 같이 입력 지문을 패스키 승인에 묶는다 */
async function grantApprovalRole(owner, subjectId, roleName) {
  const role = (await getAll(owner, '/org/roles')).find((r) => r.name === roleName);
  const grant = grantFor(role);
  const input = {
    subject_id: subjectId.toLowerCase(),
    role_id: role.id.toLowerCase(),
    role_ver: role.version,
    scope_kind: grant.scope_kind,
    scope_prj_id: grant.scope_project_id?.toLowerCase() ?? null,
  };
  const approvalId = await approve(owner, {
    target_kind: '역할 할당',
    role_id: input.role_id,
    target_version: 1,
    ...(input.scope_prj_id ? { project_id: input.scope_prj_id } : {}),
    request_digest: managementDigest(input),
  });
  const { scope_prj_id, ...rest } = input;
  await api(owner, 'POST', '/org/role-grants', {
    ...rest,
    ...(scope_prj_id ? { scope_prj_id } : {}),
    approval_id: approvalId,
  });
  bump('역할 주기');
}

// ── 싣기 ────────────────────────────────────────────────────────────
let projectForGrants;
/** 역할의 범위 — 역할이 조직 범위로만 통하면 조직, 아니면 시연 프로젝트 */
function grantFor(role) {
  return role.scope === '조직'
    ? { scope_kind: '조직' }
    : { scope_kind: '프로젝트', scope_project_id: projectForGrants };
}
const counts = {};
const bump = (name) => (counts[name] = (counts[name] ?? 0) + 1);

/**
 * 계정 넘기기 — 다 실은 뒤, 가상 패스키로 만든 업무 계정을 사람의 기기로 옮긴다. 소유자가 그 계정의 연결을 끊고(옛 패스키 · 세션 · 쓰지 않은
 * 코드가 무효) 같은 구성원으로 다시 이어(다른 길로 본인을 확인했다는 표시) 새 활성화 링크를 그 구성원의 메일로 보낸다 — 계정 복구와 같은 길.
 * 역할 할당은 계정에 남는다. 사람은 링크를 자기 기기에서 열어 이메일 인증번호와 기기 패스키로 첫 접속을 마친다.
 */
async function handOver(key) {
  const account = accountsByKey.get(key);
  if (!account) throw new Error(`자료에 없는 계정 ${key}`);
  if (account.role === '소유자') {
    throw new Error(
      '소유자 계정은 연결을 끊어 다시 잇지 못한다 — 소유자의 기기 패스키는 주인 인증 수단 복구로만 등록한다(아직 없음)',
    );
  }
  const accountId = state.accounts[key]?.account_id;
  const memberId = state.accounts[key]?.member_id;
  if (!accountId || !memberId)
    throw new Error(`${account.name}: 상태 파일에 계정 · 구성원 ID가 없다 — 먼저 싣는다`);
  const ownerAccount = data.accounts.find((a) => a.role === '소유자');
  if (!state.accounts[ownerAccount.key]?.credentials?.length) {
    throw new Error('소유자 계정의 패스키가 상태 파일에 없다 — 먼저 싣는다');
  }
  const owner = await openWindow(ownerAccount.key);
  await login(owner);
  const email = emailOf(account);
  const detail = await get(owner, `/org/accounts/${accountId}`);
  if (detail.linked) {
    await api(owner, 'POST', `/org/accounts/${accountId}/unlink`, {});
  }
  const before = await mailCount(owner.page, email);
  await api(owner, 'POST', `/org/accounts/${accountId}/link`, {
    member_id: memberId,
    confirmed_out_of_band: true,
    send_link_mail: true,
  });
  state.accounts[key] = { ...state.accounts[key], credentials: [], handed_over: true };
  saveState();
  await keepCredentials(owner);
  log(`${account.name} — 연결을 끊고 다시 이었다. 활성화 링크를 ${email}로 보냈다`);
  if (options.mail === 'dev') {
    const code = await fromMail(owner.page, email, before, activationIn, '활성화 링크의 # 뒤 코드');
    log(`발표 기기의 브라우저에서 열 주소: ${options.base}/activate#${code}`);
    log(`인증번호는 ${options.base}/dev/mail(로컬 보낸 메일 보기)에서 읽는다`);
  } else {
    log('그 구성원의 메일함에서 활성화 링크를 발표 기기의 브라우저로 연다');
  }
}

async function loadAll() {
  log(`싣기 시작 — ${options.base} · 자료 ${path.basename(options.data)} · 메일 ${options.mail}`);
  const ownerAccount = data.accounts.find((a) => a.role === '소유자');
  let owner;
  if (state.accounts[ownerAccount.key]?.credentials?.length) {
    owner = await openWindow(ownerAccount.key);
    await login(owner);
    log('소유자 계정 로그인(이미 있음)');
  } else {
    owner = await signupOwner(ownerAccount);
    bump('가입');
    log(`가입 — 조직 「${data.organization.name}」 · 소유자 계정`);
  }

  // 프로젝트
  const projects = await getAll(owner, '/projects');
  let project = projects.find((p) => p.name === data.project.name);
  if (!project) {
    project = (
      await api(owner, 'POST', '/projects', {
        name: data.project.name,
        ...(data.project.type ? { type: data.project.type } : {}),
      })
    ).json;
    bump('프로젝트');
  }
  const projectId = project.id;
  state.ids.project = projectId;
  saveState();
  log(`프로젝트 「${data.project.name}」`);

  // 팀
  const teams = new Map((await getAll(owner, '/org/teams')).map((t) => [t.name, t]));
  for (const name of data.teams ?? []) {
    if (!teams.has(name)) {
      teams.set(name, (await api(owner, 'POST', '/org/teams', { name })).json);
      bump('팀');
    }
  }

  // 구성원 계정 — 발급(역할을 붙여) → 활성화 링크 → 첫 접속(패스키)
  const roles = new Map((await getAll(owner, '/org/roles')).map((r) => [r.name, r]));
  projectForGrants = projectId;
  const grantOf = (name) => {
    const role = roles.get(name);
    if (!role) throw new Error(`조직에 역할 「${name}」이 없다`);
    return { role_id: role.id, ...grantFor(role) };
  };
  for (const account of data.accounts.filter((a) => a.role !== '소유자')) {
    if (state.accounts[account.key]?.credentials?.length) {
      await login(await openWindow(account.key));
      log(`${account.name} 로그인(이미 있음)`);
      continue;
    }
    const email = emailOf(account);
    const approvalOnly = roles.get(account.role)?.role_class === '승인 전용';
    let before = await mailCount(owner.page, email);
    let accountId = state.accounts[account.key]?.account_id;
    if (accountId) {
      // 지난 실행이 발급 뒤 첫 접속 전에 멈췄다 — 쓰지 않은 활성화 코드를 다시 보낸다(계정을 새로 만들지 않는다)
      const codes = await getAll(owner, `/org/accounts/${accountId}/activation-codes`);
      const unused = codes.find((c) => !c.used_at && !c.revoked_at);
      if (!unused)
        throw new Error(`${account.name}: 쓰지 않은 활성화 코드가 없다 — 빈 DB에서 다시 싣는다`);
      before = await mailCount(owner.page, email);
      await api(owner, 'POST', `/org/activation-codes/${unused.id}/resend`, {
        send_link_mail: true,
      });
    } else {
      // 지난 실행이 구성원만 만들고 멈췄으면 그 구성원을 쓴다
      const member =
        (await getAll(owner, '/org/members')).find((m) => m.name === account.name) ??
        (await api(owner, 'POST', '/org/members', { name: account.name, email })).json;
      // 승인 전용 역할은 발급에 붙이지 않는다 — 첫 접속 뒤 역할 주기(패스키 확인)로 준다
      const created = (
        await api(owner, 'POST', '/org/accounts', {
          role_grants: [grantOf('조직 구성원'), ...(approvalOnly ? [] : [grantOf(account.role)])],
        })
      ).json;
      accountId = created.id;
      state.accounts[account.key] = { account_id: created.id, member_id: member.id };
      saveState();
      await api(owner, 'POST', `/org/accounts/${created.id}/link`, {
        member_id: member.id,
        confirmed_out_of_band: true,
        send_link_mail: true,
      });
    }
    const code = await fromMail(owner.page, email, before, activationIn, '활성화 링크의 # 뒤 코드');
    await activate(account, code);
    if (approvalOnly) await grantApprovalRole(owner, accountId, account.role);
    bump('계정');
    log(`${account.name} — ${account.role} 계정 발급 · 첫 접속 · 패스키`);
  }

  // 승인 전용 역할이 아직 없는 계정(지난 실행이 주기 전에 멈춤)
  for (const account of data.accounts) {
    if (roles.get(account.role)?.role_class !== '승인 전용') continue;
    const id = state.accounts[account.key]?.account_id;
    const grants = await getAll(owner, '/org/role-grants');
    const has = grants.some(
      (g) => g.subject_id === id && g.role_id === roles.get(account.role).id && !g.revoked_at,
    );
    if (id && !has) await grantApprovalRole(owner, id, account.role);
  }

  // 팀 소속(이미 있으면 건너뜀)
  const members = await getAll(owner, '/org/members');
  for (const account of data.accounts.filter((a) => a.team)) {
    const team = (await getAll(owner, '/org/teams')).find((t) => t.name === account.team);
    const member = members.find((m) => m.name === account.name);
    if (!team || !member) continue;
    if ((team.memberships ?? []).some((m) => m.member_id === member.id && !m.left_at)) continue;
    await api(owner, 'POST', `/org/teams/${team.id}/memberships`, { member_id: member.id });
    bump('팀 소속');
  }
  log('팀 · 소속');

  const as = (key) => {
    const session = sessions.get(key);
    if (!session) throw new Error(`계정 ${key}의 창이 없다`);
    return session;
  };

  // 기능 영역
  const areaIds = {};
  const areaRows = data.areas.length
    ? await getAll(
        as(data.areas[0].author),
        `/projects/${projectId}/requirement-areas?include_discarded=true`,
      )
    : [];
  for (const area of data.areas) {
    const found = areaRows.find((row) => row.title === area.name || row.name === area.name);
    if (found) {
      areaIds[area.key] = found.id;
      continue;
    }
    const made = await api(as(area.author), 'POST', `/projects/${projectId}/records`, {
      kind: '요구사항 문서',
      title: area.name,
      field_values: { 'rg.status': '후보', 'rg.order': area.order },
    });
    areaIds[area.key] = made.json.id;
    bump('기능 영역');
  }
  state.ids.areas = areaIds;
  saveState();
  log(`기능 영역 ${data.areas.length}`);

  // 요구 — 버전을 차례로(만들기 → 고치기)
  const listRows = async () =>
    new Map(
      (await getAll(owner, `/projects/${projectId}/requirements?include_discarded=true`)).map(
        (row) => [row.title, row],
      ),
    );
  let rows = await listRows();
  const reqIds = {};
  for (const req of data.requirements) {
    const writer = as(req.author);
    const title = req.versions[0].title;
    let row = rows.get(title);
    if (!row) {
      const made = await api(writer, 'POST', `/projects/${projectId}/records`, {
        kind: '요구',
        title,
        field_values: requirementFields(req, 0, areaIds[req.area]),
        ...(req.versions[0].description ? { description: req.versions[0].description } : {}),
      });
      row = { id: made.json.id, version: 1 };
      bump('요구');
      bump('버전');
    }
    reqIds[req.key] = row.id;
    for (let index = row.version; index < versionsBeforeRecheck(req); index += 1) {
      const current = await get(writer, `/records/${row.id}`);
      const version = req.versions[index];
      await api(writer, 'PUT', `/records/${row.id}`, {
        base_version: current.version,
        title: version.title,
        field_values: requirementFields(
          req,
          index,
          areaIds[req.area],
          current.field_values?.aci_lines ?? [],
        ),
        ...(version.description ? { description: version.description } : {}),
      });
      bump('버전');
    }
  }
  state.ids.requirements = reqIds;
  saveState();
  log(`요구 ${data.requirements.length} · 버전`);

  // 추적 링크 — 승인 전에 잇는다(가리키는 요구가 변경 요청으로 새 승인본이 되면 재확인 대상이 열린다)
  for (const link of data.trace_links ?? []) {
    const from = reqIds[link.from];
    const to = reqIds[link.to];
    const out = await get(
      as(data.requirements.find((r) => r.key === link.from).author),
      `/records/${from}/trace-links?direction=out`,
    );
    if ((out.items ?? []).some((item) => item.to_id === to && !item.ended_at)) continue;
    const target = await get(owner, `/records/${to}`);
    await api(
      as(data.requirements.find((r) => r.key === link.from).author),
      'POST',
      '/trace-links',
      {
        from_id: from,
        to_id: to,
        to_ver: target.version,
        kind: link.kind,
        ...(link.reason ? { reason: link.reason } : {}),
      },
    );
    bump('추적 링크');
  }
  log(`추적 링크 ${(data.trace_links ?? []).length}`);

  // 결재 요청(초안 — 승인권자의 할 일에 보임)과 승인(다른 계정이 패스키로)
  rows = await listRows();
  for (const req of data.requirements) {
    const row = rows.get(req.versions[0].title);
    if (req.approval === 'request') {
      const open = await get(as(req.author), `/records/${row.id}/approval-requests`);
      if (!(open.items ?? []).length) {
        await api(as(req.author), 'POST', `/records/${row.id}/approval-requests`, {
          target_version: row.version,
        });
        bump('결재 요청');
      }
    }
    if (req.approval === 'approve' && !requirementDone(req, row)) {
      await approve(as(approverKey), {
        target_kind: '요구',
        target_id: row.id,
        target_version: row.version,
        project_id: projectId,
      });
      bump('승인');
    }
  }
  log('결재 요청 · 승인');

  // 기능 영역 승인 — 원천에서 통째로 승인된 문서만, 영역 패널의 승인과 같은 길(도전값 → 패스키 → 승인 기록)
  const approvedAreas = (data.areas ?? []).filter((area) => area.approve);
  if (approvedAreas.length) {
    const areaNow = await getAll(
      as(approverKey),
      `/projects/${projectId}/requirement-areas?include_discarded=true`,
    );
    for (const area of approvedAreas) {
      const row = areaNow.find((item) => item.id === areaIds[area.key]);
      if (!row) throw new Error(`기능 영역 「${area.name}」을 서버에서 찾지 못했다`);
      if (row.display_status === '승인') continue;
      await approve(as(approverKey), {
        target_kind: '기록(종류 무관)',
        target_id: row.id,
        target_version: row.version,
        project_id: projectId,
      });
      bump('영역 승인');
    }
  }
  log(`기능 영역 승인 ${approvedAreas.length}`);

  // 변경 요청 — 모두 올린 뒤 처리한다(같은 승인본에서 올라온 다른 요청은 반영 뒤 낡는다)
  const crIds = state.ids.changes ?? {};
  const existingCrs = await getAll(owner, `/projects/${projectId}/change-requests`);
  for (const cr of data.change_requests ?? []) {
    const targetId = reqIds[cr.target];
    const found =
      (crIds[cr.key] && existingCrs.find((item) => item.id === crIds[cr.key])) ||
      existingCrs.find(
        (item) => item.reason === cr.reason && item.targets?.some((t) => t.target_id === targetId),
      );
    if (found) {
      crIds[cr.key] = found.id;
      continue;
    }
    const current = await get(as(cr.by), `/records/${targetId}`);
    const made = await api(as(cr.by), 'POST', `/projects/${projectId}/change-requests`, {
      targets: [
        {
          target_id: targetId,
          seen_ver: current.version,
          changes: changeOf(
            cr,
            current.field_values?.aci_lines ?? [],
            data.requirements.find((r) => r.key === cr.target),
          ),
        },
      ],
      reason: cr.reason,
    });
    crIds[cr.key] = made.json.id;
    state.ids.changes = crIds;
    saveState();
    bump('변경 요청');
  }
  for (const cr of data.change_requests ?? []) {
    if (cr.outcome === 'open') continue;
    const id = crIds[cr.key];
    const now = await get(as(cr.decided_by), `/change-requests/${id}`);
    if (now.done_at || now.reject_reason !== undefined || now.status !== '열림') continue;
    if (cr.outcome === 'reject') {
      await api(as(cr.decided_by), 'POST', `/change-requests/${id}/reject`, {
        ...(cr.reject_reason ? { reject_reason: cr.reject_reason } : {}),
      });
      bump('반려');
    } else {
      const impact = await get(as(cr.decided_by), `/change-requests/${id}/impact-preview`);
      const approvalId = await approve(as(cr.decided_by), {
        target_kind: '변경 요청',
        target_id: id,
        target_version: 1,
        project_id: projectId,
        impact_fingerprint: impact.fingerprint,
      });
      await api(as(cr.decided_by), 'POST', `/change-requests/${id}/apply`, {
        approval_id: approvalId,
      });
      bump('반영');
    }
  }
  log('변경 요청 · 반영 · 반려');

  // 미룬 마지막 버전 — 가리키던 요구가 새 승인본이 된 뒤에 고친다(그 버전으로 재확인 대상을 갱신함으로 닫는다)
  for (const req of data.requirements.filter((r) => r.defer_last)) {
    const id = reqIds[req.key];
    const current = await get(as(req.author), `/records/${id}`);
    if (current.version >= req.versions.length) continue;
    const version = req.versions.at(-1);
    await api(as(req.author), 'PUT', `/records/${id}`, {
      base_version: current.version,
      title: version.title,
      field_values: requirementFields(
        req,
        req.versions.length - 1,
        areaIds[req.area],
        current.field_values?.aci_lines ?? [],
      ),
      ...(version.description ? { description: version.description } : {}),
    });
    bump('버전');
  }

  // 재확인 닫기 — 영향받은 요구의 쓰기 권한이 있는 계정이 닫는다. 이미 닫았으면 건너뛰고, 나머지 재확인은 열린 채 둔다
  for (const close of data.recheck_closes ?? []) {
    const who = as(close.by);
    const targetId = reqIds[close.target];
    const causeId = reqIds[close.cause];
    const where = `/projects/${projectId}/recheck-targets?target_id=${targetId}&cause_rec_id=${causeId}`;
    const done = await getAll(who, `${where}&close=${encodeURIComponent(close.close)}`);
    if (done.length) continue;
    const open = (await getAll(who, where))[0];
    if (!open) {
      throw new Error(`재확인 대상이 열리지 않았다 — ${close.target}이 ${close.cause}를 가리킴`);
    }
    const body =
      close.close === '갱신함'
        ? {
            id: open.id,
            close: '갱신함',
            fix_ver: (await get(who, `/records/${targetId}`)).version,
          }
        : { id: open.id, close: '영향 없음', reason: close.reason };
    await api(who, 'POST', '/recheck-targets/close', body);
    bump('재확인 닫기');
  }
  log(`재확인 닫기 ${(data.recheck_closes ?? []).length}`);

  // 설계 산출물 기록
  await loadDesignRecords(projectId, async (key) => {
    if (key === ownerAccount.key) return owner;
    if (!sessions.has(key)) await login(await openWindow(key));
    return sessions.get(key);
  });

  // 실린 상태를 서버에서 다시 세어 보인다
  rows = await listRows();
  const all = [...rows.values()];
  const crs = await getAll(owner, `/projects/${projectId}/change-requests`);
  const rechecks = await getAll(owner, `/projects/${projectId}/recheck-targets`);
  const status = {};
  for (const item of crs) status[item.status] = (status[item.status] ?? 0) + 1;
  const final = {
    '기능 영역': (await getAll(owner, `/projects/${projectId}/requirement-areas`)).length,
    요구: all.length,
    '승인본 있음': all.filter((r) => r.approved_version).length,
    '버전 합': all.reduce((sum, r) => sum + r.version, 0),
    '변경 요청': `${crs.length}(${summaryLine(status)})`,
    '열린 재확인': rechecks.filter((r) => !r.close).length,
  };
  log(`이번에 한 것 — ${summaryLine(counts) || '없음(이미 모두 있음)'}`);
  log(`서버에 있는 것 — ${summaryLine(final)}`);
  for (const session of sessions.values()) await keepCredentials(session);
}

// ── 설계 산출물 기록 — 종류에 묶이지 않는 절(화면 · 화면 설계서 · 테이블 · API …) ─────────────
// 가리키는 기록이 먼저 · 같은 계정 · 같은 종류끼리 한 번에 50건씩 일괄 쓰기(전부 아니면 없음). 기록 ID는 처음 실을 때
// 시각 꼴(7판)로 정해 상태 파일에 남기므로 다시 돌려도 같은 기록이다 — 서버에 없으면 만들고, 값이 다르면 지금 버전에서 고치고, 같으면 건너뛴다.
// 실은 기록은 모두 초안이다(승인은 화면에서 사람이 한다).
async function loadDesignRecords(projectId, sessionOf) {
  const records = designOrder(data.design_records ?? []);
  if (!records.length) return;
  const byKey = new Map(records.map((r) => [r.key, r]));
  const known = { ...(state.ids.design ?? {}) };
  for (const record of records) known[record.key] = designRecordId(known, record.key);
  const idOf = (key) => {
    if (!byKey.has(key)) throw new Error(`설계 기록 key 없음: ${key}`);
    return known[key];
  };
  const items = [];
  let kept = 0;
  for (const record of records) {
    const id = idOf(record.key);
    const session = await sessionOf(record.author);
    const found = await api(session, 'GET', `/records/${id}`, undefined, [404]);
    const existing = found.status === 404 ? null : found.json;
    const fields = resolveRefs(record.fields ?? {}, idOf);
    const body = designItem(record, id, fields, existing, data.design_line_keys ?? {});
    if (body) items.push({ author: record.author, kind: record.kind, body });
    else kept += 1;
  }
  for (const batch of designBatches(items)) {
    const session = await sessionOf(batch.author);
    await api(
      session,
      'POST',
      `/projects/${projectId}/records:batch`,
      batch.request,
      [],
      batch.idempotencyKey,
    );
    for (const item of batch.request.items) bump(`설계 기록 ${item.op}`);
  }
  state.ids.design = Object.fromEntries(records.map((r) => [r.key, idOf(r.key)]));
  saveState();
  log(`설계 기록 ${records.length} — 새로 · 고침 ${items.length}, 같아서 건너뜀 ${kept}`);
}

try {
  if (options.relink) await handOver(options.relink);
  else await loadAll();
} finally {
  prompt?.close();
  await browser.close();
}
