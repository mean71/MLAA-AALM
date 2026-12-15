import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { RoleItem } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import {
  grantChoices,
  internationalPhone,
  localPhone,
  pickedGrants,
  roleOptions,
  validPhone,
} from '../model/accounts';
import { codeState } from '../model/codes';
import { parentChoices, teamLines } from '../model/teams';
import { UsersPage } from './users-page';

const originalAdapter = client.defaults.adapter;

const OWNER = '019ac0de-0000-7000-8000-000000000001';
const ROLE_EDITOR = '019ac0de-0000-7000-8000-0000000000e1';
const ROLE_ORG = '019ac0de-0000-7000-8000-0000000000e2';
const ROLE_BASE = '019ac0de-0000-7000-8000-0000000000e3';
const ROLE_REGISTER = '019ac0de-0000-7000-8000-0000000000e4';
const ROLE_APPROVER = '019ac0de-0000-7000-8000-0000000000e5';
const ROLE_DEFAULTS = {
  version: 1,
  role_class: '일반',
  product_role: true,
  grantable: true,
  actions: [],
} satisfies Pick<RoleItem, 'version' | 'role_class' | 'product_role' | 'grantable' | 'actions'>;
const PROJECT = '019ac0de-0000-7000-8000-0000000000f1';

let seen: Array<{ call: string; url: string; body: Record<string, unknown>; key: unknown }> = [];
let myActions: string[] = [];
let accounts: unknown[] = [];
let fail: Record<string, number> = {};
let teams: unknown[] = [];
const TEAM_PLAN = '019ac0de-0000-7000-8000-0000000000b1';
const TEAM_DEV = '019ac0de-0000-7000-8000-0000000000b2';

/** 계약 모양의 대역 응답 — 계정 목록 · 역할 · 프로젝트 · 발급의 세 요청 */
const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
    url: config.url ?? '',
    body: typeof config.data === 'string' ? JSON.parse(config.data) : {},
    key: config.headers.get('Idempotency-Key'),
  });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  if (fail[call]) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: fail[call],
        statusText: '',
        data: {},
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  switch (call) {
    case 'GET /api/v1/me':
      return ok(200, { id: OWNER, kind: '소유자', member_name: '정하람' });
    case 'GET /api/v1/me/permissions':
      return ok(200, { scope_kind: '조직', authz_version: 1, actions: myActions });
    case 'GET /api/v1/org/accounts':
      return ok(200, { items: accounts, total: accounts.length, page: 1, size: 25 });
    case 'GET /api/v1/org/roles':
      return ok(200, {
        items: [
          {
            ...ROLE_DEFAULTS,
            id: ROLE_EDITOR,
            name: '편집자',
            scope: '프로젝트',
            actions: [
              { action_id: 'P-REQ', scope: '프로젝트' },
              { action_id: 'P-TASK', scope: '프로젝트' },
            ],
          },
          {
            ...ROLE_DEFAULTS,
            id: ROLE_ORG,
            name: '조직 관리자',
            scope: '조직',
            actions: [
              { action_id: 'P-GRANT', scope: '조직' },
              { action_id: 'P-PROJECT', scope: '조직' },
            ],
          },
          { ...ROLE_DEFAULTS, id: ROLE_BASE, name: '조직 구성원' },
          {
            ...ROLE_DEFAULTS,
            id: ROLE_REGISTER,
            name: '프로젝트 만드는 사람',
            scope: '조직',
            actions: [{ action_id: 'P-PROJECT', scope: '조직' }],
          },
          {
            ...ROLE_DEFAULTS,
            id: ROLE_APPROVER,
            name: '승인자',
            role_class: '승인 전용',
            scope: '프로젝트',
            actions: [{ action_id: 'P-BASELINE-CHANGE', scope: '프로젝트' }],
          },
        ] satisfies RoleItem[],
        total: 5,
        page: 1,
        size: 25,
      });
    case 'GET /api/v1/org/teams':
      return ok(200, { items: teams, total: teams.length, page: 1, size: 50 });
    case 'POST /api/v1/org/teams':
      return ok(201, { id: 'team-new' });
    case `PUT /api/v1/org/teams/${TEAM_DEV}`:
      return ok(200, { id: TEAM_DEV });
    case `POST /api/v1/org/teams/${TEAM_PLAN}/archive`:
      return ok(200, { id: TEAM_PLAN });
    case 'GET /api/v1/projects':
      return ok(200, { items: [{ id: PROJECT, name: 'MLAA' }], total: 1, page: 1, size: 25 });
    case 'POST /api/v1/org/members':
      return ok(201, { id: 'member-1' });
    case 'POST /api/v1/org/accounts':
      return ok(201, { id: 'account-1' });
    case 'POST /api/v1/org/accounts/account-1/link':
      return ok(201, {
        link_id: 'link-1',
        activation_code_id: 'code-1',
        activation_code: 'ACT-ONCE',
        activation_code_expires_at: '2026-11-28T00:00:00Z',
      });
    default:
      return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
  }
};

