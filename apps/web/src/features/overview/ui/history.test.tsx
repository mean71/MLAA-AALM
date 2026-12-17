import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { ApprovalsPanel } from './approvals-panel';
import { AuditPage } from './audit-page';
import { RecordHistoryPanel } from './record-history-panel';
import { useRechecks } from '../../change';

const original = client.defaults.adapter;
let seen: URL[] = [];
let auditStatus = 200;
let versionStatus = 200;
let empty = false;
let permissionActions = ['P-VIEW-CONTENT'];
let permissionStatus = 200;
let approvalStatus = 200;
/** 닫힌 재확인(해결 유형 조건) 조회를 붙잡는다 — 느린 닫힌 수 조회 흉내 */
let holdClosed = false;
let slowCause = false;
let holdCause = false;
/** 기록 읽기의 답 — 없으면 예전처럼 다른 갈래로 흘린다 */
let recordView: Record<string, unknown> | null = null;
let reverts: unknown[] = [];
const adapter: AxiosAdapter = async (config) => {
  const url = new URL(config.url ?? '', 'http://localhost');
  seen.push(url);
  if (url.pathname.endsWith('/records/r1/revert')) {
    reverts.push(JSON.parse(String(config.data)));
    return Promise.resolve({
      status: 200,
      statusText: '',
      data: { id: 'r1', version: 27 },
      headers: {},
      config,
    });
  }
  if (recordView && url.pathname.endsWith('/records/r1') && !url.searchParams.has('version'))
    return Promise.resolve({ status: 200, statusText: '', data: recordView, headers: {}, config });
  const versions = url.pathname.endsWith('/versions');
  const permission = url.pathname.endsWith('/me/permissions');
  const approval = url.pathname.endsWith('/approvals');
  const status = permission
    ? permissionStatus
    : approval
      ? approvalStatus
      : versions
        ? versionStatus
        : auditStatus;
  if (status !== 200)
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status,
        statusText: '',
        data: {
          type:
            'https://mlaa.dev/problems/' +
            (status === 403
              ? 'action_not_permitted'
              : status === 404
                ? 'not_visible'
                : 'temporarily_unavailable'),
        },
        headers: new AxiosHeaders(),
        config,
      }),
    );
  if (permission)
    return Promise.resolve({
      status: 200,
      statusText: '',
      data: {
        scope_kind: '프로젝트',
        project_id: 'p1',
        authz_version: 1,
        actions: permissionActions,
      },
      headers: {},
      config,
    });
  if (approval)
    return Promise.resolve({
      status: 200,
      statusText: '',
      data: {
        items: [
          { method: '패스키(같은 패스키 재확인)', target_ver: 1 },
          {
            method: '패스키(같은 패스키 재확인)',
            target_ver: 2,
            same_person: true,
            action_id: 'P-BASELINE-CHANGE',
            basis_grant_id: '019ac0de-0000-7000-8000-00000000ba5e',
          },
        ],
        total: 2,
        page: 1,
        size: 25,
      },
      headers: {},
      config,
    });
  const page = Number(url.searchParams.get('page') ?? 1);
  const target = url.searchParams.get('target_id');
  const json = (data: unknown) =>
    Promise.resolve({ status: 200, statusText: '', data, headers: {}, config });
  if (url.pathname === '/api/v1/projects/p1/change-requests') {
    // 서버가 대상 기록 · 상태 조건을 처리한다
    const all = [
      { id: 'cr-1', status: '열림', reason: '단위 분명히', at: '2026-11-28T01:00:00Z' },
      { id: 'cr-0', status: '반려됨', reason: '옛 요청', at: '2026-11-27T01:00:00Z' },
    ]
      .map((row) => ({ ...row, acc_id: 'a1', targets: [{ target_id: target, seen_ver: 1 }] }))
      .filter(
        (row) => !url.searchParams.get('status') || row.status === url.searchParams.get('status'),
      );
    return json({ items: all, total: all.length, page, size: 25 });
  }
  if (url.pathname === '/api/v1/projects/p1/records')
    // 이력 줄의 대상 표시 — 볼 수 있는 기록 목록을 한 번에 읽는다
    return json({
      items: [{ id: 'r1', kind: '요구', no: 'REQ-0001', title: '초대로 가입한다', version: 2 }],
      total: 1,
      page: 1,
      size: 100,
    });
  if (url.pathname === '/api/v1/projects/p1/recheck-targets') {
    if (holdClosed && url.searchParams.has('close')) return new Promise(() => {});
    if (holdCause && url.searchParams.has('cause_rec_id')) return new Promise(() => {});
    // 원인 쪽 열린 것은 늦게 온다 — 진짜 서버에서 머리의 열린 것보다 뒤에 끝나는 차례
    if (slowCause && url.searchParams.has('cause_rec_id') && !url.searchParams.has('close'))
      await new Promise((resolve) => setTimeout(resolve, 80));
    // 해결 유형을 고르지 않으면 열린 것만 — r1이 영향받은 열린 것 하나, r1이 원인인 닫힌 것 하나
    const rows = [
      {
        kind: '요구',
        cause_rec_id: 'r9',
        cause_ver: 3,
        target_id: 'r1',
        target_ver: 2,
        via_kind: '근거',
      },
      {
        kind: '요구',
        cause_rec_id: 'r1',
        cause_ver: 5,
        target_id: 'r8',
        target_ver: 4,
        via_kind: '관련',
        close: '갱신함',
      },
    ].filter(
      (row) =>
        (!url.searchParams.get('cause_rec_id') ||
          row.cause_rec_id === url.searchParams.get('cause_rec_id')) &&
        (!target || row.target_id === target) &&
        (url.searchParams.get('close') ? row.close === url.searchParams.get('close') : !row.close),
    );
    return json({ items: rows, total: rows.length, page: 1, size: 100 });
  }
  if (url.pathname === '/api/v1/actions')
    return json({
      items: [{ id: 'P-ACCOUNT-ISSUE', name: '계정 발급 · 폐기' }],
      total: 1,
    });
  if (url.pathname === '/api/v1/org/accounts')
    return json({
      items: [{ id: 'acc-9', member_name: '기획 A', kind: '작업' }],
      total: 1,
      page: 1,
      size: 100,
    });
  if (url.pathname.endsWith('/versions/compare'))
    return json({
      from_version: Number(url.searchParams.get('from_version')),
      to_version: Number(url.searchParams.get('to_version')),
      changes: [
        { path: { field: 'title' }, kind: '고침', old: '앞 이름', new: '뒤 이름' },
        { path: { array: 'aci_lines', line_id: 3 }, kind: '더함', new: { 'aci.text': '새 줄' } },
      ],
    });
  if (url.pathname.startsWith('/api/v1/records/r') && !url.pathname.includes('/versions')) {
    const id = url.pathname.split('/').at(-1)!;
    return json({
      id,
      kind: '요구',
      no: 'REQ-' + id.slice(1),
      title: '기록 ' + id.slice(1),
      version: 1,
    });
  }
  const data = versions
    ? {
        items: [
          {
            ver: page === 1 ? 26 : 1,
            acc_id: 'author-id',
            record_version_at: '2026-11-28T00:00:00Z',
            origin: '웹',
            approved: true,
          },
        ],
        total: 26 + reverts.length,
        page,
        size: 25,
      }
    : {
        items: empty
          ? []
          : url.searchParams.get('project_id') === 'p1'
            ? [
                // 프로젝트로 좁히면 프로젝트 자체와 그 안 기록의 사건이 함께 온다
                {
                  acc_id: 'actor-id',
                  action_id: 'P-CREATE-PROJECT',
                  target_id: 'p1',
                  at: '2026-11-28T00:00:00Z',
                  decision: '허용',
                  origin: '웹',
                },
                {
                  acc_id: 'actor-id',
                  action_id: 'P-REQ',
                  target_id: 'r1',
                  target_kind: '요구',
                  from_ver: 1,
                  to_ver: 2,
                  at: '2026-11-28T00:01:00Z',
                  decision: '허용',
                  origin: '웹',
                },
              ]
            : [
                {
                  acc_id: 'actor-id',
                  action_id: target === 'p1' ? 'P-CREATE-PROJECT' : 'P-REQ',
                  target_id: target ?? undefined,
                  target_kind: target === 'r1' ? '요구' : undefined,
                  at: '2026-11-28T00:00:00Z',
                  decision: target ? '허용' : '거부',
                  origin: '웹',
                },
                ...(target
                  ? []
                  : [
                      {
                        acc_id: 'actor-id',
                        action_id: 'P-ACCOUNT-ISSUE',
                        target_id: 'acc-9',
                        at: '2026-11-28T00:00:00Z',
                        decision: '허용',
                        origin: '웹',
                      },
                    ]),
              ],
        total: empty ? 0 : 51,
        page,
        size: 50,
      };
  return Promise.resolve({ status, statusText: '', data, headers: {}, config });
};
beforeEach(() => {
  seen = [];
  recordView = null;
  reverts = [];
  auditStatus = 200;
  versionStatus = 200;
  empty = false;
  permissionActions = ['P-VIEW-CONTENT'];
  permissionStatus = 200;
  approvalStatus = 200;
  holdClosed = false;
  slowCause = false;
  holdCause = false;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});
