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
const ALL_ACTIONS = [
  'P-VIEW-CONTENT',
  'P-BASELINE-CHANGE',
  'P-BASELINE-REJECT',
  'P-CHANGE-PROPOSE',
];
let seen: Array<{ call: string; body: Record<string, unknown> }> = [];
let status = '열림';
let actions = ALL_ACTIONS;
let twoTargets = false;
let failure: { call: string; status: number; code: string } | null = null;
let listQueries: URLSearchParams[] = [];
/** 영향 미리보기 — 부르는 차례마다 하나씩 꺼내 준다(마지막 것은 계속). null이면 끝나지 않는 읽기 */
let previews: Array<Record<string, unknown> | null> = [];
let previewCalls = 0;
let impactConflict = false;
/** 낡은 요청 하나를 목록에 더한다 — 대상 기록 ID */
let staleTarget: string | null = null;

const PREVIEW = (over: Record<string, unknown> = {}) => ({
  fingerprint: 'f'.repeat(64),
  computed_at: '2026-11-27T05:00:00Z',
  effect: '재확인 생김',
  targets: [
    {
      record_id: 'r1',
      kind: '요구',
      no: 'REQ-0001',
      seen_version: 3,
      version: 3,
      new_version: 4,
    },
  ],
  first: { rows: 1, records: 1, already_open: 0, same_request: 0 },
  later: { records: 0, by_depth: [], max_depth: 5, cut_off: false },
  items: [
    {
      cause_id: 'r1',
      cause_version: 4,
      record_id: 'r2',
      kind: '요구',
      no: 'REQ-0002',
      title: '가',
      version: 1,
      via_kind: '근거',
      via_version: 3,
      state: '생김',
    },
  ],
  total: 1,
  page: 1,
  size: 50,
  ...over,
});

/** 재확인 대상 — r1의 버전 4(요청 반영으로 생긴 버전)가 낳은 둘(하나는 닫힘), 버전 2가 낳은 하나 */
const RECHECKS = [
  {
    kind: '요구',
    cause_rec_id: 'r1',
    cause_ver: 4,
    target_id: 'r2',
    target_ver: 1,
    via_kind: '근거',
  },
  {
    kind: '요구',
    cause_rec_id: 'r1',
    cause_ver: 4,
    target_id: 'r3',
    target_ver: 2,
    via_kind: '관련',
    close: '영향 없음',
    reason: '표현만 바뀜',
    by_id: 'a1',
  },
  {
    kind: '요구',
    cause_rec_id: 'r1',
    cause_ver: 2,
    target_id: 'r3',
    target_ver: 1,
    via_kind: '관련',
  },
];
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
    ...(twoTargets
      ? [
          {
            target_id: 'r2',
            seen_ver: 1,
            changes: [{ path: { field: 'title' }, old: '가', new_value: '나' }],
          },
        ]
      : []),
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
  if (call === 'POST /api/v1/approval-challenges' && impactConflict) {
    impactConflict = false;
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        config,
        status: 409,
        statusText: '',
        headers: new AxiosHeaders(),
        data: {
          type: 'https://mlaa.dev/problems/version_conflict',
          errors: [{ field: '/impact_fingerprint', code: 'version_conflict' }],
        },
      }),
    );
  }
  if (call === 'GET /api/v1/change-requests/cr-1/impact-preview') {
    const next = previews[Math.min(previewCalls, previews.length - 1)];
    previewCalls += 1;
    return next === null
      ? new Promise(() => {})
      : Promise.resolve({ status: 200, statusText: '', data: next, headers: {}, config });
  }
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
    case 'GET /api/v1/me':
      return ok(200, { id: 'a2', kind: '작업', member_name: '승인하는 사람' });
    case 'GET /api/v1/me/permissions':
      return ok(200, { scope_kind: '프로젝트', authz_version: 1, actions });
    case 'GET /api/v1/projects/p1/members':
      return ok(200, {
        items: [{ id: 'a1', kind: '작업', member_name: '올린 사람', role_id: 'role-1' }],
        total: 1,
        page: 1,
        size: 1,
      });
    case 'GET /api/v1/projects/p1/change-requests': {
      // 서버가 상태 · 글자 찾기 · 쪽 조건을 처리한다
      listQueries.push(query);
      const page = Number(query.get('page') ?? 1);
      const size = Number(query.get('size') ?? 50);
      const all = [
        REQUEST(),
        { ...REQUEST(), id: 'cr-2', status: '반영됨', reason: '반영한 요청' },
        { ...REQUEST(), id: 'cr-0', status: '반려됨', reason: '옛 요청' },
        ...(staleTarget
          ? [
              {
                ...REQUEST(),
                id: 'cr-s',
                status: '낡음',
                reason: '낡은 요청',
                targets: [
                  {
                    target_id: staleTarget,
                    seen_ver: 1,
                    changes: [{ path: { field: 'title' }, old: '가', new_value: '나' }],
                  },
                ],
              },
            ]
          : []),
      ]
        .filter((row) => !query.get('status') || row.status === query.get('status'))
        .filter((row) => !query.get('q') || row.reason.includes(query.get('q')!))
        .map(({ change_request_at, ...row }) => ({ ...row, at: change_request_at }));
      const items = all.slice((page - 1) * size, page * size);
      return ok(200, {
        items,
        total: all.length,
        page,
        size,
      } satisfies GetProjectsProjectIdChangeRequestsResponse);
    }
    case 'GET /api/v1/projects/p1/recheck-targets': {
      // 해결 유형을 고르지 않으면 열린 것만
      const items = RECHECKS.filter(
        (row) =>
          (!query.get('cause_rec_id') || row.cause_rec_id === query.get('cause_rec_id')) &&
          (!query.get('target_id') || row.target_id === query.get('target_id')) &&
          (query.get('close') ? row.close === query.get('close') : !row.close),
      );
      return ok(200, { items, total: items.length, page: 1, size: 100 });
    }
    case 'GET /api/v1/records/a1':
      return ok(200, {
        id: 'a1',
        kind: '요구사항 문서',
        no: 'RQA-0001',
        title: '가입',
        version: 2,
      });
    case 'GET /api/v1/records/t1':
      return ok(200, { id: 't1', kind: '테이블', no: 'TBL-0001', title: '주문', version: 2 });
    case 'GET /api/v1/records/r3':
      return ok(200, { id: 'r3', kind: '요구', no: 'REQ-0003', title: '다', version: 2 });
    case 'GET /api/v1/change-requests/cr-1':
      return ok(200, {
        id: 'cr-1',
        at: REQUEST().change_request_at,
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
        approved_version: 3,
        state: '승인',
      });
    case 'GET /api/v1/records/r2':
      return ok(200, {
        id: 'r2',
        kind: '요구',
        no: 'REQ-0002',
        title: '가',
        version: 1,
        state: '초안',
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
      status = '반영됨';
      return ok(200, { id: 'r1', version: 4 });
    case 'POST /api/v1/change-requests/cr-1/reject':
      status = '반려됨';
      return ok(200, { id: 'cr-1', version: 1 });
    default:
      return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
  }
};

