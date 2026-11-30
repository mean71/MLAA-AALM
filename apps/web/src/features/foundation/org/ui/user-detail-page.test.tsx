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
const PROJECT = '019ac0de-0000-7000-8000-0000000000f1';
const ISSUER = '019ac0de-0000-7000-8000-000000000009';

let seen: Array<{ call: string; body: Record<string, unknown>; key: unknown }> = [];
let fail: Record<string, number> = {};
let detail: Record<string, unknown> = {};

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
        data: {},
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  switch (call) {
    case 'GET /api/v1/me':
      return ok(200, { id: ME, kind: '소유자', member_name: '정하람' });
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
            actions: [],
            grantable: true,
          },
          {
            id: ROLE_ORG,
            name: '조직 관리자',
            version: 1,
            scope: '조직',
            role_class: '일반',
            product_role: true,
            actions: [],
            grantable: true,
          },
          {
            id: 'r1',
            name: '구성원',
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
    member_name: '기획 A',
    email_state: '인증됨',
    email_verified_at: '2026-11-18T03:00:00Z',
    email: 'plan-a@example.com',
    phone: '01012345678',
    issuer_id: ISSUER,
    team_memberships: [],
    role_grants: [
      { id: 'grant-1', role_id: 'r1', role_name: '구성원', scope_kind: '조직', state: '유효' },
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
  expect(screen.getByRole('status')).toHaveTextContent('계정을 발급했습니다');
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
  expect(within(table).getByText('구성원')).toBeInTheDocument();
  expect(within(table).getByText('조직 전체')).toBeInTheDocument();
  expect(within(table).queryByText('프로젝트 관리자')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '' } });
  expect(within(table).getByText('프로젝트 관리자')).toBeInTheDocument();
  expect(within(table).getByText('MLAA')).toBeInTheDocument();
  expect(within(table).getByText('회수됨')).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('범위 종류'), { target: { value: '프로젝트' } });
  expect(within(table).queryByText('구성원')).not.toBeInTheDocument();
  expect(within(table).getByText('프로젝트 관리자')).toBeInTheDocument();
});

test('유효 권한은 유효한 할당의 역할에서 센다', async () => {
  renderDetail();
  const eff = await screen.findByRole('region', { name: '유효 권한' });
  expect(
    await within(eff).findByText('할 수 있는 행위 2 · 남에게 줄 수 있는 행위 1'),
  ).toBeInTheDocument();
});

test('적은 값이 있을 때 취소하면 한 번 묻는다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  await within(card).findByRole('option', { name: '조직 관리자' });
  fireEvent.change(within(card).getByLabelText('권한 역할'), { target: { value: ROLE_ORG } });
  fireEvent.click(within(card).getByRole('button', { name: '취소' }));
  expect(within(card).getByText('적은 것을 버릴까요?')).toBeInTheDocument();
  fireEvent.click(within(card).getByRole('button', { name: '계속 적기' }));
  expect(within(card).getByLabelText('권한 역할')).toHaveValue(ROLE_ORG);
  fireEvent.click(within(card).getByRole('button', { name: '취소' }));
  fireEvent.click(within(card).getByRole('button', { name: '버리기' }));
  expect(screen.queryByRole('region', { name: '역할 주기' })).toBeNull();
});

test('사용자 관리의 줄 동작으로 오면 역할 주기 카드가 펼쳐져 있다', async () => {
  renderDetail(TARGET, '?tab=roles&give=1');
  expect(await screen.findByRole('region', { name: '역할 주기' })).toBeInTheDocument();
});