function show(view: React.ReactNode, entry = '/') {
  const Stub = createRoutesStub([{ path: '/', Component: () => view }]);
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={queryClient}>
      <Stub initialEntries={[entry]} />
    </QueryClientProvider>,
  );
}

const auditCalls = () => seen.filter((url) => url.pathname.endsWith('/audit-logs'));
test('프로젝트 이력은 프로젝트와 그 안 기록의 사건을 프로젝트 조건으로 조회하고 기본 보기는 줄이다', async () => {
  show(<AuditPage projectId="p1" />);
  const feed = await screen.findByRole('table', { name: '기록 줄' });
  expect(await within(feed).findByText('P-CREATE-PROJECT')).toBeInTheDocument();
  // 프로젝트 안 요구의 사건도 한 줄로 — 대상은 번호 · 제목(내부 ID를 내지 않음), 요구는 그 상세로 잇는다
  expect(
    await within(feed).findByRole('link', { name: 'REQ-0001 초대로 가입한다' }),
  ).toHaveAttribute('href', '/projects/p1/requirements/r1');
  expect(within(feed).getByText('이 프로젝트')).toBeInTheDocument();
  expect(within(feed).queryByText(/r1|p1/)).toBeNull();
  expect(seen.filter((url) => url.pathname === '/api/v1/projects/p1/records')).toHaveLength(1);
  expect(auditCalls().map((url) => Object.fromEntries(url.searchParams))).toContainEqual({
    project_id: 'p1',
    page: '1',
    size: '50',
  });
  expect(auditCalls().every((url) => url.searchParams.get('project_id') === 'p1')).toBe(true);
  expect(auditCalls().some((url) => url.searchParams.has('target_id'))).toBe(false);
  expect(
    screen.getByText(
      '이 프로젝트와 그 안의 기록(요구 · 기능 영역 · 변경 요청 · 역할 · 추적 링크)에 한 일입니다',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '이력 · 감사 51건' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: '표' }));
  expect(await screen.findByRole('table', { name: '감사 기록 표' })).toBeInTheDocument();
});
test('줄을 펴면 나머지 칸이 보이고, 이 대상의 기록만으로 좁히고 풀 수 있다', async () => {
  show(<AuditPage projectId="p1" />);
  const feed = await screen.findByRole('table', { name: '기록 줄' });
  fireEvent.click((await within(feed).findAllByRole('button', { name: '나머지 칸 펴기' }))[0]);
  expect(within(feed).getAllByText('근거').length).toBeGreaterThan(0);
  // 프로젝트 자체의 줄에는 없고, 안의 기록 줄에만 「이 대상의 기록만」이 있다
  const only = screen.getAllByRole('button', { name: '이 대상의 기록만' });
  expect(only).toHaveLength(1);
  fireEvent.click(only[0]);
  await waitFor(() => expect(auditCalls().at(-1)?.searchParams.get('target_id')).toBe('r1'));
  expect(auditCalls().at(-1)?.searchParams.has('project_id')).toBe(false);
});
test('조직 감사에는 대상 조건이 없고 대상 없는 거부된 시도도 보인다', async () => {
  show(<AuditPage />);
  const table = await screen.findByRole('table', { name: '감사 기록 표' });
  expect(await within(table).findByText('거부')).toBeInTheDocument();
  expect(Object.fromEntries(auditCalls()[0].searchParams)).toEqual({ page: '1', size: '50' });
  expect(screen.getByRole('heading', { name: '감사 로그 51건' })).toBeInTheDocument();
});
test('감사의 행위는 세부 권한 사전의 이름으로 보이고, 사전에 없는 행위는 ID 그대로다', async () => {
  show(<AuditPage />);
  const table = await screen.findByRole('table', { name: '감사 기록 표' });
  expect(await within(table).findByText('계정 발급 · 폐기')).toBeInTheDocument();
  expect(within(table).queryByText('P-ACCOUNT-ISSUE')).toBeNull();
  // 사전에 없는 행위는 ID 그대로
  expect(within(table).getByText('P-REQ')).toBeInTheDocument();
});
test('조직 감사 — 대상이 계정이면 사용자 상세로 잇고, 판정으로 거른다', async () => {
  show(<AuditPage />);
  const table = await screen.findByRole('table', { name: '감사 기록 표' });
  expect(await within(table).findByRole('link', { name: '계정 · 기획 A' })).toHaveAttribute(
    'href',
    '/org/users/acc-9',
  );
  fireEvent.change(screen.getByRole('combobox', { name: '판정 결과' }), {
    target: { value: '거부' },
  });
  await waitFor(() => expect(auditCalls().at(-1)?.searchParams.get('decision')).toBe('거부'));
});
test('감사 다음 쪽에서도 프로젝트 대상 조건을 그대로 보낸다', async () => {
  show(<AuditPage projectId="p1" />);
  fireEvent.click(await screen.findByRole('button', { name: '다음 쪽' }));
  await waitFor(() => expect(auditCalls().at(-1)?.searchParams.get('page')).toBe('2'));
  expect(auditCalls().every((url) => url.searchParams.get('project_id') === 'p1')).toBe(true);
});
test('기록 이력의 「모두」는 버전과 감사를 한 줄기로 엮고, 종류를 고르면 그 표만 보인다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" />);
  const stem = await screen.findByRole('table', { name: '이력 줄기' });
  expect(await within(stem).findByText('P-REQ')).toBeInTheDocument();
  expect(within(stem).getByText('버전 26')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /^버전/ }));
  const versions = await screen.findByRole('table', { name: '버전 이력' });
  expect(await within(versions).findByText('승인본')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: '감사' }));
  expect(await screen.findByText('P-REQ')).toBeInTheDocument();
  expect(Object.fromEntries(auditCalls().at(-1)!.searchParams)).toEqual({
    target_id: 'r1',
    target_kind: '요구',
    page: '1',
    size: '50',
  });
  expect(screen.queryByRole('table', { name: '버전 이력' })).toBeNull();
});
test('기록 이력은 이 기록의 변경 요청을 서버 조건으로 읽고, 재확인 종류와 열린 재확인을 보인다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" />);
  // 지금 열린 것 — 열린 변경 요청과 이 기록이 다시 봐야 할 열린 재확인
  expect(await screen.findByRole('table', { name: '열린 재확인 대상' })).toBeInTheDocument();
  const changeCalls = seen.filter((url) => url.pathname.endsWith('/change-requests'));
  expect(changeCalls.every((url) => url.searchParams.get('target_id') === 'r1')).toBe(true);
  expect(changeCalls.some((url) => url.searchParams.get('status') === '열림')).toBe(true);

  const tab = await screen.findByRole('tab', { name: /^재확인/ });
  // 종류 표의 수는 열린 수 — 닫힌 것은 재확인 종류를 고른 뒤에 읽는다
  await waitFor(() => expect(tab).toHaveTextContent('1'));
  expect(seen.some((url) => url.searchParams.has('close'))).toBe(false);
  fireEvent.click(tab);
  expect(await screen.findByText('열림 1 · 전체 2')).toBeInTheDocument();
  const table = await screen.findByRole('table', { name: '이 기록의 재확인 대상' });
  // 열린 것이 위
  const rows = within(table).getAllByRole('row').slice(1);
  expect(rows[0]).toHaveTextContent('열림');
  expect(rows[1]).toHaveTextContent('갱신함');
  expect(await within(table).findByRole('link', { name: 'REQ-9 기록 9' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /닫기/ })).toBeNull();
});
test('테이블의 이력은 컬럼 · 제약 · 인덱스의 변경이 나오지 않음을 알린다', async () => {
  const note =
    '컬럼 · 제약 · 인덱스을 고친 것은 이 이력에 나오지 않습니다. 본문의 각 줄의 이력에서 봅니다';
  show(<RecordHistoryPanel recordId="r1" kind="테이블" />);
  expect(await screen.findByText(note)).toBeInTheDocument();
});
test('다른 기록의 이력에는 그 알림이 없다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" />);
  await screen.findByRole('table', { name: '이력 줄기' });
  expect(screen.queryByText(/컬럼 · 제약 · 인덱스/)).toBeNull();
});
test('닫힌 재확인 조회가 늦어도 재확인 종류는 열린 것을 먼저 그린다', async () => {
  holdClosed = true;
  show(<RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" />);
  fireEvent.click(await screen.findByRole('tab', { name: /^재확인/ }));
  const table = await screen.findByRole('table', { name: '이 기록의 재확인 대상' });
  expect(await within(table).findByRole('link', { name: 'REQ-9 기록 9' })).toBeInTheDocument();
  expect(within(table).getByText('열림')).toBeInTheDocument();
  expect(screen.getByText('열림 1 · 닫힌 것을 읽는 중')).toBeInTheDocument();
});
test('감사 권한 거부 뒤에도 기록의 버전 이력으로 돌아갈 수 있다', async () => {
  auditStatus = 403;
  show(<RecordHistoryPanel recordId="r1" kind="요구" />, '/?history=versions');
  await screen.findByRole('table', { name: '버전 이력' });
  fireEvent.click(screen.getByRole('tab', { name: '감사' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('감사 기록을 볼 수 없습니다');
  expect(screen.queryByRole('table', { name: '감사 기록 표' })).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: /^버전/ }));
  expect(await screen.findByRole('table', { name: '버전 이력' })).toBeInTheDocument();
});
test('빈 감사 목록은 빈 상태를 표시한다', async () => {
  empty = true;
  show(<AuditPage />);
  expect(await screen.findByText('조건에 맞는 감사 기록이 없습니다')).toBeInTheDocument();
});
test('버전 조회 실패는 오류와 재시도를 보이고 성공하면 목록을 되살린다', async () => {
  versionStatus = 503;
  show(<RecordHistoryPanel recordId="r1" kind="요구" />, '/?history=versions');
  await screen.findByRole('alert');
  expect(screen.queryByRole('status')).toBeNull();
  versionStatus = 200;
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByRole('table', { name: '버전 이력' })).toBeInTheDocument();
});
test('버전 목록은 다음 쪽을 서버에서 읽는다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" />, '/?history=versions');
  fireEvent.click(await screen.findByRole('button', { name: '다음 쪽' }));
  await waitFor(() =>
    expect(
      seen
        .filter((url) => url.pathname.endsWith('/versions'))
        .at(-1)
        ?.searchParams.get('page'),
    ).toBe('2'),
  );
});

