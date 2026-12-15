import { createHash, webcrypto } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { RoleItem } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { UserDetailPage } from './user-detail-page';

const originalCredentials = navigator.credentials;
const originalAdapter = client.defaults.adapter;

const ME = '019ac0de-0000-7000-8000-000000000001';
const TARGET = '019ac0de-0000-7000-8000-000000000002';
const ROLE_PM = '019ac0de-0000-7000-8000-0000000000e1';
const ROLE_ORG = '019ac0de-0000-7000-8000-0000000000e2';
const ROLE_VIEW = '019ac0de-0000-7000-8000-0000000000e3';
const PROJECT = '019ac0de-0000-7000-8000-0000000000f1';
const ISSUER = '019ac0de-0000-7000-8000-000000000009';

let seen: Array<{ call: string; body: Record<string, unknown>; key: unknown }> = [];
let fail: Record<string, number> = {};
let detail: Record<string, unknown> = {};
let myActions: string[] | null = null;
let codes: unknown[] = [];
let problem: Record<string, unknown> = {};
const MEMBER = '019ac0de-0000-7000-8000-0000000000a1';
const TEAM_PLAN = '019ac0de-0000-7000-8000-0000000000b1';
const TEAM_DEV = '019ac0de-0000-7000-8000-0000000000b2';

const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
    body: typeof config.data === 'string' && config.data ? JSON.parse(config.data) : {},
    key: config.headers.get('Idempotency-Key'),
  });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  if (fail[call]) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: fail[call],
        statusText: '',
        data: problem,
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  switch (call) {
    case 'GET /api/v1/me':
      return ok(200, { id: ME, kind: '소유자', member_name: '정하람' });
    case 'GET /api/v1/me/permissions':
      return myActions === null
        ? Promise.reject(new AxiosError('모름', 'ERR_BAD_REQUEST', config))
        : ok(200, { scope_kind: '조직', authz_version: 1, actions: myActions });
    case `GET /api/v1/org/accounts/${TARGET}/activation-codes`:
      return ok(200, { items: codes, total: codes.length, page: 1, size: 50 });
    case 'GET /api/v1/org/teams':
      return ok(200, {
        items: [
          { id: TEAM_PLAN, name: '기획팀', memberships: [] },
          { id: TEAM_DEV, name: '개발팀', parent_id: TEAM_PLAN, memberships: [] },
        ],
        total: 2,
        page: 1,
        size: 100,
      });
    case `PUT /api/v1/org/members/${MEMBER}`:
      return ok(200, { id: MEMBER });
    case `POST /api/v1/org/teams/${TEAM_DEV}/memberships`:
      return ok(201, { id: 'membership-new' });
    case 'POST /api/v1/org/team-memberships/membership-1/leave':
      return ok(200, { id: 'membership-1' });
    case `POST /api/v1/org/accounts/${TARGET}/unlink`:
    case `POST /api/v1/org/accounts/${TARGET}/retire`:
      return ok(200, { id: TARGET });
    case 'POST /api/v1/org/activation-codes/code-wait/revoke':
      return ok(200, { id: 'code-wait' });
    case 'POST /api/v1/org/activation-codes/code-wait/resend':
      return ok(200, {
        activation_code_id: 'code-next',
        activation_code: 'SECRET-ONCE',
        activation_code_expires_at: '2099-01-01T00:00:00Z',
      });
    case `GET /api/v1/org/accounts/${TARGET}`:
    case `GET /api/v1/org/accounts/${ME}`:
      return ok(200, detail);
    case `GET /api/v1/org/accounts/${ISSUER}`:
      return ok(200, {
        ...detail,
        id: ISSUER,
        kind: '소유자',
        member_name: '정하람',
        role_grants: [],
      });
    case 'GET /api/v1/org/roles':
      return ok(200, {
        items: [
          {
            id: ROLE_PM,
            name: '프로젝트 관리자',
            version: 3,
            scope: '프로젝트',
            role_class: '일반',
            product_role: true,
            actions: [{ action_id: 'P-REQ', scope: '프로젝트' }],
            grantable: true,
          },
          {
            id: ROLE_VIEW,
            name: '조회자',
            version: 1,
            scope: '프로젝트',
            role_class: '일반',
            product_role: true,
            actions: [{ action_id: 'P-VIEW-CONTENT', scope: '프로젝트' }],
            grantable: true,
          },
          {
            id: ROLE_ORG,
            name: '조직 관리자',
            version: 1,
            scope: '조직',
            role_class: '일반',
            product_role: true,
            actions: [{ action_id: 'P-GRANT', scope: '조직' }],
            grantable: true,
          },
          {
            id: 'r1',
            name: '조직 구성원',
            version: 1,
            scope: '조직',
            role_class: '일반',
            product_role: true,
            actions: [
              { action_id: 'P-VIEW-META', scope: '조직' },
              { action_id: 'P-VIEW-CONTENT', scope: '조직' },
            ],
            grantable_actions: ['P-VIEW-CONTENT'],
            grantable: true,
          },
          {
            id: 'approval-role',
            name: '승인 담당',
            version: 1,
            scope: '프로젝트',
            role_class: '승인 전용',
            product_role: true,
            actions: [],
            grantable: false,
          },
          {
            id: 'owner-role',
            name: '소유자',
            version: 1,
            scope: '조직',
            role_class: '주인',
            product_role: true,
            actions: [],
            grantable: false,
          },
        ] satisfies RoleItem[],
        total: 3,
        page: 1,
        size: 25,
      });
    case 'POST /api/v1/approval-challenges':
      return ok(201, {
        id: 'challenge-1',
        public_key: { challenge: 'AQID', rpId: 'localhost', userVerification: 'required' },
      });
    case 'POST /api/v1/approvals':
      return ok(201, {
        id: 'approval-' + seen.filter((item) => item.call === 'POST /api/v1/approvals').length,
        approved_at: '2026-11-28T00:00:00Z',
      });
    case 'POST /api/v1/org/role-grants/grant-1/replace':
      return ok(200, { id: 'grant-new', version: 1 });
    case 'GET /api/v1/projects':
      return ok(200, { items: [{ id: PROJECT, name: 'MLAA' }], total: 1, page: 1, size: 25 });
    case 'POST /api/v1/org/role-grants':
      return ok(201, { id: 'grant-new', version: 1 });
    case 'POST /api/v1/org/role-grants/grant-1/revoke':
      return ok(200, { id: 'grant-1', version: 1 });
    default:
      return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
  }
};