beforeEach(() => {
  seen = [];
  status = '열림';
  actions = ALL_ACTIONS;
  twoTargets = false;
  failure = null;
  listQueries = [];
  previews = [PREVIEW()];
  previewCalls = 0;
  impactConflict = false;
  staleTarget = null;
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

test('목록은 상태 = 열림이 기본이고, 상태를 「모두」로 바꾸면 닫힌 요청도 보인다 — 조건은 서버로 보낸다', async () => {
  renderAt('/projects/p1/changes');
  // 머리의 수는 서버가 센 열림 수 / 전체 수
  expect(
    await screen.findByRole('heading', { name: '변경 요청 — 열림 1 · 전체 3' }),
  ).toBeInTheDocument();
  const table = screen.getByRole('table', { name: '변경 요청 표' });
  expect(within(table).getByText('측정 단위를 분명히')).toBeInTheDocument();
  expect(await within(table).findByRole('cell', { name: '올린 사람' })).toBeInTheDocument();
  expect(within(table).queryByText('옛 요청')).not.toBeInTheDocument();
  expect(listQueries.some((q) => q.get('status') === '열림' && q.get('size') === '50')).toBe(true);

  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '모두' } });
  expect(await within(table).findByText('옛 요청')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('대상 기록 종류'), { target: { value: '요구' } });
  await waitFor(() => expect(listQueries.at(-1)?.get('kind')).toBe('요구'));
  // 거르기 풀기는 기본 조건(상태 = 열림 · 모든 종류)으로 돌린다
  fireEvent.click(screen.getByRole('button', { name: '거르기 풀기' }));
  expect(screen.getByLabelText('상태')).toHaveValue('열림');
  expect(screen.getByLabelText('대상 기록 종류')).toHaveValue('');
  // 묶기는 묶을 열을 앞에 둔 정렬로 보내고 묶음 머리를 보인다 — group 파라미터는 보내지 않는다
  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '모두' } });
  fireEvent.change(screen.getByLabelText('묶기'), { target: { value: 'status' } });
  await waitFor(() => expect(listQueries.at(-1)?.get('sort')).toBe('status,-at'));
  expect(await within(table).findByRole('button', { name: /반영됨 · / })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('반영 종류'), { target: { value: '승인본 변경' } });
  await waitFor(() => expect(listQueries.at(-1)?.get('filter')).toBe('apply_kind:eq:승인본 변경'));
  expect(listQueries.every((q) => !q.has('group'))).toBe(true);
});