test('내용 보기만 있으면 승인 목록을 요청하지 않는다', async () => {
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '승인 권한이나 활동 기록을 볼 권한이 필요합니다',
  );
  expect(seen.some((url) => url.pathname.endsWith('/approvals'))).toBe(false);
});

test('활동 기록을 볼 권한(감사 보기)이면 승인 권한 없이도 승인 기록을 읽고 승인한 사람 · 때를 보인다', async () => {
  permissionActions.push('P-VIEW-META');
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  const table = await screen.findByRole('table', { name: '승인 기록 표' });
  expect(within(table).getByRole('columnheader', { name: '승인한 사람' })).toBeInTheDocument();
  expect(within(table).getByRole('columnheader', { name: '승인한 때' })).toBeInTheDocument();
  expect(seen.some((url) => url.pathname.endsWith('/approvals'))).toBe(true);
});

test('승인 권한을 읽었어도 서버가 403이면 목록 대신 권한 상태를 보인다', async () => {
  permissionActions.push('P-BASELINE-CHANGE');
  approvalStatus = 403;
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('승인 기록을 볼 수 없습니다');
  expect(screen.queryByRole('table', { name: '승인 기록 표' })).toBeNull();
  expect(seen.some((url) => url.pathname.endsWith('/approvals'))).toBe(true);
});