beforeEach(() => {
  seen = [];
  fail = {};
  myActions = null;
  codes = [];
  problem = {};
  Object.defineProperty(crypto, 'subtle', { configurable: true, value: webcrypto.subtle });
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: {
      get: vi.fn(async () => ({
        id: 'cred',
        rawId: new Uint8Array([1]).buffer,
        type: 'public-key',
        getClientExtensionResults: () => ({}),
        response: {
          clientDataJSON: new Uint8Array([2]).buffer,
          authenticatorData: new Uint8Array([3]).buffer,
          signature: new Uint8Array([4]).buffer,
          userHandle: null,
        },
      })),
    },
  });
  detail = {
    id: TARGET,
    kind: '작업',
    display: '기획 A',
    linked: true,
    member_id: MEMBER,
    member_name: '기획 A',
    email_state: '인증됨',
    email_verified_at: '2026-11-18T03:00:00Z',
    email: 'plan-a@example.com',
    phone: '01012345678',
    issuer_id: ISSUER,
    team_memberships: [],
    role_grants: [
      { id: 'grant-1', role_id: 'r1', role_name: '조직 구성원', scope_kind: '조직', state: '유효' },
      {
        id: 'grant-0',
        role_id: ROLE_PM,
        role_name: '프로젝트 관리자',
        scope_kind: '프로젝트',
        scope_project_id: PROJECT,
        state: '회수됨',
      },
    ],
  };
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: originalCredentials,
  });
});

function renderDetail(accountId = TARGET, query = '?tab=roles', state?: unknown) {
  const Stub = createRoutesStub([
    { path: '/org/users/:accountId', Component: UserDetailPage },
    { path: '/org/users', Component: () => null },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[{ pathname: `/org/users/${accountId}`, search: query, state }]} />
    </QueryClientProvider>,
  );
}

function post(path: string) {
  return seen.filter((item) => item.call === `POST ${path}`);
}