beforeEach(() => {
  seen = [];
  fail = {};
  myActions = ['P-ACCOUNT-ISSUE', 'P-GRANT', 'P-TEAM-WRITE'];
  teams = [
    {
      id: TEAM_DEV,
      name: '개발팀',
      parent_id: TEAM_PLAN,
      memberships: [
        { id: 'm1', team_id: TEAM_DEV, member_id: 'x1', joined_at: '2026-11-20T00:00:00Z' },
        {
          id: 'm2',
          team_id: TEAM_DEV,
          member_id: 'x2',
          joined_at: '2026-11-20T00:00:00Z',
          left_at: '2026-11-21T00:00:00Z',
        },
      ],
    },
    { id: TEAM_PLAN, name: '기획팀', memberships: [] },
  ];
  accounts = [
    {
      id: OWNER,
      kind: '소유자',
      display: '정하람',
      linked: true,
      member_name: '정하람',
      email_state: '인증됨',
      roles: [{ role_id: 'r0', role_name: '소유자', scope_kind: '조직' }],
    },
    {
      id: '7f3a0000-0000-7000-8000-000000000002',
      kind: '작업',
      display: '연결 없음 · 작업',
      linked: false,
      roles: [],
    },
  ];
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderUsers(entry = '/org/users') {
  const Stub = createRoutesStub([
    { path: '/org/users', Component: UsersPage },
    {
      path: '/org/users/:accountId',
      Component: () => {
        const location = useLocation();
        return (
          <p>
            상세 {location.pathname}
            {location.search} {JSON.stringify(location.state)}
          </p>
        );
      },
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
}

function type(label: string | RegExp, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

function posts(): string[] {
  return seen.map((item) => item.call).filter((call) => call.startsWith('POST'));
}

test('계정마다 한 줄 — 설계의 여섯 열, 연결 없는 계정은 짧은 번호까지, 소유자 계정에만 표지가 붙는다', async () => {
  renderUsers();

  const table = await screen.findByRole('table', { name: '계정 표' });
  await within(table).findByText('소유자 계정');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual([
    '계정',
    '연결된 구성원',
    '팀',
    '받은 역할(범위마다)',
    '이메일 인증',
    '계정 상태',
    '동작',
  ]);
  const rows = within(table).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(within(rows[1]).getByText('소유자 계정')).toBeInTheDocument();
  expect(within(rows[1]).getByText('조직 전체 · 소유자')).toBeInTheDocument();
  expect(within(rows[1]).getByText('인증됨')).toBeInTheDocument();
  expect(within(rows[1]).getByText('활성')).toBeInTheDocument();
  // 자기 계정 · 소유자 계정에는 역할 주기가 없다
  expect(within(rows[1]).queryByRole('button', { name: /역할 주기/ })).toBeNull();
  expect(within(rows[2]).getByText('연결 없음 · 작업 · 7f3a0000')).toBeInTheDocument();
  expect(within(rows[2]).getAllByText('연결 없음')).toHaveLength(2);
  expect(within(rows[2]).getByText('해당 없음')).toBeInTheDocument();
  expect(screen.getByText('2건')).toBeInTheDocument();

  fireEvent.click(within(rows[2]).getByRole('button', { name: /에게 역할 주기$/ }));
  expect(
    await screen.findByText(
      /상세 \/org\/users\/7f3a0000-0000-7000-8000-000000000002\?tab=roles&give=1/,
    ),
  ).toBeInTheDocument();
});

test('쪽 크기는 50으로 시작하고 25 · 50 · 100에서 고르면 1쪽부터 다시 읽는다', async () => {
  renderUsers();
  await screen.findByText('2건');
  expect(seen.find((item) => item.call === 'GET /api/v1/org/accounts')?.url).toMatch(/size=50/);
  fireEvent.change(screen.getByLabelText('쪽마다'), { target: { value: '100' } });
  await waitFor(() =>
    expect(seen.filter((item) => item.call === 'GET /api/v1/org/accounts').at(-1)?.url).toMatch(
      /page=1.*size=100|size=100.*page=1/,
    ),
  );
});

test('계정 발급 권한이 없으면 발급 단추가 꺼져 있고 까닭이 보인다', async () => {
  myActions = [];
  renderUsers();
  expect(await screen.findByText('계정 발급 권한이 없습니다')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '사용자 발급' })).toBeDisabled();
});

test('적은 값이 있을 때 취소하면 버릴지 한 번 묻는다', async () => {
  renderUsers('/org/users?panel=issue');
  await screen.findByRole('heading', { name: '사용자 발급' });
  type('구성원 이름', '김작성');
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.getByText('저장하지 않은 내용이 있습니다')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '계속 편집' }));
  expect(screen.getByLabelText('구성원 이름')).toHaveValue('김작성');
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  fireEvent.click(screen.getByRole('button', { name: '버리고 나가기' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: '사용자 발급' })).toBeNull());
});

