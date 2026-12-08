import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import type { Me } from '../model/session';
import { WorkAccountStep } from './work-account-step';

const originalAdapter = client.defaults.adapter;

const ME: Me = {
  id: '019ac0de-0000-7000-8000-0000000000a1',
  kind: '소유자',
  member_name: '김하람',
  mem_id: '019ac0de-0000-7000-8000-0000000000b1',
  org_name: '하람 조직',
};
const BASE_ROLE = '00000000-0000-7000-8000-0000000000a2';
const WORK = '019ac0de-0000-7000-8000-0000000000c1';
const OPEN_CODE = '019ac0de-0000-7000-8000-0000000000d1';
/** 다른 관리자가 남에게 주려고 발급해 둔 계정 — WORK보다 나중에 만든 것 */
const OTHERS = '019ac0de-0000-7000-8000-0000000000c9';
const ADMIN = '019ac0de-0000-7000-8000-0000000000a9';

/** 서버의 지금 상태 — 내 구성원에 이어진 업무 계정이 있나, 그 계정이 첫 접속을 마쳤나 */
let linked = false;
let registered = false;
/** 내가 앞서 발급해 둔 또 하나의 계정 — WORK보다 나중에 만든 것 */
const WORK_LATER = '019ac0de-0000-7000-8000-0000000000c5';

/** 발급은 됐고 한 번도 연결되지 않은 업무 계정 — ID · 발급한 계정 · 발급한 때 */
let stray: Array<{ id: string; issuer: string; issuedAt?: string }> = [];
/** 계정 목록의 앞쪽을 채우는 다른 사람들의 계정 수 — 쪽 넘기기를 볼 때만 쓴다 */
let crowd = 0;
let seen: Array<{
  call: string;
  body: Record<string, unknown>;
  key: unknown;
  page: number | undefined;
}> = [];
let fail: Record<string, number> = {};
const onLoggedOut = vi.fn();

const adapter: AxiosAdapter = (config) => {
  const [path, search] = (config.url ?? '').split('?');
  const asked =
    (config.params as { page?: number } | undefined)?.page ??
    new URLSearchParams(search ?? '').get('page');
  const page = asked == null ? undefined : Number(asked);
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
    body: typeof config.data === 'string' ? JSON.parse(config.data) : {},
    key: config.headers.get('Idempotency-Key'),
    page,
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
  const detailOf = /^GET \/api\/v1\/org\/accounts\/([^/]+)$/.exec(call)?.[1];
  const strayAccount = stray.find((account) => account.id === detailOf);
  if (detailOf && (strayAccount || detailOf === WORK)) {
    return ok(200, {
      id: detailOf,
      kind: '작업',
      display: `연결 없음 · 작업 · ${detailOf.slice(-2)}`,
      linked: false,
      issuer_id: strayAccount?.issuer,
      issued_at: strayAccount?.issuedAt ?? '2026-12-03T00:00:00Z',
      team_memberships: [],
      role_grants: [],
      effective_actions: [],
      action_grants: [
        {
          id: 'direct',
          action_id: 'P-PROJECT-CREATE',
          scope_kind: '조직',
          state: '효력 없음',
          by_id: strayAccount?.issuer,
          basis_grant_id: 'basis',
          granted_at: '2026-12-03T00:00:00Z',
          same_person: false,
        },
      ],
    });
  }
  switch (call) {
    case 'GET /api/v1/org/accounts': {
      const all = [
        {
          id: ME.id,
          kind: '소유자',
          display: '김하람 · 소유자',
          linked: true,
          member_id: ME.mem_id,
          roles: [],
        },
        ...(linked
          ? [
              {
                id: WORK,
                kind: '작업',
                display: '김하람 · 작업',
                linked: true,
                member_id: ME.mem_id,
                roles: [],
              },
            ]
          : []),
        ...Array.from({ length: crowd }, (_, index) => ({
          id: `crowd-${index}`,
          kind: '작업',
          display: `구성원 ${index} · 작업`,
          linked: true,
          member_id: `crowd-member-${index}`,
          roles: [],
        })),
        ...stray.map((account) => ({
          id: account.id,
          kind: '작업',
          display: '연결 없음 · 작업',
          linked: false,
          roles: [],
        })),
      ];
      const at = page ?? 1;
      return ok(200, {
        items: all.slice((at - 1) * 100, at * 100),
        total: all.length,
        page: at,
        size: 100,
      });
    }
    case 'GET /api/v1/org/roles':
      return ok(200, {
        items: [
          {
            id: 'owner-role',
            name: '소유자',
            version: 1,
            role_class: '주인',
            product_role: true,
            scope: '조직',
            actions: [{ action_id: 'P-PROJECT-CREATE', scope: '조직' }],
            grantable_actions: [],
          },
          {
            id: BASE_ROLE,
            name: '조직 구성원',
            version: 1,
            role_class: '일반',
            product_role: true,
            scope: '조직',
            actions: [],
            grantable_actions: [],
          },
        ],
        total: 2,
        page: 1,
        size: 2,
      });
    case 'POST /api/v1/org/accounts':
      stray.push({ id: WORK, issuer: ME.id! });
      return ok(201, { id: WORK });
    case `POST /api/v1/org/accounts/${WORK}/link`:
      linked = true;
      stray = stray.filter((account) => account.id !== WORK);
      return ok(201, {
        link_id: 'link',
        activation_code_id: OPEN_CODE,
        activation_code: '방금 받은 코드',
        activation_code_expires_at: '2026-12-10T00:00:00Z',
      });
    case `GET /api/v1/org/accounts/${WORK}/activation-codes`:
      return ok(200, {
        items: [
          {
            id: OPEN_CODE,
            delivery: '화면',
            expires_at: '2026-12-10T00:00:00Z',
            ...(registered ? { used_at: '2026-12-03T00:00:00Z' } : {}),
          },
        ],
        total: 1,
        page: 1,
        size: 25,
      });
    case `POST /api/v1/org/activation-codes/${OPEN_CODE}/resend`:
      return ok(201, {
        activation_code_id: 'new-code',
        activation_code: '다시 받은 코드',
        activation_code_expires_at: '2026-12-10T00:00:00Z',
      });
    case 'DELETE /api/v1/auth/sessions/current':
      return ok(204, undefined);
    default:
      return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
  }
};

