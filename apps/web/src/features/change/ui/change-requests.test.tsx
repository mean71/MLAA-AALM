import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import type {
  GetProjectsProjectIdChangeRequestsResponse,
  GetChangeRequestsChangeRequestIdResponse,
} from '../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../shared/api/query-client';
import { diffFields } from '../model/change-requests';
import { proposeChange } from '../api/change-requests';
import { ChangeRequestDetailPage } from './change-request-detail-page';
import { ChangeRequestsPage } from './change-requests-page';

const originalAdapter = client.defaults.adapter;
let seen: Array<{ call: string; body: Record<string, unknown> }> = [];
let status = '열림';
let failure: { call: string; status: number; code: string } | null = null;
const originalCredentials = navigator.credentials;

const REQUEST = () => ({
  id: 'cr-1',
  status,
  acc_id: 'a1',
  reason: '측정 단위를 분명히',
  change_request_at: '2026-11-27T05:00:00Z',
  targets: [
    {
      target_id: 'r1',
      seen_ver: 3,
      changes: [
        {
          path: { field: 'title' },
          old: '초대로만 가입한다',
          new_value: '초대받은 사람만 가입한다',
        },
        { path: { field: 'req.memo' }, old: null, new_value: '검토 반영' },
      ],
    },
  ],
});

const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
    body: typeof config.data === 'string' && config.data ? JSON.parse(config.data) : {},
  });
  if (failure?.call === call) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        config,
        status: failure.status,
        statusText: '',
        headers: new AxiosHeaders(),
        data: { code: failure.code },
      }),
    );
  }
  const ok = (code: number, data: unknown) =>
    Promise.resolve({ status: code, statusText: '', data, headers: {}, config });
  switch (call) {
    case 'GET /api/v1/projects/p1/change-requests': {
      const items = [
        REQUEST(),
        { ...REQUEST(), id: 'cr-0', status: '반려', reason: '옛 요청' },
      ].map(({ change_request_at, ...row }) => ({ ...row, at: change_request_at }));
      const filtered =
        query.get('status') === '열림' ? items.filter((row) => row.status === '열림') : items;
      return ok(200, {
        items: filtered,
        total: filtered.length,
        page: 1,
        size: 50,
      } satisfies GetProjectsProjectIdChangeRequestsResponse);
    }
    case 'GET /api/v1/change-requests/cr-1':
      return ok(200, {
        status,
        acc_id: 'a1',
        reason: REQUEST().reason,
        change_request_at: REQUEST().change_request_at,
        targets: REQUEST().targets,
      } satisfies GetChangeRequestsChangeRequestIdResponse);
    case 'GET /api/v1/records/r1':
      return ok(200, {
        id: 'r1',
        kind: '요구',
        no: 'REQ-0001',
        title: '초대로만 가입한다',
        version: 3,
        state: '승인',
      });
    case 'POST /api/v1/projects/p1/change-requests':
      return ok(201, { id: 'cr-new', version: 1 });
    case 'POST /api/v1/approval-challenges':
      return ok(201, {
        id: 'ch-1',
        expires_at: '2026-11-27T05:05:00Z',
        public_key: { challenge: 'AQID', rpId: 'localhost', userVerification: 'required' },
      });
    case 'POST /api/v1/approvals':
      return ok(201, { id: 'ap-1', approved_at: '2026-11-27T05:01:00Z' });
    case 'POST /api/v1/change-requests/cr-1/apply':
      status = '승인';
      return ok(200, { id: 'r1', version: 4 });
    case 'POST /api/v1/change-requests/cr-1/reject':
      status = '반려';
      return ok(200, { id: 'cr-1', version: 1 });
    default:
      return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
  }
};

beforeEach(() => {
  seen = [];
  status = '열림';
  failure = null;
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: originalCredentials,
  });
});