test('기본 탭은 사용자 정보 — 이름 · 이메일 · 가린 휴대폰 · 인증 출처, 발급한 계정은 그 계정으로 이어진다', async () => {
  renderDetail(TARGET, '');

  expect(await screen.findByRole('heading', { name: '기획 A' })).toBeInTheDocument();
  const tabs = screen.getByRole('tablist', { name: '계정의 무엇을 볼지' });
  expect(
    within(tabs)
      .getAllByRole('tab')
      .map((tab) => tab.textContent),
  ).toEqual(['사용자 정보', '역할1', '활성화 코드 · 로그인 수단']);
  expect(within(tabs).getByRole('tab', { name: '사용자 정보' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(screen.getByText('plan-a@example.com')).toBeInTheDocument();
  expect(screen.getByText('010****5678')).toBeInTheDocument();
  expect(screen.queryByText('01012345678')).toBeNull();
  expect(screen.getByText(/^본인 인증 · /)).toBeInTheDocument();
  expect(screen.getByText('들어 있는 팀이 없습니다')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: '정하람' })).toHaveAttribute(
    'href',
    `/org/users/${ISSUER}`,
  );
});

test('발급 뒤에는 활성화 탭에서 연결 상태와 발급 알림을 보인다 — 코드 값은 보이지 않는다', async () => {
  detail = { ...detail, email_state: '미인증', email_verified_at: undefined };
  renderDetail(TARGET, '?tab=activation', { issued: true });

  expect(await screen.findByText('기획 A 연결됨')).toBeInTheDocument();
  expect(screen.getByText(/계정을 발급했습니다/)).toHaveAttribute('role', 'status');
  expect(screen.getByText('확인 대기')).toBeInTheDocument();
  expect(screen.getByText(/첫 접속을 마치면 활성이 됩니다/)).toBeInTheDocument();
});

test('감사 탭은 넣어 준 내용을 그 계정 ID로 그린다', async () => {
  const Stub = createRoutesStub([
    {
      path: '/org/users/:accountId',
      Component: () => <UserDetailPage auditPanel={(id) => <p>감사 대상 {id}</p>} />,
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[`/org/users/${TARGET}?tab=audit`]} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText(`감사 대상 ${TARGET}`)).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: '감사' })).toHaveAttribute('aria-selected', 'true');
});

test('받은 역할을 줄로 보인다 — 회수된 할당은 기본으로 감추고 상태 조건으로 보인다', async () => {
  renderDetail();

  expect(await screen.findByRole('heading', { name: '기획 A' })).toBeInTheDocument();
  expect(screen.getByText('활성')).toBeInTheDocument();
  const table = screen.getByRole('table', { name: '역할 할당 표' });
  expect(within(table).getByText('조직 구성원')).toBeInTheDocument();
  expect(within(table).getByText('조직 전체')).toBeInTheDocument();
  expect(within(table).queryByText('프로젝트 관리자')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '' } });
  expect(within(table).getByText('프로젝트 관리자')).toBeInTheDocument();
  expect(within(table).getByText('MLAA')).toBeInTheDocument();
  expect(within(table).getByText('회수됨')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('범위 종류'), { target: { value: '프로젝트' } });
  expect(within(table).queryByText('조직 구성원')).not.toBeInTheDocument();
  expect(within(table).getByText('프로젝트 관리자')).toBeInTheDocument();
});

test('유효 권한은 유효한 할당의 역할에서 센다', async () => {
  renderDetail();
  const eff = await screen.findByRole('region', { name: '유효 권한' });
  expect(
    await within(eff).findByText('할 수 있는 행위 2 · 남에게 줄 수 있는 행위 1'),
  ).toBeInTheDocument();
});

function openGive() {
  return screen.findByRole('button', { name: '역할 주기' }).then((button) => {
    fireEvent.click(button);
    return screen.getByRole('region', { name: '역할 주기' });
  });
}

test('적은 값이 있을 때 취소하면 한 번 묻는다', async () => {
  renderDetail();
  const card = await openGive();
  fireEvent.click(await within(card).findByRole('checkbox', { name: '조직 관리자' }));
  fireEvent.click(within(card).getByRole('button', { name: '취소' }));
  expect(within(card).getByText('저장하지 않은 내용이 있습니다')).toBeInTheDocument();
  fireEvent.click(within(card).getByRole('button', { name: '계속 편집' }));
  expect(within(card).getByRole('checkbox', { name: '조직 관리자' })).toBeChecked();
  fireEvent.click(within(card).getByRole('button', { name: '취소' }));
  fireEvent.click(within(card).getByRole('button', { name: '버리고 나가기' }));
  expect(screen.queryByRole('region', { name: '역할 주기' })).toBeNull();
});

test('사용자 관리의 줄 동작으로 오면 역할 주기 카드가 펼쳐져 있다', async () => {
  renderDetail(TARGET, '?tab=roles&give=1');
  expect(await screen.findByRole('region', { name: '역할 주기' })).toBeInTheDocument();
});