test('조건에 맞는 계정이 없으면 빈 상태 글을 보인다', async () => {
  accounts = [];
  renderUsers();

  expect(await screen.findByText('조건에 맞는 계정이 없습니다')).toBeInTheDocument();
});

test('볼 수 없으면 이 주소 그대로 없음 화면을 보인다', async () => {
  fail['GET /api/v1/org/accounts'] = 403;
  renderUsers();

  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
});

test('필수 칸과 본인 확인 표시가 없으면 발급하지 않고 칸 아래에 알린다', async () => {
  renderUsers('/org/users?panel=issue');
  await screen.findByRole('heading', { name: '사용자 발급' });
  type(/휴대폰 번호/, '010-1234');

  screen.getByRole('button', { name: '발급' }).click();

  expect(await screen.findByText('이름을 적어 주세요')).toBeInTheDocument();
  expect(screen.getByText('이메일 형식이 아닙니다')).toBeInTheDocument();
  expect(screen.getByText('휴대폰 번호는 숫자 10~11자리로 적어 주세요')).toBeInTheDocument();
  expect(screen.getByText('다른 길로 본인을 확인했는지 표시해 주세요')).toBeInTheDocument();
  expect(posts()).toEqual([]);
});

test('발급 — 바탕 · 켠 조직 역할 · 프로젝트마다 켠 역할들을 한 요청의 할당 여럿으로 보내고 활성화 탭으로 간다', async () => {
  renderUsers();
  await screen.findByRole('table', { name: '계정 표' });
  await waitFor(() => expect(screen.getByRole('button', { name: '사용자 발급' })).toBeEnabled());
  screen.getByRole('button', { name: '사용자 발급' }).click();
  await screen.findByRole('heading', { name: '사용자 발급' });
  // 역할은 드롭다운 하나가 아니다 — 바탕은 늘 켜져 있고 끌 수 없다
  const base = await screen.findByRole('checkbox', { name: /조직 구성원/ });
  expect(base).toBeChecked();
  expect(base).toBeDisabled();
  expect(screen.queryByLabelText('권한 역할')).toBeNull();

  type('구성원 이름', ' 김작성 ');
  type('이메일', 'writer@example.com');
  fireEvent.click(screen.getByRole('checkbox', { name: /프로젝트 만드는 사람/ }));
  fireEvent.click(screen.getByRole('button', { name: '프로젝트 더하기' }));
  const row = screen.getByRole('group', { name: '프로젝트 1' });
  fireEvent.change(within(row).getByLabelText('프로젝트'), { target: { value: PROJECT } });
  fireEvent.click(within(row).getByRole('checkbox', { name: '편집자' }));
  // 승인자는 발급에 붙이지 않는다 — 꺼 둔 칸과 까닭만 보인다
  expect(within(row).getByRole('checkbox', { name: /승인자/ })).toBeDisabled();
  screen.getByLabelText(/다른 길로 확인함/).click();
  screen.getByRole('button', { name: '발급' }).click();

  expect(
    await screen.findByText('상세 /org/users/account-1?tab=activation {"issued":true}'),
  ).toBeInTheDocument();
  expect(posts()).toEqual([
    'POST /api/v1/org/members',
    'POST /api/v1/org/accounts',
    'POST /api/v1/org/accounts/account-1/link',
  ]);
  const body = (call: string) => seen.find((item) => item.call === call)!.body;
  expect(body('POST /api/v1/org/members')).toEqual({ name: '김작성', email: 'writer@example.com' });
  expect(body('POST /api/v1/org/accounts')).toEqual({
    role_grants: [
      { role_id: ROLE_BASE, scope_kind: '조직' },
      { role_id: ROLE_REGISTER, scope_kind: '조직' },
      { role_id: ROLE_EDITOR, scope_kind: '프로젝트', scope_project_id: PROJECT },
    ],
  });
  expect(body('POST /api/v1/org/accounts/account-1/link')).toEqual({
    member_id: 'member-1',
    confirmed_out_of_band: true,
    send_link_mail: true,
  });
  // 활성화 코드는 화면에 보이지 않는다 — 받은 사람의 메일로만 간다
  expect(screen.queryByText(/ACT-ONCE/)).toBeNull();
});