test('승인 기록은 자기 승인을 표시하고 행위 · 근거 할당의 내부 ID는 보이지 않는다', async () => {
  permissionActions.push('P-BASELINE-CHANGE');
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  const table = await screen.findByRole('table', { name: '승인 기록 표' });
  expect(await within(table).findByRole('columnheader', { name: '자기 승인' })).toBeInTheDocument();
  const rows = within(table).getAllByRole('row');
  expect(within(rows[1]!).getByText('아님')).toBeInTheDocument();
  expect(within(rows[2]!).getByText('자기 승인')).toBeInTheDocument();
  expect(within(table).queryByText('P-BASELINE-CHANGE')).toBeNull();
  expect(within(table).queryByText(/019ac0de/)).toBeNull();
});

test('내 권한의 404에서 승인 목록이나 빈 목록을 보이지 않는다', async () => {
  permissionStatus = 404;
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
  expect(seen.some((url) => url.pathname.endsWith('/approvals'))).toBe(false);
  expect(screen.queryByText('승인 기록이 없습니다')).toBeNull();
});

test('버전 보기에서 두 버전을 골라 서버가 계산한 차이를 보이고 요구는 그 버전 보기로 간다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" />, '/?history=versions');
  const table = await screen.findByRole('table', { name: '달라진 것' });
  expect(await within(table).findByText('뒤 이름')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('더함 1 · 고침 1');
  const asked = seen.filter((url) => url.pathname.endsWith('/versions/compare')).at(-1)!;
  expect(asked.searchParams.get('from_version')).toBe('25');
  expect(asked.searchParams.get('to_version')).toBe('26');
  fireEvent.change(screen.getByLabelText('앞 버전'), { target: { value: '26' } });
  expect(await screen.findByText('서로 다른 두 버전을 고르세요')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '버전 26 보기' })).toBeInTheDocument();
});

