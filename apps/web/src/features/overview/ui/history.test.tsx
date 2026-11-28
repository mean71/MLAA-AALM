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

const original = client.defaults.adapter;
let seen: URL[] = [];
let auditStatus = 200;
let versionStatus = 200;
let empty = false;
let permissionActions = ['P-VIEW-CONTENT'];
let permissionStatus = 200;
let approvalStatus = 200;
const adapter: AxiosAdapter = (config) => {
  const url = new URL(config.url ?? '', 'http://localhost');
  seen.push(url);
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
        items: [{ method: '패스키(같은 패스키 재확인)', target_ver: 1 }],
        total: 1,
        page: 1,
        size: 25,
      },
      headers: {},
      config,
    });
  const page = Number(url.searchParams.get('page') ?? 1);
  const target = url.searchParams.get('target_id');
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
        total: 26,
        page,
        size: 25,
      }
    : {
        items: empty
          ? []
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
            ],
        total: empty ? 0 : 51,
        page,
        size: 50,
      };
  return Promise.resolve({ status, statusText: '', data, headers: {}, config });
};
beforeEach(() => {
  seen = [];
  auditStatus = 200;
  versionStatus = 200;
  empty = false;
  permissionActions = ['P-VIEW-CONTENT'];
  permissionStatus = 200;
  approvalStatus = 200;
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

test('프로젝트 이력은 프로젝트 대상 ID로만 조회하고 조직 자료를 섞지 않는다', async () => {
  show(<AuditPage projectId="p1" />);
  const table = await screen.findByRole('table', { name: '감사 기록 표' });
  expect(await within(table).findByText('P-CREATE-PROJECT')).toBeInTheDocument();
  expect(seen).toHaveLength(1);
  expect(Object.fromEntries(seen[0].searchParams)).toEqual({
    target_id: 'p1',
    page: '1',
    size: '50',
  });
  expect(screen.getByText('이 프로젝트를 대상으로 한 기록입니다')).toBeInTheDocument();
});
test('조직 감사에는 대상 조건이 없고 대상 없는 거부된 시도도 보인다', async () => {
  show(<AuditPage />);
  const table = await screen.findByRole('table', { name: '감사 기록 표' });
  expect(await within(table).findByText('거부')).toBeInTheDocument();
  expect(within(table).getAllByText('해당 없음')).toHaveLength(3);
  expect(Object.fromEntries(seen[0].searchParams)).toEqual({ page: '1', size: '50' });
});
test('감사 다음 쪽에서도 프로젝트 대상 조건을 그대로 보낸다', async () => {
  show(<AuditPage projectId="p1" />);
  fireEvent.click(await screen.findByRole('button', { name: '다음 쪽' }));
  await waitFor(() => expect(seen.at(-1)?.searchParams.get('page')).toBe('2'));
  expect(seen.every((url) => url.searchParams.get('target_id') === 'p1')).toBe(true);
});
test('기록 이력은 버전과 감사가 독립이고 감사는 그 기록 종류와 ID로 좁힌다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" />);
  const versions = await screen.findByRole('table', { name: '버전 이력' });
  expect(await within(versions).findByText('승인본')).toBeInTheDocument();
  expect(seen.every((url) => url.pathname.endsWith('/versions'))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '감사' }));
  expect(await screen.findByText('P-REQ')).toBeInTheDocument();
  expect(Object.fromEntries(seen.at(-1)!.searchParams)).toEqual({
    target_id: 'r1',
    target_kind: '요구',
    page: '1',
    size: '50',
  });
  expect(screen.queryByRole('table', { name: '버전 이력' })).toBeNull();
});
test('감사 권한 거부 뒤에도 기록의 버전 이력으로 돌아갈 수 있다', async () => {
  auditStatus = 403;
  show(<RecordHistoryPanel recordId="r1" kind="요구" />);
  await screen.findByText('승인본');
  fireEvent.click(screen.getByRole('button', { name: '감사' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('감사 기록을 볼 수 없습니다');
  expect(screen.queryByRole('table', { name: '감사 기록 표' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '버전' }));
  expect(await screen.findByRole('table', { name: '버전 이력' })).toBeInTheDocument();
});
test('빈 감사 목록은 빈 상태를 표시한다', async () => {
  empty = true;
  show(<AuditPage />);
  expect(await screen.findByText('조건에 맞는 감사 기록이 없습니다')).toBeInTheDocument();
});
test('버전 조회 실패는 오류와 재시도를 보이고 성공하면 목록을 되살린다', async () => {
  versionStatus = 503;
  show(<RecordHistoryPanel recordId="r1" kind="요구" />);
  await screen.findByRole('alert');
  expect(screen.queryByRole('status')).toBeNull();
  versionStatus = 200;
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText('승인본')).toBeInTheDocument();
});
test('버전 목록은 다음 쪽을 서버에서 읽는다', async () => {
  show(<RecordHistoryPanel recordId="r1" kind="요구" />);
  fireEvent.click(await screen.findByRole('button', { name: '다음 쪽' }));
  await waitFor(() => expect(seen.at(-1)?.searchParams.get('page')).toBe('2'));
  expect(seen.at(-1)?.pathname).toBe('/api/v1/records/r1/versions');
});

test('내용 보기만 있으면 승인 목록을 요청하지 않는다', async () => {
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('승인 권한이 필요합니다');
  expect(seen.some((url) => url.pathname.endsWith('/approvals'))).toBe(false);
});

test('승인 권한을 읽었어도 서버가 403이면 목록 대신 권한 상태를 보인다', async () => {
  permissionActions.push('P-BASELINE-CHANGE');
  approvalStatus = 403;
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('승인 기록을 볼 수 없습니다');
  expect(screen.queryByRole('table', { name: '승인 기록 표' })).toBeNull();
  expect(seen.some((url) => url.pathname.endsWith('/approvals'))).toBe(true);
});

test('내 권한의 404에서 승인 목록이나 빈 목록을 보이지 않는다', async () => {
  permissionStatus = 404;
  show(<ApprovalsPanel projectId="p1" targetId="r1" />);
  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
  expect(seen.some((url) => url.pathname.endsWith('/approvals'))).toBe(false);
  expect(screen.queryByText('승인 기록이 없습니다')).toBeNull();
});