test('프로젝트 줄은 프로젝트와 켠 역할이 있어야 하고 같은 프로젝트는 두 번 고르지 않는다', async () => {
  renderUsers('/org/users?panel=issue');
  await screen.findByRole('checkbox', { name: /조직 구성원/ });
  type('구성원 이름', '김작성');
  type('이메일', 'writer@example.com');
  screen.getByLabelText(/다른 길로 확인함/).click();
  fireEvent.click(screen.getByRole('button', { name: '프로젝트 더하기' }));
  screen.getByRole('button', { name: '발급' }).click();
  expect(await screen.findByText('프로젝트를 골라 주세요')).toBeInTheDocument();

  const first = screen.getByRole('group', { name: '프로젝트 1' });
  fireEvent.change(within(first).getByLabelText('프로젝트'), { target: { value: PROJECT } });
  screen.getByRole('button', { name: '발급' }).click();
  expect(await screen.findByText('이 프로젝트에서 줄 역할을 켜 주세요')).toBeInTheDocument();

  fireEvent.click(within(first).getByRole('checkbox', { name: '편집자' }));
  fireEvent.click(screen.getByRole('button', { name: '프로젝트 더하기' }));
  const second = screen.getByRole('group', { name: '프로젝트 2' });
  fireEvent.change(within(second).getByLabelText('프로젝트'), { target: { value: PROJECT } });
  fireEvent.click(within(second).getByRole('checkbox', { name: '편집자' }));
  screen.getByRole('button', { name: '발급' }).click();
  expect(await screen.findByText('이미 고른 프로젝트입니다')).toBeInTheDocument();
  expect(posts()).toEqual([]);
});

test('발급하지 못하면 까닭을 양식 위에 보이고 적은 값은 그대로 둔다', async () => {
  fail['POST /api/v1/org/accounts'] = 403;
  renderUsers('/org/users?panel=issue');
  await screen.findByRole('checkbox', { name: /조직 관리자/ });
  type('구성원 이름', '김작성');
  type('이메일', 'writer@example.com');
  fireEvent.click(screen.getByRole('checkbox', { name: /조직 관리자/ }));
  // 조직 관리자가 다른 조직 역할의 일을 모두 덮으면 — 켜진 채 꺼 두고 따로 보내지 않는다
  const register = screen.getByRole('checkbox', { name: /프로젝트 만드는 사람/ });
  expect(register).toBeChecked();
  expect(register).toBeDisabled();
  expect(screen.getByText('조직 관리자에 들어 있습니다')).toBeInTheDocument();
  screen.getByLabelText(/다른 길로 확인함/).click();
  screen.getByRole('button', { name: '발급' }).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('내가 줄 수 없는 것이 있어');
  expect(screen.getByLabelText('구성원 이름')).toHaveValue('김작성');
  const body = seen.find((item) => item.call === 'POST /api/v1/org/accounts')!.body;
  expect(body).toEqual({
    role_grants: [
      { role_id: ROLE_BASE, scope_kind: '조직' },
      { role_id: ROLE_ORG, scope_kind: '조직' },
    ],
  });
});