function renderAt(entry: string) {
  const Stub = createRoutesStub([
    { path: '/projects/p1/changes', Component: () => <ChangeRequestsPage projectId="p1" /> },
    {
      path: '/projects/p1/changes/cr-1',
      Component: () => <ChangeRequestDetailPage projectId="p1" changeRequestId="cr-1" />,
    },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
}

test('바뀐 칸만 남긴다 — 딸린 줄(배열)은 견주지 않는다', () => {
  expect(
    diffFields(
      { title: '가', 'req.class': '기능', 'req.memo': undefined, aci_lines: [{ line_id: 1 }] },
      { title: '나', 'req.class': '기능', 'req.memo': '메모', aci_lines: [] },
    ),
  ).toEqual([
    { path: { field: 'title' }, old: '가', new_value: '나' },
    { path: { field: 'req.memo' }, old: null, new_value: '메모' },
  ]);
});

test('목록은 열린 요청만 보이고, 체크하면 닫힌 요청도 보인다', async () => {
  renderAt('/projects/p1/changes');
  expect(await screen.findByRole('heading', { name: '변경 요청 1 / 2' })).toBeInTheDocument();
  const table = screen.getByRole('table', { name: '변경 요청 표' });
  expect(within(table).getByText('측정 단위를 분명히')).toBeInTheDocument();
  expect(within(table).queryByText('옛 요청')).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('닫힌 요청도 보기'));
  expect(within(table).getByText('옛 요청')).toBeInTheDocument();
});

test('상세는 칸마다 이전 값과 새 값을 보이고, 반려는 사유가 있어야 한다', async () => {
  renderAt('/projects/p1/changes/cr-1');
  const table = await screen.findByRole('table', { name: '바뀌는 것 비교' });
  const row = within(table).getByRole('row', { name: /이름/ });
  expect(within(row).getByText('초대로만 가입한다')).toBeInTheDocument();
  expect(within(row).getByText('초대받은 사람만 가입한다')).toBeInTheDocument();
  expect(
    await screen.findByRole('link', { name: 'REQ-0001 초대로만 가입한다' }),
  ).toBeInTheDocument();
  expect(screen.getByText('요청이 본 버전 3 · 지금 버전 3')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '반려' }));
  expect(await screen.findByText('반려 사유를 적어 주세요')).toBeInTheDocument();
  expect(seen.some((item) => item.call.endsWith('/reject'))).toBe(false);

  fireEvent.change(screen.getByLabelText(/반려 사유/), { target: { value: '근거 부족' } });
  fireEvent.click(screen.getByRole('button', { name: '반려' }));
  expect(await screen.findByText('반려했습니다')).toBeInTheDocument();
  expect(seen.find((item) => item.call.endsWith('/reject'))?.body).toEqual({
    reject_reason: '근거 부족',
  });
  // 닫힌 요청에는 승인 · 반려 단추가 없다
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument(),
  );
});

const assertion = {
  id: 'cred',
  rawId: new Uint8Array([1]).buffer,
  getClientExtensionResults: () => ({}),
  response: {
    clientDataJSON: new Uint8Array([2]).buffer,
    authenticatorData: new Uint8Array([3]).buffer,
    signature: new Uint8Array([4]).buffer,
  },
};
function stubPasskey(get: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get } });
}
function bodyOf(call: string) {
  return seen.find((item) => item.call === call)?.body;
}

test('제안에는 경로와 새 값만 보내며 대상 기록을 직접 고치지 않는다', async () => {
  const changes = diffFields({ title: '옛 제목' }, { title: '새 제목' });
  expect(
    await proposeChange(
      'p1',
      { target_id: 'r1', seen_ver: 3, changes },
      ' 검토 반영 ',
      'request-1',
    ),
  ).toBe('cr-new');
  expect(bodyOf('POST /api/v1/projects/p1/change-requests')).toEqual({
    targets: [
      {
        target_id: 'r1',
        seen_ver: 3,
        changes: [{ path: { field: 'title' }, new_value: '새 제목' }],
      },
    ],
    reason: '검토 반영',
  });
  expect(seen.some((item) => item.call.startsWith('PUT '))).toBe(false);
});

test('비교를 본 뒤 패스키로 승인한 ID만 반영 요청에 보내고 처리된 상세를 다시 읽는다', async () => {
  stubPasskey(() => Promise.resolve(assertion));
  renderAt('/projects/p1/changes/cr-1');
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  await waitFor(() => expect(screen.getByText('상태 승인')).toBeInTheDocument());
  expect(bodyOf('POST /api/v1/approval-challenges')).toEqual({
    target_kind: '변경 요청',
    target_id: 'cr-1',
    target_version: 1,
    project_id: 'p1',
  });
  expect(bodyOf('POST /api/v1/change-requests/cr-1/apply')).toEqual({ approval_id: 'ap-1' });
  expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
});

test('패스키 확인을 취소하면 승인과 반영을 보내지 않는다', async () => {
  stubPasskey(() => Promise.reject(new DOMException('취소', 'NotAllowedError')));
  renderAt('/projects/p1/changes/cr-1');
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('승인하지 못했습니다');
  expect(bodyOf('POST /api/v1/approvals')).toBeUndefined();
  expect(bodyOf('POST /api/v1/change-requests/cr-1/apply')).toBeUndefined();
});

test.each([
  [403, 'action_not_permitted', '처리할 권한이 없습니다'],
  [409, 'version_conflict', '그 사이 요청이나 대상 기록이 바뀌었습니다'],
])('반영이 %i이면 성공으로 보이지 않고 비교와 이유를 남긴다', async (code, problem, message) => {
  failure = { call: 'POST /api/v1/change-requests/cr-1/apply', status: code, code: problem };
  stubPasskey(() => Promise.resolve(assertion));
  renderAt('/projects/p1/changes/cr-1');
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByText('상태 열림')).toBeInTheDocument();
  expect(screen.getByRole('table', { name: '바뀌는 것 비교' })).toBeInTheDocument();
});