test('글자 찾기 · 정렬은 서버 조건으로 보내고 1쪽부터 다시 읽는다', async () => {
  renderAt('/projects/p1/changes');
  const table = await screen.findByRole('table', { name: '변경 요청 표' });
  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '모두' } });
  fireEvent.change(screen.getByLabelText('검색어'), { target: { value: '옛' } });
  expect(await within(table).findByText('옛 요청')).toBeInTheDocument();
  await waitFor(() => expect(within(table).queryByText('반영한 요청')).not.toBeInTheDocument());
  expect(listQueries.at(-1)?.get('q')).toBe('옛');
  expect(listQueries.at(-1)?.get('page')).toBe('1');

  fireEvent.change(screen.getByLabelText('정렬'), { target: { value: '-done_at' } });
  await waitFor(() => expect(listQueries.at(-1)?.get('sort')).toBe('-done_at'));
  expect(listQueries.at(-1)?.get('q')).toBe('옛');
});

test('반영된 요청을 펴면 그 반영이 낳은 재확인의 닫힌 수 / 전체를 보인다', async () => {
  renderAt('/projects/p1/changes');
  const table = await screen.findByRole('table', { name: '변경 요청 표' });
  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '반영됨' } });
  const row = await within(table).findByRole('row', { name: /반영한 요청/ });
  fireEvent.click(within(row).getByRole('button', { name: '요약 펴기' }));
  // r1 버전 4(본 버전 3 + 1)가 낳은 둘 — 버전 2가 낳은 것은 세지 않는다
  expect(await within(table).findByText('닫힘 1 / 전체 2')).toBeInTheDocument();
});

test('줄을 누르면 그 줄 아래에 요약을 펴고 비교 · 승인으로 가는 길을 둔다', async () => {
  renderAt('/projects/p1/changes');
  const table = await screen.findByRole('table', { name: '변경 요청 표' });
  fireEvent.click(await within(table).findByRole('button', { name: '요약 펴기' }));
  expect(within(table).getByRole('list', { name: '요청 요약' })).toHaveTextContent('이름 · 비고');
  expect(within(table).getByRole('link', { name: '비교 · 승인으로' })).toHaveAttribute(
    'href',
    '/projects/p1/changes/cr-1',
  );
});

test.each([
  // 요구는 요구 상세가 낡은 요청의 값을 채워 연다
  { target: 'r1', again: '/projects/p1/requirements/r1?propose=1&again=cr-s', open: null },
  // 기능 영역은 값을 채워 여는 화면이 없다 — 그 영역을 편집하는 요구사항 목록으로 가는 길만
  { target: 'a1', again: null, open: '/projects/p1/requirements' },
  // 여는 화면이 없는 종류는 길을 두지 않고 안내만
  { target: 't1', again: null, open: null },
])(
  '낡은 요청의 다시 올리기는 대상 종류에 맞는 화면으로만 간다 — $target',
  async ({ target, again, open }) => {
    staleTarget = target;
    renderAt('/projects/p1/changes');
    const table = await screen.findByRole('table', { name: '변경 요청 표' });
    fireEvent.change(screen.getByLabelText('상태'), { target: { value: '낡음' } });
    expect(await within(table).findByText('낡은 요청')).toBeInTheDocument();
    fireEvent.click(await within(table).findByRole('button', { name: '요약 펴기' }));
    if (again) {
      expect(await within(table).findByRole('link', { name: '다시 올리기' })).toHaveAttribute(
        'href',
        again,
      );
      return;
    }
    expect(
      await within(table).findByText(/대상 기록의 화면에서 변경 요청으로 다시 올립니다/),
    ).toBeInTheDocument();
    expect(within(table).queryByRole('link', { name: '다시 올리기' })).not.toBeInTheDocument();
    const link = within(table).queryByRole('link', { name: '대상 기록 열기' });
    if (open) {
      expect(link).toHaveAttribute('href', open);
    } else {
      expect(link).not.toBeInTheDocument();
    }
  },
);