test('역할 목록을 바탕 · 조직 전체 · 프로젝트 역할 · 승인으로 자료에 따라 나누고 범위가 섞인 역할은 뺀다', () => {
  const choices = grantChoices({
    items: [
      { ...ROLE_DEFAULTS, id: 'm', name: '조직 구성원' },
      {
        ...ROLE_DEFAULTS,
        id: 'r',
        name: '프로젝트 만드는 사람',
        scope: '조직',
        actions: [{ action_id: 'P-PROJECT', scope: '조직' }],
      },
      {
        ...ROLE_DEFAULTS,
        id: 'e',
        name: '편집자',
        scope: '프로젝트',
        actions: [{ action_id: 'P-REQ', scope: '프로젝트' }],
      },
      { ...ROLE_DEFAULTS, id: 'x', name: '승인자', role_class: '승인 전용', grantable: false },
      { ...ROLE_DEFAULTS, id: 'o', name: '소유자', role_class: '주인', grantable: false },
      { ...ROLE_DEFAULTS, id: 'g', name: '못 주는 역할', scope: '조직', grantable: false },
      {
        ...ROLE_DEFAULTS,
        id: 'mix',
        name: '섞인 역할',
        actions: [
          { action_id: 'P-GRANT', scope: '조직' },
          { action_id: 'P-REQ', scope: '프로젝트' },
        ],
      },
    ],
    total: 7,
    page: 1,
    size: 25,
  });
  expect(choices.base?.id).toBe('m');
  expect(choices.org.map((choice) => choice.name)).toEqual(['프로젝트 만드는 사람']);
  expect(choices.project.map((choice) => choice.name)).toEqual(['편집자']);
  expect(choices.approver?.id).toBe('x');
  // 이미 받은 바탕은 다시 보내지 않고, 역할 탭에서는 바탕을 켰을 때만 보낸다
  expect(pickedGrants(choices, new Set(), [], new Set(['m']), false)).toEqual([]);
  expect(
    pickedGrants(choices, new Set(['r']), [], new Set(), false).map((grant) => grant.role.id),
  ).toEqual(['r']);
});

test('역할마다 한 줄인 응답에서 이름과 버전, 줄 수 있는 범위를 읽는다', () => {
  expect(
    roleOptions({
      items: [
        { ...ROLE_DEFAULTS, id: 'a', name: '편집자', version: 3, scope: '프로젝트' },
        { ...ROLE_DEFAULTS, id: 'b', name: '운영자', scope: '서비스' },
        { ...ROLE_DEFAULTS, id: 'o', name: '주인', role_class: '주인', grantable: false },
        { ...ROLE_DEFAULTS, id: 'x', name: '승인자', role_class: '승인 전용', grantable: false },
      ],
      total: 4,
      page: 1,
      size: 25,
    }),
  ).toEqual([{ id: 'a', name: '편집자', scope: '프로젝트', version: 3 }]);
  expect(
    roleOptions({
      items: [{ ...ROLE_DEFAULTS, id: 'm', name: '조직 구성원' }],
      total: 1,
      page: 1,
      size: 25,
    }),
  ).toEqual([{ id: 'm', name: '조직 구성원', scope: null, version: 1 }]);
  expect(roleOptions(undefined)).toEqual([]);
});

test('휴대폰 번호는 비우거나 숫자 10~11자리', () => {
  expect(validPhone('')).toBe(true);
  expect(validPhone('01012345678')).toBe(true);
  expect(validPhone('010-1234-5678')).toBe(false);
  expect(validPhone('0101234')).toBe(false);
});

function accountCalls() {
  return seen.filter((item) => item.call === 'GET /api/v1/org/accounts').map((item) => item.url);
}

test('찾기와 정렬은 서버 조건으로 보내고 1쪽부터 다시 읽는다', async () => {
  renderUsers();
  await screen.findByText('계정 2 · 연결 없음 1 · 팀 2');
  fireEvent.change(screen.getByLabelText('이름으로 찾기'), { target: { value: ' 기획 ' } });
  fireEvent.click(screen.getByRole('button', { name: '찾기' }));
  await waitFor(() => expect(accountCalls().at(-1)).toMatch(/q=%EA%B8%B0%ED%9A%8D/));
  expect(accountCalls().at(-1)).toMatch(/page=1/);
  expect(await screen.findByText('찾은 계정 2 · 팀 2')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('정렬'), { target: { value: '-display' } });
  await waitFor(() => expect(accountCalls().at(-1)).toMatch(/sort=-display/));
  // 거르기 · 묶기는 서버가 받지 않으므로 보내지 않는다
  expect(accountCalls().some((url) => /filter=|group=/.test(url))).toBe(false);
});