const callsOf = (path: string) => seen.filter((url) => url.pathname.endsWith(path));
test('기록 이력 — 버전 종류는 버전과 지금 열린 것만 읽고, 재확인 · 감사는 그 종류를 눌러야 읽는다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" />, '/?history=versions');
  await screen.findByRole('table', { name: '버전 이력' });
  await screen.findByRole('table', { name: '열린 재확인 대상' });
  expect(callsOf('/audit-logs')).toHaveLength(0);
  // 변경 요청은 지금 열린 것(열림 조건)만
  expect(
    callsOf('/change-requests').every((url) => url.searchParams.get('status') === '열림'),
  ).toBe(true);
  // 재확인은 이 기록이 다시 봐야 할 열린 것 하나만
  expect(callsOf('/recheck-targets').map((url) => Object.fromEntries(url.searchParams))).toEqual([
    { target_id: 'r1', page: '1', size: '100' },
  ]);

  fireEvent.click(screen.getByRole('tab', { name: /^재확인/ }));
  expect(await screen.findByText('열림 1 · 전체 2')).toBeInTheDocument();
  expect(callsOf('/recheck-targets').some((url) => url.searchParams.has('cause_rec_id'))).toBe(
    true,
  );
  expect(callsOf('/audit-logs')).toHaveLength(0);
  fireEvent.click(screen.getByRole('tab', { name: '감사' }));
  await waitFor(() => expect(callsOf('/audit-logs')).not.toHaveLength(0));
});