test('상세는 대상 기록 표와 칸마다 이전 값 · 새 값을 보이고, 사유를 비워도 반려된다', async () => {
  renderAt('/projects/p1/changes/cr-1');
  const table = await screen.findByRole('table', { name: '바뀌는 것 비교' });
  const row = within(table).getByRole('row', { name: /이름/ });
  expect(within(row).getByRole('cell', { name: '초대로만 가입한다' })).toBeInTheDocument();
  expect(within(row).getByRole('cell', { name: '초대받은 사람만 가입한다' })).toBeInTheDocument();
  expect(screen.getByText('더함 1 · 뺌 0 · 고침 1')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'REQ-0001' })).toBeInTheDocument();
  expect(await screen.findByText(/^올린 사람 · /)).toBeInTheDocument();
  expect(screen.getByText('반려 사유')).toHaveTextContent('선택');

  fireEvent.click(await screen.findByRole('button', { name: '반려' }));
  expect(await screen.findByText('반려했습니다')).toBeInTheDocument();
  expect(seen.find((item) => item.call.endsWith('/reject'))?.body).toEqual({});
});

test('반영된 요청의 상세는 이 요청이 낳은 재확인 대상을 읽기만으로 보인다', async () => {
  status = '반영됨';
  renderAt('/projects/p1/changes/cr-1');
  const table = await screen.findByRole('table', { name: '이 요청이 낳은 재확인 대상' });
  expect(await within(table).findByRole('link', { name: 'REQ-0002 가' })).toBeInTheDocument();
  expect(await within(table).findByRole('link', { name: 'REQ-0003 다' })).toBeInTheDocument();
  expect(within(table).getByText('영향 없음')).toBeInTheDocument();
  expect(within(table).getByText('열림')).toBeInTheDocument();
  expect(screen.getByText('닫힘 1 / 전체 2')).toBeInTheDocument();
  // 닫기는 서버에 없다 — 단추를 두지 않는다
  expect(screen.queryByRole('button', { name: /닫기/ })).not.toBeInTheDocument();
});

test('승인 · 반려 권한이 없으면 단추를 두지 않지만 영향 범위는 본다', async () => {
  actions = ['P-VIEW-CONTENT'];
  renderAt('/projects/p1/changes/cr-1');
  await screen.findByRole('table', { name: '바뀌는 것 비교' });
  await waitFor(() =>
    expect(seen.some((item) => item.call.endsWith('/me/permissions'))).toBe(true),
  );
  expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '반려' })).not.toBeInTheDocument();
  const table = await screen.findByRole('table', { name: '승인하면 생길 재확인' });
  expect(within(table).getByRole('link', { name: 'REQ-0002' })).toBeInTheDocument();
});

test('영향 범위를 읽기 전에는 승인 단추가 꺼지고 까닭을 보인다', async () => {
  previews = [null];
  renderAt('/projects/p1/changes/cr-1');
  expect(await screen.findByText('영향 범위를 계산하는 중입니다')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '승인' })).toBeDisabled();
});

test('반영할 수 없는 요청이면 효과 글로 승인 단추를 끈다', async () => {
  previews = [PREVIEW({ effect: '반영할 수 없음 — 대상이 그사이 바뀜' })];
  renderAt('/projects/p1/changes/cr-1');
  expect(await screen.findAllByText('반영할 수 없음 — 대상이 그사이 바뀜')).not.toHaveLength(0);
  expect(screen.getByRole('button', { name: '승인' })).toBeDisabled();
});

test('반영된 요청은 영향 범위를 묻지 않는다 — 미리보기는 열린 요청만', async () => {
  status = '반영됨';
  renderAt('/projects/p1/changes/cr-1');
  await screen.findByRole('table', { name: '이 요청이 낳은 재확인 대상' });
  expect(previewCalls).toBe(0);
  expect(screen.queryByRole('region', { name: '영향과 판단' })).not.toBeInTheDocument();
});

test('보지 않은 대상이 있거나 승인본과 초안이 섞이면 승인 단추가 꺼지고 까닭을 보인다', async () => {
  twoTargets = true;
  renderAt('/projects/p1/changes/cr-1');
  expect(await screen.findByText('아직 보지 않은 대상 기록이 1건 있습니다')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '승인' })).toBeDisabled();
  const targets = screen.getByRole('table', { name: '대상 기록' });
  fireEvent.click(within(targets).getAllByRole('button', { name: '이 기록의 비교 보기' })[1]);
  expect(
    await screen.findByText(/초안 기록이 함께 든 요청은 지금 반영할 수 없습니다/),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '승인' })).toBeDisabled();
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