beforeEach(() => {
  linked = false;
  registered = false;
  stray = [];
  crowd = 0;
  seen = [];
  fail = {};
  onLoggedOut.mockReset();
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

/** 첫 접속 화면의 대역 — 넘겨받은 확인 코드(주소의 # 조각)를 보인다 */
function Activation() {
  const location = useLocation();
  return <p>첫 접속 화면 {decodeURIComponent(location.hash)}</p>;
}

function renderStep() {
  const Stub = createRoutesStub([
    { path: '/signup', Component: () => <WorkAccountStep me={ME} onLoggedOut={onLoggedOut} /> },
    { path: '/activate', Component: Activation },
    { path: '/', Component: () => <p>첫 화면</p> },
    { path: '/org/users', Component: () => <p>사용자 관리</p> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/signup']} />
    </QueryClientProvider>,
  );
}

function posts(): string[] {
  return seen
    .map((item) => item.call)
    .filter((call) => call.startsWith('POST') || call.startsWith('DELETE'));
}

test('업무 계정이 없으면 두 계정의 상태와 넓이 풀이를 보이고 단추 하나로 발급 · 연결한다', async () => {
  renderStep();

  expect(await screen.findByText('아직 없음')).toBeInTheDocument();
  expect(screen.getByText('하람 조직 · 패스키 등록됨')).toBeInTheDocument();
  expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('5. 내 업무 계정');
  // 따로 켜는 「프로젝트 만들기」가 여는 것을 밝힌다 — 새 프로젝트 만들기만
  expect(
    screen.getByText(/권한을 받지 않은 프로젝트의 설정 · 보관은 하지 못합니다/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '업무 계정 패스키 등록' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '내 업무 계정 만들기' }));

  expect(await screen.findByText('만들어짐 · 패스키 없음')).toBeInTheDocument();
  expect(screen.getByText('업무 계정을 만들었습니다 — 패스키를 등록해 주세요')).toBeInTheDocument();
  expect(posts()).toEqual(['POST /api/v1/org/accounts', `POST /api/v1/org/accounts/${WORK}/link`]);
  // 사용자 발급과 같은 연산 — 조직 구성원 역할과, 따로 켜는 프로젝트 만들기(조직 전체)
  const issue = seen.find((item) => item.call === 'POST /api/v1/org/accounts');
  expect(issue?.body).toEqual({
    role_grants: [{ role_id: BASE_ROLE, scope_kind: '조직' }],
    action_grants: [{ action_id: 'P-PROJECT-CREATE', scope_kind: '조직' }],
  });
  const link = seen.find((item) => item.call.endsWith('/link'));
  expect(link?.body).toEqual({ member_id: ME.mem_id });
  expect(screen.queryByRole('button', { name: '내 업무 계정 만들기' })).toBeNull();
});

test('발급은 됐고 연결이 실패하면 연결 안 됨으로 남고 같은 단추가 다시 연결이 된다', async () => {
  fail[`POST /api/v1/org/accounts/${WORK}/link`] = 500;
  renderStep();
  fireEvent.click(await screen.findByRole('button', { name: '내 업무 계정 만들기' }));

  expect(await screen.findByText('만들어짐 · 연결 안 됨')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('내 구성원에 연결하지 못했습니다');

  fail = {};
  fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));

  expect(await screen.findByText('만들어짐 · 패스키 없음')).toBeInTheDocument();
  // 계정을 다시 만들지 않는다 — 발급 한 번, 연결 두 번
  expect(posts()).toEqual([
    'POST /api/v1/org/accounts',
    `POST /api/v1/org/accounts/${WORK}/link`,
    `POST /api/v1/org/accounts/${WORK}/link`,
  ]);
});

test('패스키 등록은 소유자 계정에서 로그아웃하고 확인 코드를 넘겨 첫 접속 화면으로 간다', async () => {
  renderStep();
  fireEvent.click(await screen.findByRole('button', { name: '내 업무 계정 만들기' }));
  fireEvent.click(await screen.findByRole('button', { name: '업무 계정 패스키 등록' }));

  expect(await screen.findByText('첫 접속 화면 #방금 받은 코드')).toBeInTheDocument();
  expect(posts().slice(-1)).toEqual(['DELETE /api/v1/auth/sessions/current']);
  await waitFor(() => expect(onLoggedOut).toHaveBeenCalledTimes(1));
});

test('확인 코드를 잃었으면 패스키 등록 단추가 새 코드를 받아 넘긴다', async () => {
  linked = true;
  renderStep();

  fireEvent.click(await screen.findByRole('button', { name: '업무 계정 패스키 등록' }));

  expect(await screen.findByText('첫 접속 화면 #다시 받은 코드')).toBeInTheDocument();
  expect(posts()).toEqual([
    `POST /api/v1/org/activation-codes/${OPEN_CODE}/resend`,
    'DELETE /api/v1/auth/sessions/current',
  ]);
});

test('로그아웃하지 못하면 아무 데도 가지 않고 까닭을 보인다', async () => {
  linked = true;
  fail['DELETE /api/v1/auth/sessions/current'] = 500;
  renderStep();

  fireEvent.click(await screen.findByRole('button', { name: '업무 계정 패스키 등록' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '첫 접속 화면으로 넘어가지 못했습니다',
  );
  expect(screen.queryByText(/첫 접속 화면 #/)).toBeNull();
  expect(onLoggedOut).not.toHaveBeenCalled();
});

test('업무 계정의 패스키가 등록돼 있으면 프로젝트 만들기로 가는 단추만 보인다', async () => {
  linked = true;
  registered = true;
  renderStep();

  expect(await screen.findByText('패스키 등록됨', { exact: true })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '업무 계정 패스키 등록' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '프로젝트 만들기' }));

  expect(await screen.findByText('첫 화면')).toBeInTheDocument();
});

test('발급 뒤 연결이 실패하고 화면을 다시 열어도 계정을 새로 만들지 않고 연결을 이어 간다', async () => {
  fail[`POST /api/v1/org/accounts/${WORK}/link`] = 500;
  renderStep();
  fireEvent.click(await screen.findByRole('button', { name: '내 업무 계정 만들기' }));
  expect(await screen.findByText('만들어짐 · 연결 안 됨')).toBeInTheDocument();

  // 새로 고침 — 화면이 기억하던 것이 모두 사라진다
  cleanup();
  fail = {};
  seen = [];
  renderStep();

  expect(await screen.findByText('만들어짐 · 연결 안 됨')).toBeInTheDocument();
  // 후보가 하나여도 저절로 잇지 않는다 — 이름과 발급한 때를 보이고 고르게 한다
  const mine = screen.getByRole('radio', { name: /연결 없음 · 작업 · c1 · .+ 발급/ });
  expect(mine).not.toBeChecked();
  expect(screen.getByRole('radio', { name: '새 업무 계정 만들기' })).not.toBeChecked();
  expect(screen.queryByRole('button', { name: '내 업무 계정 만들기' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '고른 계정 연결' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '이어 갈 계정을 고르거나 새로 만들기를 골라 주세요',
  );
  expect(posts()).toEqual([]);
  fireEvent.click(mine);
  fireEvent.click(screen.getByRole('button', { name: '고른 계정 연결' }));

  expect(await screen.findByText('만들어짐 · 패스키 없음')).toBeInTheDocument();
  // 발급은 다시 보내지 않는다 — 연결만
  expect(posts()).toEqual([`POST /api/v1/org/accounts/${WORK}/link`]);
  expect(stray).toEqual([]);
});

test('남이 발급해 둔 연결 안 된 계정은 잇지 않고 사용자 관리로 안내한다', async () => {
  stray = [{ id: OTHERS, issuer: ADMIN }];
  renderStep();

  expect(await screen.findByText('아직 없음')).toBeInTheDocument();
  expect(screen.getByText(/연결하지 않은 업무 계정이 1개 더 있습니다/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '사용자 관리에서 보기' })).toHaveAttribute(
    'href',
    '/org/users',
  );
  fireEvent.click(screen.getByRole('button', { name: '내 업무 계정 만들기' }));

  expect(await screen.findByText('만들어짐 · 패스키 없음')).toBeInTheDocument();
  // 내 계정을 새로 발급해 잇는다 — 남의 계정에는 아무 요청도 보내지 않는다
  expect(posts()).toEqual(['POST /api/v1/org/accounts', `POST /api/v1/org/accounts/${WORK}/link`]);
  expect(stray).toEqual([{ id: OTHERS, issuer: ADMIN }]);
});

test('이어 갈 후보가 둘이면 발급한 때와 함께 둘 다 보이고 고른 계정만 잇는다', async () => {
  stray = [
    { id: WORK, issuer: ME.id!, issuedAt: '2026-12-01T01:00:00Z' },
    { id: WORK_LATER, issuer: ME.id!, issuedAt: '2026-12-02T02:30:00Z' },
  ];
  renderStep();

  const options = await screen.findAllByRole('radio');
  // 가장 최근에 발급한 것부터, 끝에 새로 만들기 — 어느 것도 미리 골라 두지 않는다
  expect(options.map((option) => option.closest('label')?.textContent)).toEqual([
    expect.stringMatching(/^연결 없음 · 작업 · c5 · 26\. 12\. 2\. .+ 발급$/),
    expect.stringMatching(/^연결 없음 · 작업 · c1 · 26\. 12\. 1\. .+ 발급$/),
    '새 업무 계정 만들기',
  ]);
  options.forEach((option) => expect(option).not.toBeChecked());
  expect(screen.queryByText(/개 더 있습니다/)).toBeNull();

  fireEvent.click(options[1]!);
  fireEvent.click(screen.getByRole('button', { name: '고른 계정 연결' }));

  expect(await screen.findByText('만들어짐 · 패스키 없음')).toBeInTheDocument();
  expect(posts()).toEqual([`POST /api/v1/org/accounts/${WORK}/link`]);
  expect(stray.map((account) => account.id)).toEqual([WORK_LATER]);
});

test('후보가 있어도 새로 만들기를 고르면 새 계정을 발급해 잇는다', async () => {
  stray = [{ id: WORK_LATER, issuer: ME.id! }];
  renderStep();

  fireEvent.click(await screen.findByRole('radio', { name: '새 업무 계정 만들기' }));
  fireEvent.click(screen.getByRole('button', { name: '내 업무 계정 만들기' }));

  expect(await screen.findByText('만들어짐 · 패스키 없음')).toBeInTheDocument();
  expect(posts()).toEqual(['POST /api/v1/org/accounts', `POST /api/v1/org/accounts/${WORK}/link`]);
});

test('남이 발급한 계정이 더 최근이어도 내가 발급한 계정을 후보로 찾는다', async () => {
  stray = [
    { id: WORK, issuer: ME.id! },
    { id: OTHERS, issuer: ADMIN },
  ];
  renderStep();

  const mine = await screen.findByRole('radio', { name: /연결 없음 · 작업 · c1 · .+ 발급/ });
  // 남의 계정은 후보에 없고 사용자 관리 안내에만 센다
  expect(screen.getAllByRole('radio')).toHaveLength(2);
  expect(screen.getByText(/연결하지 않은 업무 계정이 1개 더 있습니다/)).toBeInTheDocument();
  fireEvent.click(mine);
  fireEvent.click(screen.getByRole('button', { name: '고른 계정 연결' }));

  expect(await screen.findByText('만들어짐 · 패스키 없음')).toBeInTheDocument();
  expect(posts()).toEqual([`POST /api/v1/org/accounts/${WORK}/link`]);
  expect(stray).toEqual([{ id: OTHERS, issuer: ADMIN }]);
});

test('계정이 한 쪽을 넘어도 뒤쪽에 있는 내 계정을 후보로 찾는다', async () => {
  crowd = 120;
  stray = [{ id: WORK, issuer: ME.id! }];
  renderStep();

  expect(
    await screen.findByRole('radio', { name: /연결 없음 · 작업 · c1 · .+ 발급/ }),
  ).toBeInTheDocument();
  const pages = seen
    .filter((item) => item.call === 'GET /api/v1/org/accounts')
    .map((item) => item.page);
  expect(pages).toEqual([1, 2]);
});

test('나중에 하기를 누르면 아무것도 만들지 않고 첫 화면으로 간다', async () => {
  renderStep();
  fireEvent.click(await screen.findByRole('button', { name: '나중에 하기' }));

  expect(await screen.findByText('첫 화면')).toBeInTheDocument();
  expect(posts()).toEqual([]);
});