test('프로젝트 범위의 역할은 프로젝트를 골라야 저장된다 — 화면이 본 역할 버전이 함께 간다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  const role = within(card).getByLabelText('권한 역할');
  await within(role).findByRole('option', { name: '프로젝트 관리자' });
  // 주인 역할은 선택지에 없다
  expect(within(role).queryByRole('option', { name: '소유자' })).not.toBeInTheDocument();

  fireEvent.change(role, { target: { value: ROLE_PM } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(await within(card).findByText('프로젝트를 골라 주세요')).toBeInTheDocument();
  expect(post('/api/v1/org/role-grants')).toHaveLength(0);

  fireEvent.change(within(card).getByLabelText('범위'), { target: { value: PROJECT } });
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

test('조직 범위의 역할은 프로젝트를 고르지 않는다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  const role = within(card).getByLabelText('권한 역할');
  await within(role).findByRole('option', { name: '조직 관리자' });
  fireEvent.change(role, { target: { value: ROLE_ORG } });
  expect(within(card).queryByLabelText('범위')).not.toBeInTheDocument();
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await waitFor(() => expect(post('/api/v1/org/role-grants')).toHaveLength(1));
  expect(post('/api/v1/org/role-grants')[0]?.body).toEqual({
    approval_id: 'approval-1',
    subject_id: TARGET,
    role_id: ROLE_ORG,
    role_ver: 1,
    scope_kind: '조직',
  });
});

test('줄 수 없는 범위면 까닭을 보이고 고른 값은 그대로 둔다', async () => {
  fail['POST /api/v1/org/role-grants'] = 403;
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  const role = within(card).getByLabelText('권한 역할');
  await within(role).findByRole('option', { name: '조직 관리자' });
  fireEvent.change(role, { target: { value: ROLE_ORG } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  expect(
    await within(card).findByText('내가 줄 수 있는 범위 밖의 역할이라 주지 못했습니다'),
  ).toBeInTheDocument();
  expect(role).toHaveValue(ROLE_ORG);
});

test('회수는 한 번 확인을 거친다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '구성원 회수' }));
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

test('역할 주기는 같은 중요 입력 지문을 승인하고 그 승인만 전달한다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  await within(card).findByRole('option', { name: '조직 관리자' });
  fireEvent.change(within(card).getByLabelText('권한 역할'), { target: { value: ROLE_ORG } });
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

test('패스키를 취소하면 역할을 저장하지 않고 고른 값을 남긴다', async () => {
  vi.mocked(navigator.credentials.get).mockRejectedValueOnce(
    new DOMException('취소', 'NotAllowedError'),
  );
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  await within(card).findByRole('option', { name: '조직 관리자' });
  fireEvent.change(within(card).getByLabelText('권한 역할'), { target: { value: ROLE_ORG } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await within(card).findByRole('alert');
  expect(post('/api/v1/org/role-grants')).toHaveLength(0);
  expect(within(card).getByLabelText('권한 역할')).toHaveValue(ROLE_ORG);
});

test('저장 거부 뒤 입력을 바꾸면 새 지문과 새 승인을 받는다', async () => {
  fail['POST /api/v1/org/role-grants'] = 403;
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  await within(card).findByRole('option', { name: '조직 관리자' });
  fireEvent.change(within(card).getByLabelText('권한 역할'), { target: { value: ROLE_ORG } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await within(card).findByRole('alert');
  fail = {};
  fireEvent.change(within(card).getByLabelText('권한 역할'), { target: { value: ROLE_PM } });
  fireEvent.change(within(card).getByLabelText('범위'), { target: { value: PROJECT } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await screen.findByText('역할을 주었습니다');
  const challenges = post('/api/v1/approval-challenges');
  expect(challenges).toHaveLength(2);
  expect(challenges[1].body.request_digest).not.toBe(challenges[0].body.request_digest);
  expect(challenges[1].body.project_id).toBe(PROJECT);
  expect(post('/api/v1/org/role-grants')[1].body.approval_id).toBe('approval-2');
});

test('역할 편집은 옛 할당을 대상으로 승인하고 원자 바꾸기 연산을 쓴다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '구성원 편집' }));
  const card = screen.getByRole('region', { name: '역할 편집' });
  await within(card).findByRole('option', { name: '조직 관리자' });
  fireEvent.change(within(card).getByLabelText('권한 역할'), { target: { value: ROLE_ORG } });
  fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  await screen.findByText('역할을 주었습니다');
  expect(post('/api/v1/approval-challenges')[0].body).toMatchObject({
    target_kind: '역할 할당',
    target_id: 'grant-1',
    target_version: 1,
  });
  expect(post('/api/v1/org/role-grants/grant-1/replace')[0].body).toMatchObject({
    role_id: ROLE_ORG,
    approval_id: 'approval-1',
  });
  expect(post('/api/v1/org/role-grants')).toHaveLength(0);
  expect(post('/api/v1/org/role-grants/grant-1/revoke')).toHaveLength(0);
});

test('승인 전용 역할은 선택해도 저장을 막고 계약 공백의 까닭을 보인다', async () => {
  renderDetail();
  fireEvent.click(await screen.findByRole('button', { name: '역할 주기' }));
  const card = screen.getByRole('region', { name: '역할 주기' });
  await within(card).findByRole('option', { name: '승인 담당' });
  fireEvent.change(within(card).getByLabelText('권한 역할'), {
    target: { value: 'approval-role' },
  });
  expect(within(card).getByRole('button', { name: '저장' })).toBeDisabled();
  expect(within(card).getByText(/승인 행위를 선택하는 기능이 준비되지 않았습니다/)).toBeVisible();
  expect(post('/api/v1/approval-challenges')).toHaveLength(0);
});