test(
  '다시 불러오지 못하면 앞에 보던 목록을 그대로 두고 까닭을 알린다',
  { timeout: 15000 },
  async () => {
    renderUsers();
    await screen.findByText('계정 2 · 연결 없음 1 · 팀 2');
    fail['GET /api/v1/org/accounts'] = 503;
    fireEvent.change(screen.getByLabelText('이름으로 찾기'), { target: { value: '없는' } });
    fireEvent.click(screen.getByRole('button', { name: '찾기' }));
    expect(
      await screen.findByText(/앞에 보던 목록을 그대로 둡니다/, undefined, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('table', { name: '계정 표' })).toHaveTextContent('정하람');
  },
);

test('팀 보기 — 상위 팀 아래에 들여 쓰고 지금 들어 있는 구성원만 센다, 할당 한눈에 보기는 없다', async () => {
  renderUsers();
  const tabs = await screen.findByRole('tablist', { name: '보기' });
  expect(
    within(tabs)
      .getAllByRole('tab')
      .map((tab) => tab.textContent),
  ).toEqual(['계정', '팀', '권한 설정']);
  fireEvent.click(within(tabs).getByRole('tab', { name: '팀' }));
  const table = await screen.findByRole('table', { name: '팀 표' });
  await within(table).findByText('개발팀', { exact: false });
  const rows = within(table).getAllByRole('row');
  expect(rows.map((row) => row.textContent)).toEqual([
    '팀상위 팀구성원 수동작',
    '기획팀—0편집보관하위 팀이 있어 보관할 수 없음',
    '└ 개발팀기획팀1편집보관구성원이 있어 보관할 수 없음',
  ]);
  // 구성원이나 보관하지 않은 하위 팀이 있는 팀은 보관 단추를 끄고 까닭을 보인다
  expect(screen.getByRole('button', { name: '개발팀 보관' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '기획팀 보관' })).toBeDisabled();
  expect(seen.find((item) => item.call === 'GET /api/v1/org/teams')?.url).toMatch(/sort=name/);
});

test('팀 보관 — 그 줄 아래에서 한 번 묻고 보관한다', async () => {
  // 하위 팀이 없는 기획팀
  teams = teams.map((team) => ({ ...(team as object), parent_id: undefined }));
  renderUsers('/org/users?view=teams');
  const table = await screen.findByRole('table', { name: '팀 표' });
  fireEvent.click(await within(table).findByRole('button', { name: '기획팀 보관' }));
  const ask = await screen.findByRole('group', { name: /「기획팀」 팀을 보관할까요/ });
  expect(seen.some((item) => item.call.endsWith('/archive'))).toBe(false);
  fireEvent.click(within(ask).getByRole('button', { name: '보관' }));
  expect(await screen.findByText('팀을 보관했습니다')).toBeInTheDocument();
  expect(
    seen.filter((item) => item.call === `POST /api/v1/org/teams/${TEAM_PLAN}/archive`),
  ).toHaveLength(1);
});

test('팀 더하기 — 표 맨 위 카드에 이름과 상위 팀을 적어 저장한다', async () => {
  renderUsers('/org/users?view=teams');
  await screen.findByRole('table', { name: '팀 표' });
  fireEvent.click(await screen.findByRole('button', { name: '팀 더하기' }));
  const card = screen.getByRole('region', { name: '팀 더하기' });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await within(card).findByText('팀 이름을 적어 주세요')).toBeInTheDocument();
  expect(posts()).toEqual([]);
  fireEvent.change(within(card).getByLabelText('팀 이름'), { target: { value: ' 운영팀 ' } });
  fireEvent.change(within(card).getByLabelText(/상위 팀/), { target: { value: TEAM_PLAN } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
  const created = seen.filter((item) => item.call === 'POST /api/v1/org/teams');
  expect(created[0].body).toEqual({ name: '운영팀', parent_id: TEAM_PLAN });
  expect(screen.queryByRole('region', { name: '팀 더하기' })).toBeNull();
});

test('팀 편집 — 그 줄 아래 카드, 자기 아래 팀은 상위 팀으로 고를 수 없고 이름이 겹치면 칸에 까닭을 보인다', async () => {
  fail[`PUT /api/v1/org/teams/${TEAM_DEV}`] = 422;
  renderUsers('/org/users?view=teams');
  const table = await screen.findByRole('table', { name: '팀 표' });
  fireEvent.click(await within(table).findByRole('button', { name: '개발팀 편집' }));
  const card = within(table).getByRole('region', { name: '개발팀 편집' });
  const parent = within(card).getByLabelText(/상위 팀/);
  expect(parent).toHaveValue(TEAM_PLAN);
  expect(within(parent).queryByRole('option', { name: '개발팀' })).toBeNull();
  fireEvent.change(within(card).getByLabelText('팀 이름'), { target: { value: '기획팀' } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await within(card).findByRole('alert')).toBeInTheDocument();
  expect(within(card).getByLabelText('팀 이름')).toHaveValue('기획팀');
  expect(seen.filter((item) => item.call === `PUT /api/v1/org/teams/${TEAM_DEV}`)[0].body).toEqual({
    name: '기획팀',
    parent_id: TEAM_PLAN,
  });
});

test('팀 쓰기 권한이 없으면 팀 더하기 · 편집이 꺼지고 까닭이 보인다', async () => {
  myActions = ['P-ACCOUNT-ISSUE'];
  renderUsers('/org/users?view=teams');
  expect(await screen.findByText('팀 쓰기 권한이 없습니다')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '팀 더하기' })).toBeDisabled();
  const table = await screen.findByRole('table', { name: '팀 표' });
  expect(await within(table).findByRole('button', { name: '개발팀 편집' })).toBeDisabled();
});

test('계정을 삭제하고 돌아오면 삭제했다고 알린다', async () => {
  const Stub = createRoutesStub([{ path: '/org/users', Component: UsersPage }]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[{ pathname: '/org/users', state: { retired: true } }]} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText('계정을 삭제했습니다')).toHaveAttribute('role', 'status');
});

