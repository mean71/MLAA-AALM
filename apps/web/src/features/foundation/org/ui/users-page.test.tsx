import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { RoleItem } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { roleOptions, validPhone } from '../model/accounts';
import { UsersPage } from './users-page';

const originalAdapter = client.defaults.adapter;

const OWNER = '019ac0de-0000-7000-8000-000000000001';
const ROLE_EDITOR = '019ac0de-0000-7000-8000-0000000000e1';
const ROLE_ORG = '019ac0de-0000-7000-8000-0000000000e2';
const ROLE_DEFAULTS = {
  version: 1,
  role_class: '일반',
  product_role: true,
  grantable: true,
  actions: [],
} satisfies Pick<RoleItem, 'version' | 'role_class' | 'product_role' | 'grantable' | 'actions'>;
const PROJECT = '019ac0de-0000-7000-8000-0000000000f1';

let seen: Array<{ call: string; body: Record<string, unknown>; key: unknown }> = [];
let accounts: unknown[] = [];
let fail: Record<string, number> = {};

/** 계약 모양의 대역 응답 — 계정 목록 · 역할 · 프로젝트 · 발급의 세 요청 */
const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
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
            actions: [{ action_id: 'P-GRANT', scope: '조직' }],
          },
        ] satisfies RoleItem[],
        total: 2,
        page: 1,
        size: 25,
      });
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
      id: 'acc-2',
      kind: '작업',
      display: '연결 없음 · 업무 계정 · 7f3a',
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
  const Stub = createRoutesStub([{ path: '/org/users', Component: UsersPage }]);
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

test('계정마다 한 줄 — 연결 없는 계정은 서버가 준 표시로, 소유자 계정에만 표지가 붙는다', async () => {
  renderUsers();

  const table = await screen.findByRole('table', { name: '계정 표' });
  await within(table).findByText('소유자 계정');
  const rows = within(table).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(within(rows[1]).getByText('소유자 계정')).toBeInTheDocument();
  expect(within(rows[1]).getByText('조직 · 소유자')).toBeInTheDocument();
  expect(within(rows[1]).getByText('인증됨')).toBeInTheDocument();
  expect(within(rows[2]).getByText('연결 없음 · 업무 계정 · 7f3a')).toBeInTheDocument();
  expect(within(rows[2]).getByText('연결 없음')).toBeInTheDocument();
  expect(screen.getByText('2건')).toBeInTheDocument();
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
  renderUsers('/org/users?dialog=issue');
  await screen.findByRole('heading', { name: '사용자 발급' });
  type(/휴대폰 번호/, '010-1234');

  screen.getByRole('button', { name: '발급' }).click();

  expect(await screen.findByText('이름을 적어 주세요')).toBeInTheDocument();
  expect(screen.getByText('이메일 형식이 아닙니다')).toBeInTheDocument();
  expect(screen.getByText('휴대폰 번호는 숫자 10~11자리로 적어 주세요')).toBeInTheDocument();
  expect(screen.getByText('권한 역할을 골라 주세요')).toBeInTheDocument();
  expect(screen.getByText('다른 길로 본인을 확인했는지 표시해 주세요')).toBeInTheDocument();
  expect(posts()).toEqual([]);
});

test('발급 — 구성원 등록 → 계정 발급(역할과 범위) → 연결 차례로 보내고 목록을 다시 읽는다', async () => {
  renderUsers();
  await screen.findByRole('table', { name: '계정 표' });
  screen.getByRole('button', { name: '사용자 발급' }).click();
  await screen.findByRole('heading', { name: '사용자 발급' });
  await screen.findByRole('option', { name: '편집자 (프로젝트)' });

  type('구성원 이름', ' 김작성 ');
  type('이메일', 'writer@example.com');
  fireEvent.change(screen.getByLabelText('권한 역할'), { target: { value: ROLE_EDITOR } });
  // 프로젝트 범위의 역할이면 프로젝트를 고른다
  fireEvent.change(await screen.findByLabelText('범위'), { target: { value: PROJECT } });
  screen.getByLabelText(/다른 길로 확인함/).click();
  const before = seen.filter((item) => item.call === 'GET /api/v1/org/accounts').length;
  screen.getByRole('button', { name: '발급' }).click();

  expect(await screen.findByRole('status')).toHaveTextContent('계정을 발급했습니다');
  expect(posts()).toEqual([
    'POST /api/v1/org/members',
    'POST /api/v1/org/accounts',
    'POST /api/v1/org/accounts/account-1/link',
  ]);
  const body = (call: string) => seen.find((item) => item.call === call)!.body;
  expect(body('POST /api/v1/org/members')).toEqual({ name: '김작성', email: 'writer@example.com' });
  expect(body('POST /api/v1/org/accounts')).toEqual({
    role_grants: [{ role_id: ROLE_EDITOR, scope_kind: '프로젝트', scope_project_id: PROJECT }],
  });
  expect(body('POST /api/v1/org/accounts/account-1/link')).toEqual({
    member_id: 'member-1',
    confirmed_out_of_band: true,
    send_link_mail: true,
  });
  // 활성화 코드는 화면에 보이지 않는다
  expect(screen.queryByText(/ACT-ONCE/)).toBeNull();
  await waitFor(() =>
    expect(seen.filter((item) => item.call === 'GET /api/v1/org/accounts').length).toBeGreaterThan(
      before,
    ),
  );
  await waitFor(() => expect(screen.queryByRole('heading', { name: '사용자 발급' })).toBeNull());
});

test('발급하지 못하면 까닭을 양식 위에 보이고 적은 값은 그대로 둔다', async () => {
  fail['POST /api/v1/org/accounts'] = 403;
  renderUsers('/org/users?dialog=issue');
  await screen.findByRole('option', { name: '조직 관리자 (조직)' });
  type('구성원 이름', '김작성');
  type('이메일', 'writer@example.com');
  fireEvent.change(screen.getByLabelText('권한 역할'), { target: { value: ROLE_ORG } });
  screen.getByLabelText(/다른 길로 확인함/).click();
  screen.getByRole('button', { name: '발급' }).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('이 역할을 줄 권한이 없어');
  expect(screen.getByLabelText('구성원 이름')).toHaveValue('김작성');
  // 조직 범위의 역할이면 범위 칸이 없다
  expect(screen.queryByLabelText('범위')).toBeNull();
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
      items: [{ ...ROLE_DEFAULTS, id: 'm', name: '구성원' }],
      total: 1,
      page: 1,
      size: 25,
    }),
  ).toEqual([{ id: 'm', name: '구성원', scope: null, version: 1 }]);
  expect(roleOptions(undefined)).toEqual([]);
});

test('휴대폰 번호는 비우거나 숫자 10~11자리', () => {
  expect(validPhone('')).toBe(true);
  expect(validPhone('01012345678')).toBe(true);
  expect(validPhone('010-1234-5678')).toBe(false);
  expect(validPhone('0101234')).toBe(false);
});