test('역할은 드롭다운 하나가 아니라 여러 개 켠다 — 받은 조직 역할은 「받음」, 주인 역할은 없다', async () => {
  renderDetail();
  const card = await openGive();
  const held = await within(card).findByRole('checkbox', { name: /조직 구성원/ });
  expect(held).toBeChecked();
  expect(held).toBeDisabled();
  expect(within(card).getByText('받음')).toBeInTheDocument();
  expect(within(card).queryByRole('checkbox', { name: '소유자' })).toBeNull();
  expect(within(card).queryByLabelText('권한 역할')).toBeNull();
  // 승인 역할 주기 권한이 없으면 승인자 칸은 꺼 둔 칸과 까닭으로 보인다
  expect(within(card).getByRole('checkbox', { name: /승인 담당/ })).toBeDisabled();
  expect(within(card).getByText(/승인자 역할은 승인 역할을 줄 수 있는 계정/)).toBeVisible();
});

test('프로젝트 역할은 프로젝트를 골라야 저장된다 — 화면이 본 역할 버전이 함께 간다', async () => {
  renderDetail();
  const card = await openGive();
  const row = within(card).getByRole('group', { name: '프로젝트 1' });
  fireEvent.click(await within(row).findByRole('checkbox', { name: '프로젝트 관리자' }));
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await within(card).findByText('프로젝트를 골라 주세요')).toBeInTheDocument();
  expect(post('/api/v1/org/role-grants')).toHaveLength(0);

  fireEvent.change(within(row).getByLabelText('프로젝트'), { target: { value: PROJECT } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await screen.findByText('역할을 주었습니다')).toBeInTheDocument();
  const sent = post('/api/v1/org/role-grants');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toEqual({
    approval_id: 'approval-1',
    subject_id: TARGET,
    role_id: ROLE_PM,
    role_ver: 3,
    scope_kind: '프로젝트',
    scope_prj_id: PROJECT,
  });
  expect(sent[0]?.key).toBeTruthy();
});

test('켠 역할마다 패스키로 확인하고 차례로 준다 — 조직 역할은 조직 범위로', async () => {
  renderDetail();
  const card = await openGive();
  fireEvent.click(await within(card).findByRole('checkbox', { name: '조직 관리자' }));
  const row = within(card).getByRole('group', { name: '프로젝트 1' });
  fireEvent.change(within(row).getByLabelText('프로젝트'), { target: { value: PROJECT } });
  fireEvent.click(within(row).getByRole('checkbox', { name: '프로젝트 관리자' }));
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await screen.findByText('역할을 주었습니다');
  expect(navigator.credentials.get).toHaveBeenCalledTimes(2);
  expect(post('/api/v1/org/role-grants').map((item) => item.body)).toEqual([
    {
      approval_id: 'approval-1',
      subject_id: TARGET,
      role_id: ROLE_ORG,
      role_ver: 1,
      scope_kind: '조직',
    },
    {
      approval_id: 'approval-2',
      subject_id: TARGET,
      role_id: ROLE_PM,
      role_ver: 3,
      scope_kind: '프로젝트',
      scope_prj_id: PROJECT,
    },
  ]);
});

test('줄 수 없는 범위면 까닭을 보이고 켠 값은 그대로 둔다', async () => {
  fail['POST /api/v1/org/role-grants'] = 403;
  renderDetail();
  const card = await openGive();
  const role = await within(card).findByRole('checkbox', { name: '조직 관리자' });
  fireEvent.click(role);
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(
    await within(card).findByText('내가 줄 수 있는 범위 밖의 역할이라 주지 못했습니다'),
  ).toBeInTheDocument();
  expect(role).toBeChecked();
});

test('회수는 한 번 확인을 거친다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '조직 구성원 회수' }));
  expect(screen.getByText('회수할까요? 다음 판정부터 효력이 없습니다')).toBeInTheDocument();
  expect(post('/api/v1/org/role-grants/grant-1/revoke')).toHaveLength(0);

  fireEvent.click(screen.getByRole('button', { name: '회수' }));
  expect(await screen.findByText('역할을 회수했습니다')).toBeInTheDocument();
  expect(post('/api/v1/org/role-grants/grant-1/revoke')).toHaveLength(1);
});

test('자기 계정에는 역할 주기 단추가 꺼져 있고 까닭이 보인다', async () => {
  detail = { ...detail, id: ME, kind: '소유자', display: '정하람', member_name: '정하람' };
  renderDetail(ME);
  expect(await screen.findByText('자기 계정에는 역할을 줄 수 없습니다')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '역할 주기' })).toBeDisabled();
  expect(screen.getByText('소유자 계정')).toBeInTheDocument();
});