test('휴대폰은 숫자로 받아 국제 형식으로 보내고, 저장된 국제 형식은 숫자로 되돌린다', () => {
  expect(internationalPhone('01012345678')).toBe('+821012345678');
  expect(internationalPhone('  ')).toBe('');
  expect(localPhone('+821012345678')).toBe('01012345678');
  expect(localPhone('01012345678')).toBe('01012345678');
  expect(localPhone(undefined)).toBe('');
});

test('상위 팀으로는 자기와 자기 아래 팀, 보관한 팀을 고를 수 없다', () => {
  const all = [
    { id: 'a', name: '가', memberships: [] },
    { id: 'b', name: '나', parent_id: 'a', memberships: [] },
    { id: 'c', name: '다', parent_id: 'b', memberships: [] },
    { id: 'd', name: '라', archived_at: '2026-11-01T00:00:00Z', memberships: [] },
    { id: 'e', name: '마', memberships: [] },
  ];
  expect(parentChoices(all, 'a').map((team) => team.id)).toEqual(['e']);
  expect(parentChoices(all, 'c').map((team) => team.id)).toEqual(['a', 'b', 'e']);
  expect(teamLines(all).map((line) => `${line.team.id}${line.depth}`)).toEqual([
    'a0',
    'b1',
    'c2',
    'd0',
    'e0',
  ]);
});

test('활성화 코드 상태는 철회 › 씀 › 기한 지남 › 대기 차례로 계산한다', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const base = { id: 'c', delivery: '링크 메일' as const };
  expect(codeState({ ...base, revoked_at: 'x', used_at: 'y' }, now)).toBe('revoked');
  expect(codeState({ ...base, used_at: 'y', expires_at: '2026-11-01T00:00:00Z' }, now)).toBe(
    'used',
  );
  expect(codeState({ ...base, expires_at: '2026-11-01T00:00:00Z' }, now)).toBe('expired');
  expect(codeState({ ...base, expires_at: '2026-12-02T00:00:00Z' }, now)).toBe('waiting');
});