test('닫힌 재확인은 열린 것을 읽은 뒤 동시에 둘까지만 묻는다', async () => {
  holdClosed = true;
  show(<RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" />, '/?history=rechecks');
  await screen.findByRole('table', { name: '이 기록의 재확인 대상' });
  await waitFor(() =>
    expect(callsOf('/recheck-targets').filter((url) => url.searchParams.has('close'))).toHaveLength(
      2,
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(callsOf('/recheck-targets').filter((url) => url.searchParams.has('close'))).toHaveLength(
    2,
  );
});

function HeaderCount() {
  const head = useRechecks('p1', [{ target_id: 'r1' }]);
  return <p>머리 열린 재확인 {head.open ?? '…'}</p>;
}
test('머리가 열린 재확인을 이미 읽은 뒤 재확인 종류를 열어도 줄을 그리고 닫힌 것을 묻는다', async () => {
  slowCause = true;
  show(
    <>
      <HeaderCount />
      <RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" />
    </>,
  );
  expect(await screen.findByText('머리 열린 재확인 1')).toBeInTheDocument();
  await screen.findByRole('table', { name: '열린 재확인 대상' });
  fireEvent.click(screen.getByRole('tab', { name: /^재확인/ }));
  const table = await screen.findByRole('table', { name: '이 기록의 재확인 대상' });
  expect(await within(table).findByRole('link', { name: 'REQ-9 기록 9' })).toBeInTheDocument();
  await waitFor(() => expect(seen.some((url) => url.searchParams.has('close'))).toBe(true));
  expect(await screen.findByText('열림 1 · 전체 2')).toBeInTheDocument();
});

test('원인 쪽 조회가 오지 않아도 이 기록이 다시 봐야 할 줄(원인이 요구)은 먼저 그린다', async () => {
  holdCause = true;
  show(
    <>
      <HeaderCount />
      <RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" />
    </>,
  );
  expect(await screen.findByText('머리 열린 재확인 1')).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('tab', { name: /^재확인/ }));
  const table = await screen.findByRole('table', { name: '이 기록의 재확인 대상' });
  expect(await within(table).findByRole('link', { name: 'REQ-9 기록 9' })).toBeInTheDocument();
  expect(within(table).queryByRole('status', { name: '불러오는 중…' })).toBeNull();
});

test('지난 버전 비교에서 확인을 한 번 받고 이 버전으로 되돌린다 — 본 버전과 되돌릴 버전을 보낸다', async () => {
  recordView = { id: 'r1', version: 26, state: '초안' };
  show(
    <RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" canWrite />,
    '/?history=versions',
  );
  fireEvent.click(await screen.findByRole('button', { name: '이 버전으로 되돌리기' }));
  expect(
    await screen.findByText('버전 25의 내용으로 새 버전을 만듭니다 — 사이 버전은 그대로 남습니다'),
  ).toBeInTheDocument();
  expect(reverts).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
  expect(
    await screen.findByText('버전 25의 내용으로 버전 27을(를) 만들었습니다'),
  ).toBeInTheDocument();
  expect(reverts).toEqual([{ base_version: 26, to_version: 25 }]);
  // 새 버전이 생겨 비교가 다시 그려져도 결과 글은 남고, 지금 버전이 27이 된다
  await waitFor(() => expect(screen.getByLabelText('뒤 버전')).toHaveValue('27'));
  expect(screen.getByText('버전 25의 내용으로 버전 27을(를) 만들었습니다')).toBeInTheDocument();
});

test('쓸 수 없으면 되돌리기 단추가 없고, 승인본이면 변경 요청 안내를 보인다', async () => {
  recordView = { id: 'r1', version: 26, state: '승인' };
  show(
    <RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" canWrite />,
    '/?history=versions',
  );
  expect(await screen.findByText('승인된 기록은 변경 요청으로 고칩니다')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '이 버전으로 되돌리기' })).toBeNull();
});

test('휴지통에 있는 기록은 이력에 옮긴 때와 옮긴 사람을 한 줄로 보이고 되돌리기 단추가 없다', async () => {
  recordView = {
    id: 'r1',
    version: 26,
    state: '초안',
    trashed_at: '2026-12-15T05:00:00Z',
    trashed_by_id: 'actor-id',
  };
  show(
    <RecordHistoryPanel recordId="r1" kind="요구" projectId="p1" canWrite />,
    '/?history=versions',
  );
  expect(await screen.findByText(/^휴지통에 있습니다 — /)).toBeInTheDocument();
  await screen.findByRole('table', { name: '버전 이력' });
  expect(screen.queryByRole('button', { name: '이 버전으로 되돌리기' })).toBeNull();
});