test('권한 부여가 없으면 역할 주기 · 회수가 꺼지고 까닭이 보인다', async () => {
  myActions = ['P-ACCOUNT-ISSUE', 'P-MEMBER-WRITE'];
  renderDetail();
  expect(await screen.findByText(/역할을 주거나 거둘 권한이 없습니다/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '역할 주기' })).toBeDisabled();
  expect(
    screen.getByRole('button', { name: /조직 구성원.*회수|회수.*조직 구성원/ }),
  ).toBeDisabled();
});

test('역할 주기는 같은 중요 입력 지문을 승인하고 그 승인만 전달한다', async () => {
  renderDetail();
  const card = await openGive();
  fireEvent.click(await within(card).findByRole('checkbox', { name: '조직 관리자' }));
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await screen.findByText('역할을 주었습니다');
  const canonical = JSON.stringify({
    role_id: ROLE_ORG,
    role_ver: 1,
    scope_kind: '조직',
    scope_prj_id: null,
    subject_id: TARGET,
  });
  expect(post('/api/v1/approval-challenges')[0].body).toEqual({
    target_kind: '역할 할당',
    role_id: ROLE_ORG,
    target_version: 1,
    request_digest: createHash('sha256').update(canonical).digest('hex'),
  });
  expect(navigator.credentials.get).toHaveBeenCalledTimes(1);
  expect(seen.filter((item) => item.call.startsWith('POST')).map((item) => item.call)).toEqual([
    'POST /api/v1/approval-challenges',
    'POST /api/v1/approvals',
    'POST /api/v1/org/role-grants',
  ]);
});

test('패스키를 취소하면 역할을 저장하지 않고 켠 값을 남긴다', async () => {
  vi.mocked(navigator.credentials.get).mockRejectedValueOnce(
    new DOMException('취소', 'NotAllowedError'),
  );
  renderDetail();
  const card = await openGive();
  const role = await within(card).findByRole('checkbox', { name: '조직 관리자' });
  fireEvent.click(role);
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await within(card).findByRole('alert');
  expect(post('/api/v1/org/role-grants')).toHaveLength(0);
  expect(role).toBeChecked();
});

test('저장 거부 뒤 입력을 바꾸면 새 지문과 새 승인을 받는다', async () => {
  fail['POST /api/v1/org/role-grants'] = 403;
  renderDetail();
  const card = await openGive();
  const role = await within(card).findByRole('checkbox', { name: '조직 관리자' });
  fireEvent.click(role);
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await within(card).findByRole('alert');
  fail = {};
  fireEvent.click(role);
  const row = within(card).getByRole('group', { name: '프로젝트 1' });
  fireEvent.change(within(row).getByLabelText('프로젝트'), { target: { value: PROJECT } });
  fireEvent.click(within(row).getByRole('checkbox', { name: '프로젝트 관리자' }));
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await screen.findByText('역할을 주었습니다');
  const challenges = post('/api/v1/approval-challenges');
  expect(challenges).toHaveLength(2);
  expect(challenges[1].body.request_digest).not.toBe(challenges[0].body.request_digest);
  expect(challenges[1].body.project_id).toBe(PROJECT);
  expect(post('/api/v1/org/role-grants')[1].body.approval_id).toBe('approval-2');
});

test('프로젝트 역할 바꾸기는 옛 할당을 대상으로 승인하고 원자 바꾸기 연산을 쓴다 — 조직 역할 줄에는 바꾸기가 없다', async () => {
  detail = {
    ...detail,
    role_grants: [
      {
        id: 'grant-1',
        role_id: ROLE_PM,
        role_name: '프로젝트 관리자',
        scope_kind: '프로젝트',
        scope_project_id: PROJECT,
        state: '유효',
      },
      { id: 'grant-9', role_id: 'r1', role_name: '조직 구성원', scope_kind: '조직', state: '유효' },
    ],
  };
  renderDetail();
  expect(await screen.findByRole('button', { name: '조직 구성원 회수' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '조직 구성원 편집' })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: '프로젝트 관리자 편집' }));
  const card = screen.getByRole('region', { name: '프로젝트 역할 바꾸기' });
  await within(card).findByRole('option', { name: '조회자' });
  fireEvent.change(within(card).getByLabelText('프로젝트 역할'), { target: { value: ROLE_VIEW } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await screen.findByText('역할을 주었습니다');
  expect(post('/api/v1/approval-challenges')[0].body).toMatchObject({
    target_kind: '역할 할당',
    target_id: 'grant-1',
    target_version: 1,
  });
  expect(post('/api/v1/org/role-grants/grant-1/replace')[0].body).toMatchObject({
    role_id: ROLE_VIEW,
    approval_id: 'approval-1',
  });
  expect(post('/api/v1/org/role-grants')).toHaveLength(0);
  expect(post('/api/v1/org/role-grants/grant-1/revoke')).toHaveLength(0);
});