async function openCard() {
  const approve = await screen.findByRole('button', { name: '승인' });
  await waitFor(() => expect(approve).toBeEnabled());
  fireEvent.click(approve);
  const card = screen.getByRole('group', { name: '승인할 것' });
  expect(card).toHaveTextContent('버전 3에서 새 버전 4로');
  expect(card).toHaveTextContent(/재확인 1건 · 그 뒤 후보 0건 · 오[전후] \d{1,2}:\d\d 계산/);
  fireEvent.click(within(card).getByRole('button', { name: '패스키로 승인' }));
  return card;
}

test('승인 카드에서 본 영향 범위의 지문을 도전값에 싣고, 패스키로 승인한 ID만 반영 요청에 보낸다', async () => {
  stubPasskey(() => Promise.resolve(assertion));
  renderAt('/projects/p1/changes/cr-1');
  await openCard();
  expect(
    await screen.findByText('승인했습니다 — 재확인 대상 1건이 생겼습니다'),
  ).toBeInTheDocument();
  expect(bodyOf('POST /api/v1/approval-challenges')).toEqual({
    target_kind: '변경 요청',
    target_id: 'cr-1',
    target_version: 1,
    project_id: 'p1',
    impact_fingerprint: 'f'.repeat(64),
  });
  expect(bodyOf('POST /api/v1/change-requests/cr-1/apply')).toEqual({ approval_id: 'ap-1' });
});

test('패스키 확인을 취소하면 승인과 반영을 보내지 않는다', async () => {
  stubPasskey(() => Promise.reject(new DOMException('취소', 'NotAllowedError')));
  renderAt('/projects/p1/changes/cr-1');
  await openCard();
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
  await openCard();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByRole('table', { name: '바뀌는 것 비교' })).toBeInTheDocument();
});

test('재확인이 생기지 않는 요청을 승인하면 지금 끝 글을 그대로 보인다', async () => {
  previews = [
    PREVIEW({
      effect: '재확인 없음 — 가리키는 링크 없음',
      first: { rows: 0, records: 0, already_open: 0, same_request: 0 },
      items: [],
      total: 0,
    }),
  ];
  stubPasskey(() => Promise.resolve(assertion));
  renderAt('/projects/p1/changes/cr-1');
  const approve = await screen.findByRole('button', { name: '승인' });
  await waitFor(() => expect(approve).toBeEnabled());
  fireEvent.click(approve);
  fireEvent.click(screen.getByRole('button', { name: '패스키로 승인' }));
  expect(
    await screen.findByText('승인했습니다 — 대상 기록에 새 버전으로 반영했습니다'),
  ).toBeInTheDocument();
});

test('본 뒤 영향 범위가 바뀌어 409가 오면 카드를 연 채 다시 읽고 띠를 보이며, 다시 누르면 새 지문으로 승인된다', async () => {
  impactConflict = true;
  previews = [
    PREVIEW(),
    PREVIEW({
      fingerprint: 'e'.repeat(64),
      first: { rows: 2, records: 2, already_open: 0, same_request: 0 },
    }),
  ];
  stubPasskey(() => Promise.resolve(assertion));
  renderAt('/projects/p1/changes/cr-1');
  const card = await openCard();
  expect(
    await within(card).findByText(
      '영향 범위가 바뀌었습니다(재확인 1 → 2) — 다시 보고 승인해 주세요',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('group', { name: '승인할 것' })).toBe(card);
  expect(previewCalls).toBe(2);
  expect(bodyOf('POST /api/v1/approvals')).toBeUndefined();
  // 지금의 실패 글은 보이지 않는다
  expect(screen.queryByText(/승인하지 못했습니다/)).not.toBeInTheDocument();

  const confirm = within(card).getByRole('button', { name: '패스키로 승인' });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  expect(
    await screen.findByText('승인했습니다 — 재확인 대상 2건이 생겼습니다'),
  ).toBeInTheDocument();
  const challenges = seen.filter((item) => item.call === 'POST /api/v1/approval-challenges');
  expect(challenges.map((item) => item.body.impact_fingerprint)).toEqual([
    'f'.repeat(64),
    'e'.repeat(64),
  ]);
});

test('영향 지문 칸이 없는 409는 지금의 낡음 글을 보인다', async () => {
  failure = { call: 'POST /api/v1/approval-challenges', status: 409, code: 'version_conflict' };
  stubPasskey(() => Promise.resolve(assertion));
  renderAt('/projects/p1/changes/cr-1');
  await openCard();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '그 사이 요청이나 대상 기록이 바뀌었습니다',
  );
  expect(previewCalls).toBe(1);
});