const ALL = ['P-ACCOUNT-ISSUE', 'P-ACCOUNT-LINK', 'P-MEMBER-WRITE', 'P-TEAM-WRITE', 'P-GRANT'];

test('구성원 정보는 같은 자리에서 고친다 — 휴대폰은 국제 형식으로, 이메일을 바꾸면 인증이 풀린다고 알린다', async () => {
  myActions = ALL;
  renderDetail(TARGET, '');
  const section = await screen.findByRole('region', { name: '구성원' });
  fireEvent.click(await within(section).findByRole('button', { name: '편집' }));
  const form = within(section).getByRole('form', { name: '구성원 편집' });
  expect(within(form).getByLabelText('이름')).toHaveValue('기획 A');
  expect(within(form).getByLabelText(/휴대폰 번호/)).toHaveValue('01012345678');
  expect(within(form).queryByText(/미인증으로 돌아갑니다/)).toBeNull();
  fireEvent.change(within(form).getByLabelText('이메일'), {
    target: { value: 'plan-b@example.com' },
  });
  expect(within(form).getByText(/미인증으로 돌아갑니다/)).toBeInTheDocument();
  fireEvent.click(within(form).getByRole('button', { name: '저장' }));

  expect(await within(section).findByText('저장했습니다')).toBeInTheDocument();
  const put = seen.filter((item) => item.call === `PUT /api/v1/org/members/${MEMBER}`);
  expect(put).toHaveLength(1);
  expect(put[0].body).toEqual({
    name: '기획 A',
    email: 'plan-b@example.com',
    phone: '+821012345678',
  });
  expect(put[0].key).toEqual(expect.any(String));
});

test('구성원 저장이 거부되면 서버의 까닭을 칸과 위에 보이고 적은 값은 남긴다', async () => {
  myActions = ALL;
  fail[`PUT /api/v1/org/members/${MEMBER}`] = 422;
  problem = {
    type: 'https://mlaa.dev/problems/value_check_failed',
    title: '입력 값이 조건에 맞지 않습니다',
    detail: '주인 본인이 바꿔야 합니다',
    errors: [{ field: '/email', message: '주인 본인이 바꿔야 합니다' }],
  };
  renderDetail(TARGET, '');
  const section = await screen.findByRole('region', { name: '구성원' });
  fireEvent.click(await within(section).findByRole('button', { name: '편집' }));
  const email = within(section).getByLabelText('이메일');
  fireEvent.change(email, { target: { value: 'other@example.com' } });
  fireEvent.click(within(section).getByRole('button', { name: '저장' }));
  expect(await within(section).findAllByText('주인 본인이 바꿔야 합니다')).toHaveLength(2);
  expect(email).toHaveValue('other@example.com');
  expect(screen.queryByText('저장했습니다')).toBeNull();
});

test('소유자 계정의 구성원 이메일은 읽기 칸이고 까닭이 보인다', async () => {
  myActions = ALL;
  detail = { ...detail, kind: '소유자' };
  renderDetail(TARGET, '');
  const section = await screen.findByRole('region', { name: '구성원' });
  fireEvent.click(await within(section).findByRole('button', { name: '편집' }));
  expect(within(section).getByLabelText('이메일')).toHaveAttribute('readonly');
  expect(within(section).getByText(/소유자 본인이 패스키로 확인하고 바꿉니다/)).toBeInTheDocument();
});

test('구성원 쓰기 권한이 없으면 편집 단추가 꺼지고 까닭이 보인다', async () => {
  myActions = ['P-ACCOUNT-ISSUE'];
  renderDetail(TARGET, '');
  const section = await screen.findByRole('region', { name: '구성원' });
  expect(await within(section).findByText('구성원 쓰기 권한이 없습니다')).toBeInTheDocument();
  expect(within(section).getByRole('button', { name: '편집' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '팀에 넣기' })).toBeDisabled();
});

test('팀에 넣고 한 번 물은 뒤 뺀다 — 이미 들어 있는 팀은 고를 수 없다', async () => {
  myActions = ALL;
  detail = {
    ...detail,
    team_memberships: [
      {
        id: 'membership-1',
        team_id: TEAM_PLAN,
        team_name: '기획팀',
        member_id: MEMBER,
        joined_at: '2026-11-20T00:00:00Z',
      },
    ],
  };
  renderDetail(TARGET, '');
  const teams = await screen.findByRole('region', { name: '팀 소속' });
  const pick = within(teams).getByLabelText('넣을 팀');
  await within(pick).findByRole('option', { name: '개발팀' });
  expect(within(pick).queryByRole('option', { name: '기획팀' })).toBeNull();
  fireEvent.click(within(teams).getByRole('button', { name: '팀에 넣기' }));
  expect(within(teams).getByText('넣을 팀을 골라 주세요')).toBeInTheDocument();
  fireEvent.change(pick, { target: { value: TEAM_DEV } });
  fireEvent.click(within(teams).getByRole('button', { name: '팀에 넣기' }));
  expect(await within(teams).findByText('팀에 넣었습니다')).toBeInTheDocument();
  expect(post(`/api/v1/org/teams/${TEAM_DEV}/memberships`)[0].body).toEqual({ member_id: MEMBER });

  fireEvent.click(within(teams).getByRole('button', { name: '기획팀에서 빼기' }));
  expect(post('/api/v1/org/team-memberships/membership-1/leave')).toHaveLength(0);
  expect(within(teams).getByText(/소속 기록은 끝난 때와 함께 남습니다/)).toBeInTheDocument();
  fireEvent.click(within(teams).getByRole('button', { name: '빼기' }));
  expect(await within(teams).findByText('팀에서 뺐습니다')).toBeInTheDocument();
  expect(post('/api/v1/org/team-memberships/membership-1/leave')).toHaveLength(1);
});

test('활성화 코드는 같은 권한의 관리자 누구나 — 상태를 계산해 보이고, 다시 보내기는 메일로만 보내 코드 값을 두지 않는다', async () => {
  myActions = ALL;
  codes = [
    {
      id: 'code-wait',
      delivery: '링크 메일',
      mail_state: '보냄',
      expires_at: '2099-01-01T00:00:00Z',
    },
    {
      id: 'code-old',
      delivery: '링크 메일',
      revoked_at: '2026-11-20T00:00:00Z',
      expires_at: '2026-11-21T00:00:00Z',
    },
  ];
  renderDetail(TARGET, '?tab=activation');
  const table = await screen.findByRole('table', { name: '활성화 코드 표' });
  await within(table).findByText('대기');
  expect(within(table).getByText('철회됨')).toBeInTheDocument();
  expect(within(table).getByText('링크 메일 · 보냄')).toBeInTheDocument();
  expect(screen.getByText(/관리자 누구나 다시 보내거나 철회할 수 있습니다/)).toBeInTheDocument();
  expect(within(table).getAllByRole('button', { name: '철회' })).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: '다시 보내기' }));
  expect(await screen.findByText(/활성화 코드를 다시 보냈습니다/)).toBeInTheDocument();
  expect(post('/api/v1/org/activation-codes/code-wait/resend')[0].body).toEqual({
    send_link_mail: true,
  });
  expect(screen.queryByText('SECRET-ONCE')).toBeNull();
});

test('활성화 코드 철회는 한 번 묻는다', async () => {
  myActions = ALL;
  codes = [{ id: 'code-wait', delivery: '사람 전달', expires_at: '2099-01-01T00:00:00Z' }];
  renderDetail(TARGET, '?tab=activation');
  const table = await screen.findByRole('table', { name: '활성화 코드 표' });
  fireEvent.click(await within(table).findByRole('button', { name: '철회' }));
  expect(post('/api/v1/org/activation-codes/code-wait/revoke')).toHaveLength(0);
  expect(
    within(table).getByText(/철회한 코드는 거부되고 감사 기록에 남습니다/),
  ).toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: '철회' }));
  expect(await screen.findByText('활성화 코드를 철회했습니다')).toBeInTheDocument();
  expect(post('/api/v1/org/activation-codes/code-wait/revoke')).toHaveLength(1);
});

test('패스키를 등록한 연결은 다시 보내기가 꺼지고 까닭이 보인다', async () => {
  myActions = ALL;
  codes = [
    {
      id: 'code-used',
      delivery: '링크 메일',
      used_at: '2026-11-22T00:00:00Z',
      used_device: '노트북',
      expires_at: '2026-11-25T00:00:00Z',
    },
  ];
  renderDetail(TARGET, '?tab=activation');
  expect(await screen.findByText(/이미 코드를 써서 패스키를 등록했습니다/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '다시 보내기' })).toBeDisabled();
  expect(screen.getByText('노트북')).toBeInTheDocument();
});

test('연결 해제는 한 번 물은 뒤 끊는다', async () => {
  myActions = ALL;
  renderDetail(TARGET, '?tab=activation');
  fireEvent.click(await screen.findByRole('button', { name: '연결 해제' }));
  expect(post(`/api/v1/org/accounts/${TARGET}/unlink`)).toHaveLength(0);
  expect(screen.getByText(/계정과 역할 할당은 남아/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '연결 해제' }));
  expect(await screen.findByText('연결을 해제했습니다')).toBeInTheDocument();
  expect(post(`/api/v1/org/accounts/${TARGET}/unlink`)[0].body).toEqual({});
});

test('해제된 계정은 해제한 때를 보이고 연결 해제 단추가 없다', async () => {
  myActions = ALL;
  detail = { ...detail, linked: false, unlinked_at: '2026-11-25T00:00:00Z' };
  renderDetail(TARGET, '?tab=activation');
  expect(await screen.findByText(/^연결 없음 · .* 해제$/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '연결 해제' })).toBeNull();
});

test('계정 삭제는 되돌릴 수 없다고 한 번 묻고, 지운 뒤 사용자 관리로 간다', async () => {
  myActions = ALL;
  renderDetail(TARGET, '');
  fireEvent.click(await screen.findByRole('button', { name: '계정 삭제' }));
  expect(post(`/api/v1/org/accounts/${TARGET}/retire`)).toHaveLength(0);
  const ask = screen.getByRole('group', { name: '계정 삭제' });
  expect(within(ask).getByText(/되돌릴 수 없음/)).toBeInTheDocument();
  fireEvent.click(within(ask).getByRole('button', { name: '계정 삭제' }));
  await waitFor(() => expect(post(`/api/v1/org/accounts/${TARGET}/retire`)).toHaveLength(1));
  await waitFor(() => expect(screen.queryByRole('heading', { name: '기획 A' })).toBeNull());
});

test('계정 삭제가 거부되면 서버의 까닭을 보이고 화면은 그대로다', async () => {
  myActions = ALL;
  fail[`POST /api/v1/org/accounts/${TARGET}/retire`] = 403;
  problem = {
    type: 'https://mlaa.dev/problems/action_not_permitted',
    title: '이 일을 할 권한이 없습니다',
  };
  renderDetail(TARGET, '');
  fireEvent.click(await screen.findByRole('button', { name: '계정 삭제' }));
  fireEvent.click(
    within(screen.getByRole('group', { name: '계정 삭제' })).getByRole('button', {
      name: '계정 삭제',
    }),
  );
  expect(await screen.findByText('이 일을 할 권한이 없습니다')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '기획 A' })).toBeInTheDocument();
});

test('소유자 계정은 삭제 단추가 꺼지고 까닭이 보인다 · 삭제된 계정은 삭제한 때를 보인다', async () => {
  myActions = ALL;
  detail = { ...detail, kind: '소유자' };
  renderDetail(TARGET, '');
  expect(await screen.findByText(/소유자 계정은 삭제할 수 없습니다/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '계정 삭제' })).toBeDisabled();
});

test('같은 사람 표지와 서버가 계산한 유효 권한을 쓴다', async () => {
  detail = {
    ...detail,
    role_grants: [
      {
        id: 'grant-1',
        role_id: 'r1',
        role_name: '조직 구성원',
        scope_kind: '조직',
        state: '유효',
        same_person: true,
      },
    ],
    effective_actions: [
      { action_id: 'P-VIEW-META', scope_kind: '조직' },
      { action_id: 'P-VIEW-CONTENT', scope_kind: '조직' },
      { action_id: 'P-VIEW-CONTENT', scope_kind: '프로젝트', scope_project_id: PROJECT },
      { action_id: 'P-REQ-WRITE', scope_kind: '프로젝트', scope_project_id: PROJECT },
    ],
  };
  renderDetail();
  const table = await screen.findByRole('table', { name: '역할 할당 표' });
  expect(within(table).getByText('같은 사람')).toBeInTheDocument();
  const eff = screen.getByRole('region', { name: '유효 권한' });
  expect(
    await within(eff).findByText('할 수 있는 행위 3 · 남에게 줄 수 있는 행위 1'),
  ).toBeInTheDocument();
});
