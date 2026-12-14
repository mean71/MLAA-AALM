import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub, useParams } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { newCriteriaLine, toFieldValues } from '../model/requirements';
import { RequirementDetailPage } from './requirement-detail-page';
import { RequirementEditor } from './requirement-editor';
import { RequirementsPage } from './requirements-page';

const originalAdapter = client.defaults.adapter;
const originalCredentials = navigator.credentials;
const AREA = '019ac0de-0000-7000-8000-0000000000a1';

interface Stored {
  id: string;
  no: string;
  title: string;
  version: number;
  approvedVersion?: number;
  shown: string;
  parentId?: string;
  assignee?: { member_id: string; source_record_id: string; inherited: boolean };
  field_values: Record<string, unknown>;
}

let store: Stored[] = [];
let areaStore: Array<{
  id: string;
  no: string;
  title: string;
  field_values: Record<string, unknown>;
}> = [];
let permitted: string[] = [];
let approvalRequests: Array<Record<string, unknown>> = [];
let seen: Array<{ call: string; body: Record<string, unknown>; query: URLSearchParams }> = [];
let fail: Record<
  string,
  {
    status: number;
    code?: string;
    errors?: Array<{ field: string; code?: string; message: string }>;
  }
> = {};

/** 계약 모양의 대역 응답 — 요구 목록 · 기능 영역 · 기록 만들기와 고치기 · 상세 · 버전 목록 */
const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  const call = `${config.method?.toUpperCase()} ${path}`;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  seen.push({ call, body, query });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  const rule = fail[call];
  if (rule) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: rule.status,
        statusText: '',
        data: {
          type: 'https://mlaa.dev/problems/' + (rule.code ?? 'value_check_failed'),
          errors: rule.errors,
        },
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  if (call === 'GET /api/v1/me') return ok(200, { id: 'acc-me', kind: '작업', display_name: '나' });
  if (call === 'GET /api/v1/me/permissions')
    return ok(200, {
      scope_kind: '프로젝트',
      project_id: 'p1',
      authz_version: 1,
      actions: permitted,
      record_kind_actions: { 요구: 'P-REQ', '요구사항 문서': 'P-REQ' },
    });
  if (call === 'GET /api/v1/projects/p1/members')
    return ok(200, {
      items: [
        { id: 'acc-me', mem_id: 'm-me', member_name: '나민기' },
        { id: 'acc-2', mem_id: 'm-2', member_name: '김결재' },
      ],
      total: 2,
      page: 1,
      size: 100,
    });
  if (call === 'GET /api/v1/projects/p1/approval-requests') {
    const open = approvalRequests.filter((item) => item.status === '열림');
    return ok(200, { items: open, total: open.length, page: 1, size: 25 });
  }
  if (path.endsWith('/assignment') && config.method === 'get')
    return ok(200, {
      shown_assignee: { member_id: 'm-2', source_record_id: AREA, inherited: false },
      direct_assignment: { id: 'asg-1', member_id: 'm-2' },
    });
  const requested = [...store, ...areaStore].find(
    (item) => path === `/api/v1/records/${item.id}/approval-requests`,
  );
  if (requested && config.method === 'post') {
    const created = {
      id: 'apr-' + (approvalRequests.length + 1),
      project_id: 'p1',
      target_id: requested.id,
      target_kind: '요구',
      target_no: requested.no,
      target_title: requested.title,
      target_version: body.target_version,
      requester_id: 'acc-me',
      at: '2026-12-01T01:00:00Z',
      status: '열림',
    };
    approvalRequests.push(created);
    return ok(201, created);
  }
  if (requested && config.method === 'get') {
    const open = approvalRequests.filter(
      (item) => item.target_id === requested.id && item.status === '열림',
    );
    return ok(200, { items: open, total: open.length });
  }
  if (call === 'GET /api/v1/projects/p1/requirements') {
    return ok(200, {
      items: store
        .filter((item) => !query.get('parent_id') || item.parentId === query.get('parent_id'))
        .map((item) => ({
          id: item.id,
          kind: '요구',
          record_version_at: '2026-11-27T05:00:00Z',
          acc_id: 'a1',
          no: item.no,
          title: item.title,
          version: item.version,
          state: item.shown,
          field_values: Object.fromEntries(
            Object.entries(item.field_values).filter(([, value]) => !Array.isArray(value)),
          ),
          aci_line_count: ((item.field_values.aci_lines as unknown[]) ?? []).length,
          derived: (item.field_values.aci_lines as Array<Record<string, string>> | undefined)?.some(
            (line) => Number(line['aci.release']) === 1 && line['aci.moscow'] === '필수',
          )
            ? { 'req.moscow': '필수' }
            : {},
          ...(item.assignee ? { shown_assignee: item.assignee } : {}),
          ...(item.parentId ? { parent_id: item.parentId } : {}),
          ...(query.get('q')
            ? { matches: [{ field: 'title' }, { field: 'aci.text', line_id: 1 }] }
            : {}),
        })),
      gaps: { '검증 방법 없음': 7, '시험 케이스 없음': 3, '받은 설계 없음': 4 },
      total: store.length,
      page: 1,
      size: 25,
    });
  }
  if (call === 'GET /api/v1/projects/p1/requirement-areas') {
    const items = areaStore
      .map((area) => ({
        ...area,
        version: 1,
        state: '초안',
        is_common: area.id === AREA,
        display_status: (area.field_values['rg.status'] as string) ?? '후보',
      }))
      .filter(
        (area) => query.get('use') !== 'select' || ['후보', '승인'].includes(area.display_status),
      );
    return ok(200, { items, total: items.length, page: 1, size: 100 });
  }
  if (call === 'POST /api/v1/projects/p1/records' && body.kind === '요구사항 문서') {
    const area = {
      id: 'area-new',
      no: 'RG-0002',
      title: body.title,
      field_values: body.field_values,
    };
    areaStore.push(area);
    return ok(201, { id: area.id, version: 1 });
  }
  if (call === 'GET /api/v1/audit-logs') return ok(200, { items: [], total: 0, page: 1, size: 50 });
  if (call === 'GET /api/v1/projects/p1/change-requests')
    return ok(200, { items: [], total: 0, page: 1, size: 25 });
  if (call === 'GET /api/v1/projects/p1/recheck-targets') {
    const rows =
      query.get('target_id') === 'r1' && !query.get('close')
        ? [
            {
              kind: '요구',
              cause_rec_id: 'r2',
              cause_ver: 3,
              target_id: 'r1',
              target_ver: 1,
              via_kind: '상위',
            },
          ]
        : [];
    return new Promise((resolve) =>
      setTimeout(
        () =>
          resolve({
            status: 200,
            statusText: '',
            data: { items: rows, total: rows.length, page: 1, size: 100 },
            headers: {},
            config,
          }),
        query.get('cause_rec_id') ? 60 : 10,
      ),
    );
  }
  if (call === 'POST /api/v1/projects/p1/records') {
    const created: Stored = {
      id: `r${store.length + 1}`,
      no: `REQ-000${store.length + 1}`,
      title: body.title,
      version: 1,
      shown: '초안',
      field_values: body.field_values,
    };
    store.push(created);
    return ok(201, { id: created.id, version: 1 });
  }
  const linked = store.find((item) => path === `/api/v1/records/${item.id}/trace-links`);
  if (linked) {
    const items =
      query.get('direction') === 'out' && linked.parentId
        ? [
            {
              id: 'l-' + linked.id,
              from_id: linked.id,
              from_ver: linked.version,
              kind: '상위',
              to_id: linked.parentId,
              to_ver: 1,
            },
          ]
        : [];
    return ok(200, { items, total: items.length, page: 1, size: 50 });
  }
  if (call === 'POST /api/v1/trace-links') {
    const child = store.find((item) => item.id === body.from_id);
    if (child) child.parentId = body.to_id;
    return ok(201, { id: 'l-new' });
  }
  const area = areaStore.find((item) => path === `/api/v1/records/${item.id}`);
  if (area && config.method === 'put') {
    area.title = body.title;
    area.field_values = body.field_values;
    return ok(200, { id: area.id, version: 2 });
  }
  const record = store.find((item) => path === `/api/v1/records/${item.id}`);
  if (record && config.method === 'get') {
    const asked = Number(query.get('version')) || record.version;
    return ok(200, {
      id: record.id,
      no: record.no,
      title: asked === record.version ? record.title : `${record.title} (버전 ${asked})`,
      kind: '요구',
      version: asked,
      state: record.shown,
      approved_version:
        record.approvedVersion ?? (record.shown === '승인' ? record.version : undefined),
      acc_id: 'a1',
      field_values: record.field_values,
      record_version_at: '2026-11-27T05:00:00Z',
    });
  }
  if (record && config.method === 'put') {
    record.title = body.title;
    // 아키텍처 대상을 빼고 보내면 앞 값을 지킨다
    record.field_values =
      'req.driver' in body.field_values || record.field_values['req.driver'] === undefined
        ? body.field_values
        : { ...body.field_values, 'req.driver': record.field_values['req.driver'] };
    record.version += 1;
    return ok(200, { id: record.id, version: record.version });
  }
  const versionsOf = store.find((item) => path === `/api/v1/records/${item.id}/versions`);
  if (versionsOf) {
    return ok(200, {
      items: Array.from({ length: versionsOf.version }, (_, index) => ({
        ver: versionsOf.version - index,
        record_version_at: '2026-11-27T05:00:00Z',
        origin: '웹',
        approved: versionsOf.shown === '승인' && index === 0,
      })),
      total: versionsOf.version,
      page: 1,
      size: 25,
    });
  }
  if (call === 'POST /api/v1/approval-challenges') {
    return ok(201, {
      id: 'ch-1',
      expires_at: '2026-11-27T05:05:00Z',
      public_key: { challenge: 'AQID', rpId: 'localhost', userVerification: 'required' },
    });
  }
  if (call === 'POST /api/v1/approvals') {
    const target = store.find((item) => item.id === 'r1')!;
    target.shown = '승인';
    return ok(201, { id: 'ap-1', approved_at: '2026-11-27T05:01:00Z' });
  }
  return Promise.reject(new AxiosError('모르는 호출 ' + call, 'ERR_BAD_REQUEST', config));
};

beforeEach(() => {
  areaStore = [
    {
      id: AREA,
      no: 'RG-0001',
      title: '공통',
      field_values: { 'rg.no': 'RG-0001', 'rg.status': '후보' },
    },
  ];
  seen = [];
  fail = {};
  permitted = ['P-VIEW-CONTENT', 'P-REQ', 'P-BASELINE-CHANGE'];
  approvalRequests = [];
  store = [
    {
      id: 'r1',
      no: 'REQ-0001',
      title: '초대로만 가입한다',
      version: 1,
      shown: '초안',
      field_values: {
        'req.class': '기능',
        'req.status': '후보',
        'req.group': AREA,
        'req.order': 3,
        aci_lines: [
          {
            line_id: 1,
            'aci.text': '초대 코드 없이 가입하면 거부한다',
            'aci.line_no': '1',
            'aci.line_kind': '수용 기준',
            'aci.release': 1,
            'aci.moscow': '필수',
            'aci.cleanup': '정리됨',
          },
        ],
      },
    },
  ];
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: originalCredentials,
  });
});

function stubPasskey(get: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get } });
}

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

function Detail() {
  const { requirementId = '' } = useParams();
  return <RequirementDetailPage key={requirementId} projectId="p1" requirementId={requirementId} />;
}

function renderApp(entry: string, canWrite: boolean | null = null) {
  const Stub = createRoutesStub([
    {
      path: '/projects/p1/requirements',
      Component: () => <RequirementsPage projectId="p1" canWrite={canWrite} />,
    },
    { path: '/projects/p1/requirements/:requirementId', Component: Detail },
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

function bodyOf(call: string) {
  return seen.filter((item) => item.call === call).at(-1)!.body;
}

test('요구 기본 열과 옆 상세 — 자세히에서 전체 화면으로 간다', async () => {
  renderApp('/projects/p1/requirements');

  const table = await screen.findByRole('table', { name: '요구 표' });
  const link = await within(table).findByRole('button', { name: '초대로만 가입한다' });
  const row = link.closest('tr')!;
  expect(within(row).getByText('REQ-0001')).toBeInTheDocument();
  expect(within(row).getByText('기능')).toBeInTheDocument();
  // 상태는 요구 상태 칩(후보 · 승인 · 보류 · 폐기) — 기록의 초안 · 승인이 아니다
  expect(within(row).getByText('후보')).toBeInTheDocument();
  expect(within(table).queryByRole('columnheader', { name: '버전' })).toBeNull();
  fireEvent.click(link);
  const peek = await screen.findByRole('complementary', { name: '고른 요구' });
  expect(screen.getByRole('table', { name: '요구 표' })).toBeInTheDocument();
  expect(await within(peek).findByText('초대 코드 없이 가입하면 거부한다')).toBeInTheDocument();
  fireEvent.click(within(peek).getByRole('button', { name: '자세히' }));
  expect(
    await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' }),
  ).toBeInTheDocument();
});

test('요구가 없으면 빈 상태 글을 보인다', async () => {
  store = [];
  renderApp('/projects/p1/requirements');

  expect(await screen.findByText(/아직 요구가 없습니다/)).toBeInTheDocument();
});

test('쓰기 권한이 없으면 요구 만들기가 막혀 있고 까닭이 보인다 — 눌러도 패널이 열리지 않는다', async () => {
  renderApp('/projects/p1/requirements', false);
  await screen.findByRole('table', { name: '요구 표' });

  const button = screen.getByRole('button', { name: '요구 만들기' });
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByText(/요구를 쓸 권한이 없습니다/)).toBeInTheDocument();
  button.click();
  expect(screen.queryByRole('complementary', { name: '요구 만들기' })).toBeNull();
  // 기능 영역 더하기 · 편집과 줄의 편집 단추는 아예 없다 — 누른 뒤 거부되는 단추를 남기지 않는다
  expect(screen.queryByRole('button', { name: '기능 영역 추가' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^기능 영역 편집/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /^편집 — / })).toBeNull();
});

test('요구 만들기 — 목록 옆 패널에서 이름 · 분류 · 기능 영역을 적어 저장하면 번호가 붙은 상세가 열린다', async () => {
  renderApp('/projects/p1/requirements');
  await screen.findByRole('table', { name: '요구 표' });
  screen.getByRole('button', { name: '요구 만들기' }).click();

  const panel = await screen.findByRole(
    'complementary',
    { name: '요구 만들기' },
    { timeout: 5000 },
  );
  // 목록은 가려지지 않는다
  expect(screen.getByRole('table', { name: '요구 표' })).toBeInTheDocument();
  expect(within(panel).getByText('번호는 저장하면 매겨집니다')).toBeInTheDocument();

  // 이름과 기능 영역이 없으면 저장하지 않는다
  within(panel).getByRole('button', { name: '저장' }).click();
  expect(await within(panel).findByText('이름을 적어 주세요')).toBeInTheDocument();
  // 공통 영역이 먼저 골라져 있을 수 있어 비운 뒤 다시 저장한다
  await within(panel).findByRole('option', { name: '공통' });
  fireEvent.change(within(panel).getByLabelText('기능 영역'), { target: { value: '' } });
  within(panel).getByRole('button', { name: '저장' }).click();
  expect(
    await within(panel).findByText('기능 영역을 고르세요', { selector: 'p' }),
  ).toBeInTheDocument();

  type('이름', ' 패스키로만 로그인한다 ');
  // 분류는 라디오(기능 · 비기능)
  fireEvent.click(within(panel).getByRole('radio', { name: '비기능' }));
  await within(panel).findByRole('option', { name: '공통' });
  fireEvent.change(within(panel).getByLabelText('기능 영역'), { target: { value: AREA } });
  within(panel).getByRole('button', { name: '저장' }).click();

  expect(
    await screen.findByRole('heading', { name: 'REQ-0002 패스키로만 로그인한다' }),
  ).toBeInTheDocument();
  expect(bodyOf('POST /api/v1/projects/p1/records')).toEqual({
    kind: '요구',
    title: '패스키로만 로그인한다',
    field_values: {
      'req.class': '비기능',
      'req.status': '후보',
      'req.group': AREA,
      'req.order': 1,
      'req.driver': false,
      'rqa.area': [],
    },
  });
});

test('편집해 저장하면 내가 본 버전을 함께 보내고 새 버전이 된다 — 수용 기준 줄과 순서는 그대로 실린다', async () => {
  renderApp('/projects/p1/requirements/r1');
  await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' });
  expect(screen.getByText('버전 1')).toBeInTheDocument();

  screen.getByRole('button', { name: '편집' }).click();
  const panel = await screen.findByRole('complementary', { name: '요구 편집' });
  expect(within(panel).getByText('REQ-0001')).toBeInTheDocument();
  type('이름', '초대받은 사람만 가입한다');
  within(panel).getByRole('button', { name: '저장' }).click();

  expect(
    await screen.findByRole('heading', { name: 'REQ-0001 초대받은 사람만 가입한다' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('버전 2')).toBeInTheDocument();
  const sent = bodyOf('PUT /api/v1/records/r1');
  expect(sent.base_version).toBe(1);
  expect(sent.title).toBe('초대받은 사람만 가입한다');
  const values = sent.field_values as Record<string, unknown>;
  expect(values['req.order']).toBe(3);
  expect(values.aci_lines).toHaveLength(1);
  // 버전 이력에 두 줄 — 옛 버전이 그대로 남는다
  fireEvent.click(screen.getByRole('tab', { name: '이력' }));
  fireEvent.click(await screen.findByRole('tab', { name: /^버전/ }));
  const versions = await screen.findByRole('table', { name: '버전 이력' });
  await waitFor(() => expect(within(versions).getAllByRole('row')).toHaveLength(3));
});

test('다른 사람이 먼저 고쳤으면 덮어쓰지 않고 새로 불러오라고 알린다', async () => {
  fail['PUT /api/v1/records/r1'] = { status: 409, code: 'version_conflict' };
  renderApp('/projects/p1/requirements/r1');
  (await screen.findByRole('button', { name: '편집' })).click();
  const panel = await screen.findByRole('complementary', { name: '요구 편집' });
  type('이름', '고친 이름');
  within(panel).getByRole('button', { name: '저장' }).click();

  expect(await within(panel).findByRole('alert')).toHaveTextContent('다른 사람이 먼저 고쳤습니다');
  expect(within(panel).getByLabelText('이름')).toHaveValue('고친 이름');
});

test('수용 기준 줄을 더하면 있던 줄 뒤에 붙어 새 버전으로 저장된다', async () => {
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('tab', { name: /^수용 기준(?: \d+)?$/ }));
  const criteria = await screen.findByRole('table', { name: /^수용 기준(?: \d+)?$/ });
  expect(within(criteria).getByText('초대 코드 없이 가입하면 거부한다')).toBeInTheDocument();

  // 줄 안에서 바로 적는다 — 더하기를 누르면 표 끝에 새 줄이 열리고 번호 자리에는 안내가 보인다
  fireEvent.click(screen.getByRole('button', { name: '수용 기준 더하기' }));
  expect(within(criteria).getByText('저장하면 매겨집니다')).toBeInTheDocument();
  fireEvent.click(within(criteria).getByRole('button', { name: '수용 기준 저장' }));
  expect(await screen.findByText('수용 기준의 내용을 적어 주세요')).toBeInTheDocument();
  type('새 수용 기준 줄', '쓴 초대 코드는 다시 쓰지 못한다');
  fireEvent.click(within(criteria).getByRole('checkbox', { name: '시연' }));
  // 중요도는 처음 값이 없다 — 고르기 전에는 저장하지 않는다
  fireEvent.click(within(criteria).getByRole('button', { name: '수용 기준 저장' }));
  expect(await within(criteria).findByText('중요도를 고르세요')).toBeInTheDocument();
  expect(within(criteria).getByText('우선순위를 고르세요')).toBeInTheDocument();
  fireEvent.change(within(criteria).getByRole('combobox', { name: '우선순위' }), {
    target: { value: '2' },
  });
  fireEvent.change(within(criteria).getByRole('combobox', { name: '중요도' }), {
    target: { value: '필수' },
  });
  fireEvent.click(within(criteria).getByRole('button', { name: '수용 기준 저장' }));

  expect(await within(criteria).findByText('쓴 초대 코드는 다시 쓰지 못한다')).toBeInTheDocument();
  const lines = (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>)
    .aci_lines as Array<Record<string, unknown>>;
  expect(lines).toHaveLength(2);
  expect(lines[0].line_id).toBe(1);
  // 새 줄의 줄 ID와 번호는 서버가 매긴다 — 화면은 보내지 않는다
  expect(lines[1]).toEqual({
    ...newCriteriaLine('쓴 초대 코드는 다시 쓰지 못한다'),
    'aci.release': 2,
    verify_methods: ['시연'],
  });
  expect(lines[1].line_id).toBeUndefined();
  expect(lines[1]).not.toHaveProperty('aci.line_no');
});

test('승인된 요구에는 편집과 줄 더하기가 없다 — 변경 요청으로 바꾼다', async () => {
  store[0].shown = '승인';
  renderApp('/projects/p1/requirements/r1');
  await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' });

  expect(screen.queryByRole('button', { name: '편집' })).toBeNull();
  expect(screen.queryByRole('button', { name: '수용 기준 저장' })).toBeNull();
  expect(screen.getByText(/승인된 요구는 고칠 수 없습니다/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: '이력' }));
  expect(await screen.findByText('승인본')).toBeInTheDocument();
});

test('볼 수 없는 요구면 없음 화면을 보인다', async () => {
  fail['GET /api/v1/records/r9'] = { status: 404, code: 'not_visible' };
  renderApp('/projects/p1/requirements/r9');

  expect(await screen.findByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
});

test('패널이 다루지 않는 칸은 앞 버전의 값을 그대로 싣는다', () => {
  const before = { 'req.order': 7, aci_lines: [], 'req.memo': '옛 비고' } as never;
  const values = toFieldValues(
    { title: 't', kind: '기능', areaId: AREA, status: '보류', solution: ' 풀이 ', memo: '' },
    before,
  );
  expect(values['req.order']).toBe(7);
  expect(values['req.status']).toBe('보류');
  expect(values['req.solution']).toBe('풀이');
  expect(values['req.memo']).toBeUndefined();
  expect(values.aci_lines).toEqual([]);
});

test('승인 — 내가 본 버전으로 도전값을 받고 패스키로 다시 확인한 뒤 승인 기록을 남긴다', async () => {
  stubPasskey(() => Promise.resolve(assertion));
  renderApp('/projects/p1/requirements/r1');
  (await screen.findByRole('button', { name: '승인' })).click();

  expect(await screen.findByRole('status')).toHaveTextContent('버전 1이 승인본입니다');
  expect(bodyOf('POST /api/v1/approval-challenges')).toEqual({
    target_kind: '요구',
    target_id: 'r1',
    target_version: 1,
    project_id: 'p1',
  });
  expect(bodyOf('POST /api/v1/approvals')).toMatchObject({
    challenge_id: 'ch-1',
    credential: { id: 'cred', response: { signature: 'BA' } },
  });
  // 승인본이 되면 편집과 승인 단추가 사라진다
  await waitFor(() => expect(screen.queryByRole('button', { name: '승인' })).toBeNull());
  expect(screen.queryByRole('button', { name: '편집' })).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: '이력' }));
  expect(await screen.findByText('승인본')).toBeInTheDocument();
});

test('승인이 서버에서 거부되면 까닭과 다음 행동을 알리고 요구는 그대로다', async () => {
  fail['POST /api/v1/approval-challenges'] = { status: 403, code: 'action_not_permitted' };
  stubPasskey(() => Promise.resolve(assertion));
  renderApp('/projects/p1/requirements/r1');
  (await screen.findByRole('button', { name: '승인' })).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('승인이 거부됐습니다');
  expect(screen.getByRole('button', { name: '편집' })).toBeInTheDocument();
  expect(seen.map((item) => item.call)).not.toContain('POST /api/v1/approvals');
});

test('승인 권한이 없으면 [승인] 대신 까닭이 보이고, 쓰기 권한이 없으면 편집 · 줄 더하기가 없다', async () => {
  permitted = ['P-VIEW-CONTENT'];
  renderApp('/projects/p1/requirements/r1');
  expect(
    await screen.findByText(
      /승인 권한이 없습니다 — 승인자 역할을 받은 계정이나 소유자 계정이 승인합니다/,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '승인' })).toBeNull();
  expect(screen.queryByRole('button', { name: '편집' })).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: /수용 기준/ }));
  expect(screen.queryByRole('button', { name: '수용 기준 더하기' })).toBeNull();
});

test('승인 권한만 있으면 [승인]만 보이고 편집은 없다', async () => {
  permitted = ['P-VIEW-CONTENT', 'P-BASELINE-CHANGE'];
  renderApp('/projects/p1/requirements/r1');
  expect(await screen.findByRole('button', { name: '승인' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '편집' })).toBeNull();
});

test('패스키 확인을 끝내지 못하면 승인되지 않는다', async () => {
  stubPasskey(() => Promise.reject(new DOMException('취소', 'NotAllowedError')));
  renderApp('/projects/p1/requirements/r1');
  (await screen.findByRole('button', { name: '승인' })).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('승인하지 못했습니다');
  expect(seen.map((item) => item.call)).not.toContain('POST /api/v1/approvals');
  await waitFor(() => expect(screen.getByRole('button', { name: '승인' })).toBeEnabled());
});

test('지금 버전이 승인본보다 새로우면 두 버전을 함께 보인다', async () => {
  store[0].version = 2;
  store[0].approvedVersion = 1;
  store[0].shown = '승인 뒤 고침';
  renderApp('/projects/p1/requirements/r1');
  expect(await screen.findByText('승인본 버전 1')).toBeInTheDocument();
  expect(screen.getByText('버전 2')).toBeInTheDocument();
  expect(screen.getByText('상태 승인 뒤 고침')).toBeInTheDocument();
});

test('추적 탭을 열 때만 연결을 조회하고 선택한 탭만 보인다', async () => {
  renderApp('/projects/p1/requirements/r1');
  await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' });
  // 본문의 상위 · 하위 카드는 나가는 상위 링크만 읽는다 — 들어오는 링크는 추적 링크 탭을 열 때만
  expect(seen.some((call) => call.query.get('direction') === 'in')).toBe(false);
  fireEvent.click(screen.getByRole('tab', { name: '추적 링크' }));
  expect(await screen.findByText('이어진 기록이 없습니다')).toBeInTheDocument();
  expect(screen.queryByRole('table', { name: /^수용 기준(?: \d+)?$/ })).not.toBeInTheDocument();
  expect(screen.getByRole('tab', { name: '추적 링크' })).toHaveAttribute('aria-selected', 'true');
});

test('빈 프로젝트에 기능 영역을 이름만으로 만들고 새 요구의 기능 영역으로 고른다', async () => {
  areaStore = [];
  store = [];
  renderApp('/projects/p1/requirements');
  fireEvent.click(await screen.findByRole('button', { name: '기능 영역 추가' }));
  const panel = await screen.findByRole('complementary', { name: '기능 영역 만들기' });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  expect(await within(panel).findByText('이름을 적어 주세요')).toBeInTheDocument();
  expect(seen.some((item) => item.call.startsWith('POST'))).toBe(false);
  expect(within(panel).queryByLabelText('번호')).toBeNull();
  fireEvent.change(within(panel).getByLabelText('이름'), { target: { value: ' 회원 관리 ' } });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  expect(await screen.findByText('기능 영역을 저장했습니다')).toBeInTheDocument();
  expect(bodyOf('POST /api/v1/projects/p1/records')).toEqual({
    kind: '요구사항 문서',
    title: '회원 관리',
    field_values: { 'rg.status': '후보' },
  });
  fireEvent.click(screen.getByRole('button', { name: '요구 만들기' }));
  const editor = await screen.findByRole('complementary', { name: '요구 만들기' });
  await within(editor).findByRole('option', { name: '회원 관리' });
  expect(within(editor).getByLabelText('기능 영역')).toHaveValue('area-new');
});

test('기능 영역을 만들 권한이 없으면 추가 단추가 없다', async () => {
  renderApp('/projects/p1/requirements', false);
  await screen.findByRole('region', { name: '기능 영역 목차' });
  expect(screen.queryByRole('button', { name: '기능 영역 추가' })).toBeNull();
});

test('기능 영역 저장 거부는 서버 오류를 보이고 입력을 남긴다', async () => {
  fail['POST /api/v1/projects/p1/records'] = { status: 403, code: 'action_not_permitted' };
  renderApp('/projects/p1/requirements');
  fireEvent.click(await screen.findByRole('button', { name: '기능 영역 추가' }));
  const panel = await screen.findByRole('complementary', { name: '기능 영역 만들기' });
  fireEvent.change(within(panel).getByLabelText('이름'), { target: { value: '남길 이름' } });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  expect(await within(panel).findByRole('alert')).toBeInTheDocument();
  expect(within(panel).getByLabelText('이름')).toHaveValue('남길 이름');
  expect(seen.filter((item) => item.call.startsWith('POST'))).toHaveLength(1);
});

test('목차의 [그 마디만 보기]는 그 기능 영역으로 거르고 다시 누르면 푼다', async () => {
  renderApp('/projects/p1/requirements');
  await screen.findByRole('region', { name: '기능 영역 목차' });
  const only = await screen.findByRole('button', { name: '공통만 보기' });
  expect(only).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(only);
  await waitFor(() =>
    expect(
      seen
        .findLast(
          (item) => item.call === 'GET /api/v1/projects/p1/requirements' && item.query.has('sort'),
        )!
        .query.get('area_id'),
    ).toBe(AREA),
  );
  const pressed = screen.getByRole('button', { name: '공통만 보기' });
  expect(pressed).toHaveAttribute('aria-pressed', 'true');
  // 마디 옆 작은 아이콘 단추 — 글자 없이 이름(읽어 주기 · 올리면 보이는 풀이)만 가진다
  expect(pressed).toHaveAttribute('title', '공통만 보기');
  fireEvent.click(pressed);
  await waitFor(() =>
    expect(
      seen
        .findLast(
          (item) => item.call === 'GET /api/v1/projects/p1/requirements' && item.query.has('sort'),
        )!
        .query.has('area_id'),
    ).toBe(false),
  );
});

test('검색·거르기·정렬·쪽과 기능 영역(그 마디만 보기)을 서버 조건으로 보낸다', async () => {
  renderApp(
    '/projects/p1/requirements?q=초대&class=기능&page=3&size=25&state=초안&release=1&moscow=필수&only=검증 방법 없음&include_discarded=true&sort=-no&area=area-x',
  );
  await screen.findByRole('button', { name: '초대로만 가입한다' });
  expect(screen.getByLabelText('검색어')).toBeEnabled();
  // 작업 사정 안내는 두지 않는다
  expect(screen.queryByText(/준비되지/)).toBeNull();
  const call = seen.findLast(
    (item) =>
      item.call === 'GET /api/v1/projects/p1/requirements' && item.query.get('page') === '3',
  )!;
  expect(Object.fromEntries(call.query)).toEqual({
    page: '3',
    size: '25',
    q: '초대',
    class: '기능',
    state: '초안',
    release: '1',
    moscow: '필수',
    only: '검증 방법 없음',
    include_discarded: 'true',
    // 묶기(처음 값 분류 목차)의 묶음 열이 고른 정렬 앞에 붙는다
    sort: 'req.class,req.group,-no',
    area_id: 'area-x',
  });
  // 이 쪽 첫 묶음이 앞 쪽에서 이어지는지 보려고 앞 쪽도 같은 조건으로 읽는다
  expect(
    seen.some(
      (item) =>
        item.call === 'GET /api/v1/projects/p1/requirements' &&
        item.query.get('page') === '2' &&
        item.query.get('sort') === 'req.class,req.group,-no',
    ),
  ).toBe(true);
  expect(screen.getByRole('button', { name: '검증 방법 없음 7' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^조건 더 보기/ }));
  for (const label of ['분류', '기록 상태', '우선순위', '중요도', '빠진 것만'])
    expect(screen.getByLabelText(label)).toBeEnabled();
  // 우선순위 거르기는 1 · 2 · 3 · 미정으로 닫는다. 두 거르기는 「그 값의 줄이 든 요구」를 찾는다
  const order = screen.getByRole('combobox', { name: '우선순위' });
  expect(
    within(order)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['전부', '1', '2', '3', '미정']);
  expect(order).toHaveAttribute('title', '그 우선순위의 줄이 든 요구');
  expect(screen.getByRole('combobox', { name: '중요도' })).toHaveAttribute(
    'title',
    '그 중요도의 줄이 든 요구',
  );
  fireEvent.click(screen.getByRole('button', { name: '거르기 풀기' }));
  expect(screen.getByLabelText('검색어')).toHaveValue('');
  await waitFor(() =>
    expect(
      Object.fromEntries(
        seen.findLast(
          (item) => item.call === 'GET /api/v1/projects/p1/requirements' && item.query.has('sort'),
        )!.query,
      ),
    ).toEqual({
      page: '1',
      size: '25',
      include_discarded: 'false',
      sort: 'req.class,req.group,no',
    }),
  );
});

test('수용 기준은 누른 요구만 조회하고 열 고르기로 버전을 꺼낸다', async () => {
  renderApp('/projects/p1/requirements');
  const table = await screen.findByRole('table', { name: '요구 표' });
  await within(table).findByRole('button', { name: '초대로만 가입한다' });
  expect(seen.some((item) => item.call === 'GET /api/v1/records/r1')).toBe(false);
  fireEvent.click(within(table).getByRole('button', { name: 'REQ-0001 수용 기준 · 규칙 펴기' }));
  expect(await screen.findByText('초대 코드 없이 가입하면 거부한다')).toBeInTheDocument();
  fireEvent.click(screen.getByText('열 고르기'));
  fireEvent.click(screen.getByRole('checkbox', { name: '버전' }));
  expect(within(table).getByRole('columnheader', { name: '버전' })).toBeInTheDocument();
});

test('기능 영역 편집은 본 버전과 약칭·순서·상태를 보내고 옛 번호는 싣지 않는다', async () => {
  renderApp('/projects/p1/requirements');
  fireEvent.click(await screen.findByRole('button', { name: '기능 영역 편집 — 공통' }));
  const panel = await screen.findByRole('complementary', { name: '기능 영역 편집' });
  type(/^약칭/, 'CO');
  fireEvent.change(within(panel).getByRole('spinbutton'), { target: { value: '2' } });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  await screen.findByText('기능 영역을 저장했습니다');
  expect(bodyOf('PUT /api/v1/records/' + AREA)).toEqual({
    base_version: 1,
    title: '공통',
    field_values: { 'rg.status': '후보', 'rg.abbr': 'CO', 'rg.order': 2 },
  });
});

test('기능 영역은 평면 — 상위 영역 칸 · 작업 사정 글이 없고, 요구 수를 보이며 공통 영역은 이름과 폐기를 막는다', async () => {
  areaStore.push({
    id: 'child',
    no: 'RG-0002',
    title: '아래',
    field_values: { 'rg.no': 'RG-0002', 'rg.status': '후보', 'rg.parent': AREA },
  });
  renderApp('/projects/p1/requirements');
  fireEvent.click(await screen.findByRole('button', { name: '기능 영역 편집 — 공통' }));
  const panel = await screen.findByRole('complementary', { name: '기능 영역 편집' });
  expect(within(panel).queryByText(/상위 영역|범위 밖/)).toBeNull();
  expect(within(panel).queryByRole('combobox', { name: /상위 영역/ })).toBeNull();
  expect(within(panel).getByText(/이 기능 영역의 요구/)).toBeInTheDocument();
  expect(within(panel).getByLabelText('이름')).toHaveAttribute('readonly');
  expect(within(panel).getByRole('radio', { name: '폐기' })).toBeDisabled();
  expect(within(panel).getByRole('radio', { name: '후보' })).toBeChecked();
  fireEvent.change(within(panel).getByLabelText(/^약칭/), { target: { value: '1234' } });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  expect(await within(panel).findByRole('alert')).toHaveTextContent('영문 두세 글자');
  expect(within(panel).getByLabelText(/^약칭/)).toHaveValue('1234');
});

test('409에서 새 버전을 조회해도 적던 값을 바꾸지 않는다', async () => {
  fail['PUT /api/v1/records/r1'] = { status: 409, code: 'version_conflict' };
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '편집' }));
  const panel = await screen.findByRole('complementary', { name: '요구 편집' });
  type('이름', '유지할 값');
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  fireEvent.click(await within(panel).findByRole('button', { name: '새 버전 보기' }));
  expect(await within(panel).findByRole('status')).toHaveTextContent('새 버전 1');
  expect(within(panel).getByLabelText('이름')).toHaveValue('유지할 값');
});

test('설명 · 바깥 링크는 바꾼 것만 보내고 입력 변경 뒤 취소를 거부하면 패널이 남는다', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  try {
    renderApp('/projects/p1/requirements/r1');
    fireEvent.click(await screen.findByRole('button', { name: '편집' }));
    const panel = await screen.findByRole('complementary', { name: '요구 편집' });
    expect(within(panel).getByLabelText(/^바깥 링크/)).toBeEnabled();
    fireEvent.change(within(panel).getByLabelText('이름'), { target: { value: '남길 이름' } });
    fireEvent.change(within(panel).getByLabelText(/^설명/), { target: { value: ' 무엇을 ' } });
    fireEvent.click(within(panel).getByRole('button', { name: '취소' }));
    expect(confirm).toHaveBeenCalled();
    expect(panel).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(bodyOf('PUT /api/v1/records/r1')).toMatchObject({ title: '남길 이름' }),
    );
    expect(bodyOf('PUT /api/v1/records/r1')).not.toHaveProperty('git_link');
    expect(bodyOf('PUT /api/v1/records/r1')).not.toHaveProperty('warn_ack');
    expect(bodyOf('PUT /api/v1/records/r1')).toMatchObject({ description: '무엇을' });
    expect(bodyOf('PUT /api/v1/records/r1').field_values).toMatchObject({ 'rqa.area': [] });
    // 아키텍처 대상을 건드리지 않았으면 보내지 않는다 — 서버가 앞 값을 지킨다
    expect(bodyOf('PUT /api/v1/records/r1').field_values).not.toHaveProperty('req.driver');
  } finally {
    confirm.mockRestore();
  }
});

test('수용 기준 문장 편집은 줄 ID와 검증 방법·중요도·우선순위를 보존한다', async () => {
  (store[0].field_values.aci_lines as Array<Record<string, unknown>>)[0].verify_methods = [
    'inspection',
  ];
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('tab', { name: /^수용 기준(?: \d+)?$/ }));
  const table = await screen.findByRole('table', { name: /^수용 기준(?: \d+)?$/ });
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 편집' }));
  type('수용 기준 1 내용', '바뀐 수용 기준');
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 저장' }));
  await waitFor(() => expect(within(table).getByText('바뀐 수용 기준')).toBeInTheDocument());
  expect(
    (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>).aci_lines,
  ).toEqual([
    expect.objectContaining({
      line_id: 1,
      verify_methods: ['inspection'],
      'aci.moscow': '필수',
      'aci.release': 1,
    }),
  ]);
});

test('줄의 우선순위는 줄 안에서 1 · 2 · 3 가운데 고른다 — 「미정」은 고를 거리에 없다', async () => {
  renderApp('/projects/p1/requirements/r1?tab=criteria');
  const table = await screen.findByRole('table', { name: /^수용 기준(?: \d+)?$/ });
  const sent = () =>
    (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>).aci_lines as Array<
      Record<string, unknown>
    >;
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 편집' }));
  const select = within(table).getByRole('combobox', { name: '수용 기준 1 우선순위' });
  expect(select).toHaveValue('1');
  expect(within(select).queryByRole('option', { name: '미정' })).toBeNull();
  fireEvent.change(select, { target: { value: '3' } });
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 저장' }));
  await waitFor(() => expect(sent()[0]).toMatchObject({ line_id: 1, 'aci.release': 3 }));
  await waitFor(() => expect(within(table).queryByRole('button', { name: '취소' })).toBeNull());
});

test('우선순위를 비운 줄은 「미정」으로 보이고, 편집해 저장하려면 골라야 한다', async () => {
  const stored = (store[0].field_values.aci_lines as Array<Record<string, unknown>>)[0];
  delete stored['aci.release'];
  // 검증 방법이 빈 칸도 「미정」이라 채워 두고 우선순위 칸만 본다
  stored.verify_methods = ['시험'];
  renderApp('/projects/p1/requirements/r1?tab=criteria');
  const table = await screen.findByRole('table', { name: /^수용 기준(?: \d+)?$/ });
  expect(within(table).getByText('미정')).toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 편집' }));
  const select = within(table).getByRole('combobox', { name: '수용 기준 1 우선순위' });
  expect(select).toHaveValue('');
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 저장' }));
  expect(await within(table).findByText('우선순위를 고르세요')).toBeInTheDocument();
  fireEvent.change(select, { target: { value: '2' } });
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 저장' }));
  await waitFor(() =>
    expect(
      (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>).aci_lines,
    ).toEqual([expect.objectContaining({ line_id: 1, 'aci.release': 2 })]),
  );
});

test('검증 방법은 줄 안에서 고르고 줄 빼기는 표 아래에서 한 번 확인한다', async () => {
  renderApp('/projects/p1/requirements/r1?tab=criteria');
  const table = await screen.findByRole('table', { name: /^수용 기준(?: \d+)?$/ });
  // 줄 동작은 아이콘 단추 — 낱말은 읽어 주는 이름과 올렸을 때의 글로 남는다
  const edit = within(table).getByRole('button', { name: '수용 기준 1 편집' });
  expect(edit).toHaveAttribute('title', '수용 기준 1 편집');
  expect(edit).toHaveTextContent('');
  fireEvent.click(edit);
  fireEvent.click(within(table).getByRole('checkbox', { name: '분석' }));
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 저장' }));
  await waitFor(() =>
    expect(
      (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>).aci_lines,
    ).toEqual([expect.objectContaining({ line_id: 1, verify_methods: ['분석'] })]),
  );
  // 저장하면 편집 상태가 풀린다 — 취소 단추가 사라진다
  await waitFor(() => expect(within(table).queryByRole('button', { name: '취소' })).toBeNull());

  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 줄 빼기' }));
  const confirm = screen.getByRole('group', { name: '줄 빼기 확인' });
  expect(
    within(confirm).getByText('수용 기준 1 줄을 뺀 새 버전을 저장합니다 — 지난 버전에는 남습니다'),
  ).toBeInTheDocument();
  fireEvent.click(within(confirm).getByRole('button', { name: '빼고 저장' }));
  await waitFor(() =>
    expect(
      (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>).aci_lines,
    ).toEqual([]),
  );
});

test('업무 규칙은 수용 기준과 나눠 보이고 같은 기록의 새 줄로 저장한다', async () => {
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('tab', { name: /^수용 기준(?: \d+)?$/ }));
  fireEvent.click(screen.getByRole('button', { name: '업무 규칙 더하기' }));
  type('새 업무 규칙 줄', '회원은 초대로만 가입한다');
  // 업무 규칙에는 검증 방법 칸이 없다
  expect(screen.queryByRole('checkbox', { name: '시험' })).toBeNull();
  // 업무 규칙 줄에는 중요도 칸이 없고, 우선순위는 골라야 저장된다
  expect(screen.queryByRole('combobox', { name: '중요도' })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: '우선순위' }), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: '업무 규칙 저장' }));
  expect(
    await within(screen.getByRole('table', { name: '업무 규칙' })).findByText(
      '회원은 초대로만 가입한다',
    ),
  ).toBeInTheDocument();
  expect(
    (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>).aci_lines,
  ).toEqual([
    expect.objectContaining({ line_id: 1 }),
    expect.objectContaining({ 'aci.line_kind': '업무 규칙' }),
  ]);
});

test('목록의 제자리 편집은 딸린 줄 전체를 읽고 내가 본 버전으로 문장만 바꾼다', async () => {
  renderApp('/projects/p1/requirements');
  // 칸을 두 번 누르면 그 칸만 입력으로 바뀐다
  const name = await screen.findByRole('button', { name: '초대로만 가입한다' });
  fireEvent.doubleClick(name.parentElement!);
  const form = await screen.findByRole('form', { name: '이름 제자리 편집' });
  fireEvent.change(within(form).getByLabelText('이름'), {
    target: { value: '제자리에서 고친 이름' },
  });
  await waitFor(() => expect(within(form).getByRole('button', { name: '저장' })).toBeEnabled());
  fireEvent.click(within(form).getByRole('button', { name: '저장' }));
  expect(await screen.findByRole('button', { name: '제자리에서 고친 이름' })).toBeInTheDocument();
  expect(bodyOf('PUT /api/v1/records/r1')).toMatchObject({
    base_version: 1,
    title: '제자리에서 고친 이름',
    field_values: { 'req.order': 3, aci_lines: [expect.objectContaining({ line_id: 1 })] },
  });
});

test('목록보다 새 버전을 읽으면 제자리 편집은 자동으로 덮어쓰지 않는다', async () => {
  renderApp('/projects/p1/requirements');
  const name = await screen.findByRole('button', { name: '초대로만 가입한다' });
  store[0].version = 2;
  fireEvent.doubleClick(name.parentElement!);
  const form = await screen.findByRole('form', { name: '이름 제자리 편집' });
  expect(await within(form).findByRole('alert')).toHaveTextContent('다른 사람이 먼저 고쳤습니다');
  expect(within(form).getByRole('button', { name: '저장' })).toBeDisabled();
  expect(seen.some((item) => item.call === 'PUT /api/v1/records/r1')).toBe(false);
});

test('요구 편집의 원천 JSON Pointer 오류는 분류와 기능 영역 칸에 붙고 입력은 남는다', async () => {
  fail['PUT /api/v1/records/r1'] = {
    status: 422,
    code: 'value_check_failed',
    errors: [
      { field: '/field_values/req.class', message: '분류를 확인해 주세요' },
      { field: '/field_values/req.group', message: '기능 영역을 확인해 주세요' },
    ],
  };
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '편집' }));
  const panel = screen.getByRole('complementary', { name: '요구 편집' });
  fireEvent.change(within(panel).getByLabelText('이름'), { target: { value: '고친 요구' } });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  await within(panel).findByText('분류를 확인해 주세요');
  expect(within(panel).getByLabelText('분류')).toHaveAttribute('aria-invalid', 'true');
  expect(within(panel).getByLabelText('기능 영역')).toHaveAttribute('aria-invalid', 'true');
  expect(within(panel).getByLabelText('이름')).toHaveValue('고친 요구');
});

test('수용 기준 배열의 0번 칸 오류는 편집 중인 문장 입력에 붙는다', async () => {
  fail['PUT /api/v1/records/r1'] = {
    status: 422,
    code: 'value_check_failed',
    errors: [
      { field: '/field_values/aci_lines/0/aci.text', message: '수용 기준 문장을 확인해 주세요' },
    ],
  };
  renderApp('/projects/p1/requirements/r1?tab=criteria');
  const table = await screen.findByRole('table', { name: /^수용 기준(?: \d+)?$/ });
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 편집' }));
  type('수용 기준 1 내용', '고친 수용 기준');
  fireEvent.click(within(table).getByRole('button', { name: '수용 기준 1 저장' }));
  expect(await screen.findByText('수용 기준 문장을 확인해 주세요')).toBeInTheDocument();
  expect(screen.getByLabelText('수용 기준 1 내용')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('수용 기준 1 내용')).toHaveValue('고친 수용 기준');
});

test('기능 영역 선택지가 늦게 도착해도 새 요구의 초기 선택과 적던 이름을 지킨다', async () => {
  let release: (() => void) | undefined;
  client.defaults.adapter = (config) => {
    const url = new URL(config.url ?? '', 'http://localhost');
    if (
      url.pathname === '/api/v1/projects/p1/requirement-areas' &&
      url.searchParams.get('use') === 'select'
    )
      return new Promise((resolve) => {
        release = () => {
          void Promise.resolve(adapter(config)).then(resolve);
        };
      });
    return adapter(config);
  };
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RequirementEditor
        projectId="p1"
        editing={null}
        initialAreaId={AREA}
        onClose={() => {}}
        onSaved={() => {}}
      />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText('이름'), { target: { value: '적던 이름' } });
  await waitFor(() => expect(release).toBeDefined());
  release!();
  await waitFor(() => expect(screen.getByLabelText('기능 영역')).toHaveValue(AREA));
  expect(screen.getByLabelText('이름')).toHaveValue('적던 이름');
});

test('지난 버전을 고르면 그 버전을 읽기 전용으로 보이고 지금 버전으로 돌아간다', async () => {
  store[0].version = 3;
  renderApp('/projects/p1/requirements/r1');
  fireEvent.change(await screen.findByLabelText('볼 버전'), { target: { value: '2' } });
  expect(await screen.findByText('버전 2을 보는 중 — 읽기 전용입니다')).toBeInTheDocument();
  expect(seen.some((item) => item.query.get('version') === '2')).toBe(true);
  expect(screen.queryByRole('button', { name: '편집' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '지금 버전으로' }));
  expect(await screen.findByRole('button', { name: '편집' })).toBeInTheDocument();
});

test('결재 요청 — 쓰기 권한이 있으면 초안 머리에 단추가 있고, 올리면 「결재 요청됨 · 올린 사람 · 때」로 바뀐다', async () => {
  permitted = ['P-REQ'];
  renderApp('/projects/p1/requirements/r1');

  const button = await screen.findByRole('button', { name: '결재 요청' });
  fireEvent.click(button);
  expect(await screen.findByText(/결재를 요청했습니다/)).toBeInTheDocument();
  expect(bodyOf('POST /api/v1/records/r1/approval-requests')).toEqual({ target_version: 1 });
  expect(
    seen.find((item) => item.call === 'POST /api/v1/records/r1/approval-requests'),
  ).toBeDefined();
  expect(await screen.findByText(/^결재 요청됨 · 나민기\(나\) · /)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '결재 요청' })).toBeNull();
});

test('결재 요청 — 올린 사람은 승인 권한이 없어도 새로 열면 「결재 요청됨」을 보고 단추가 없다', async () => {
  permitted = ['P-REQ'];
  approvalRequests = [
    {
      id: 'apr-3',
      project_id: 'p1',
      target_id: 'r1',
      target_kind: '요구',
      target_no: 'REQ-0001',
      target_title: '초대로만 가입한다',
      target_version: 1,
      requester_id: 'acc-me',
      at: '2026-12-01T01:00:00Z',
      status: '열림',
    },
  ];
  renderApp('/projects/p1/requirements/r1');
  expect(await screen.findByText(/^결재 요청됨 · 나민기\(나\) · /)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '결재 요청' })).toBeNull();
  // 결재할 일(승인 권한자의 목록)은 읽지 않는다
  expect(seen.some((item) => item.call === 'GET /api/v1/projects/p1/approval-requests')).toBe(
    false,
  );
});

test('결재 요청 — 쓰기 권한이 없거나 승인본이면 단추가 없다', async () => {
  permitted = ['P-VIEW-CONTENT'];
  renderApp('/projects/p1/requirements/r1');
  await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' });
  await waitFor(() =>
    expect(seen.some((item) => item.call === 'GET /api/v1/me/permissions')).toBe(true),
  );
  expect(screen.queryByRole('button', { name: '결재 요청' })).toBeNull();
});

test('결재할 일 — 목록 위 띠를 누르면 옆 패널, 줄을 누르면 그 요청으로 승인을 연다', async () => {
  approvalRequests = [
    {
      id: 'apr-9',
      project_id: 'p1',
      target_id: 'r1',
      target_kind: '요구',
      target_no: 'REQ-0001',
      target_title: '초대로만 가입한다',
      target_version: 1,
      requester_id: 'acc-2',
      at: '2026-12-01T01:00:00Z',
      status: '열림',
    },
  ];
  stubPasskey(() => Promise.resolve(assertion));
  renderApp('/projects/p1/requirements');

  fireEvent.click(await screen.findByRole('button', { name: '결재할 일 1' }));
  const panel = await screen.findByRole('complementary', { name: '결재할 일' });
  const table = within(panel).getByRole('table', { name: '결재할 일 표' });
  expect(await within(table).findByText('김결재')).toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: 'REQ-0001 초대로만 가입한다' }));

  expect(await screen.findByText(/결재 요청에서 열었습니다 — 김결재/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '승인' }));
  await screen.findByText(/승인했습니다/);
  expect(bodyOf('POST /api/v1/approval-challenges')).toMatchObject({
    target_kind: '요구',
    target_id: 'r1',
    target_version: 1,
    approval_request_id: 'apr-9',
  });
});

test('결재 요청 — 같은 버전에 내가 이미 올렸다고 서버가 답하면 단추를 거두고 안내한다', async () => {
  permitted = ['P-REQ'];
  fail['POST /api/v1/records/r1/approval-requests'] = {
    status: 422,
    errors: [{ field: '/target_version', message: '이미 결재를 요청한 버전입니다' }],
  };
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '결재 요청' }));
  expect(await screen.findByText(/이 버전은 이미 결재를 요청했습니다/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '결재 요청' })).toBeNull();
});

test('결재할 일 — 기능 영역 요청 줄을 누르면 기능 영역 편집이 열리고 그 요청으로 승인한다', async () => {
  permitted = ['P-REQ', 'P-BASELINE-CHANGE'];
  approvalRequests = [
    {
      id: 'apr-7',
      project_id: 'p1',
      target_id: AREA,
      target_kind: '요구사항 문서',
      target_no: 'RG-0001',
      target_title: '공통',
      target_version: 1,
      requester_id: 'acc-2',
      at: '2026-12-01T01:00:00Z',
      status: '열림',
    },
  ];
  stubPasskey(() => Promise.resolve(assertion));
  renderApp('/projects/p1/requirements');

  fireEvent.click(await screen.findByRole('button', { name: '결재할 일 1' }));
  const todo = await screen.findByRole('complementary', { name: '결재할 일' });
  fireEvent.click(await within(todo).findByRole('button', { name: 'RG-0001 공통' }));

  const panel = await screen.findByRole('complementary', { name: '기능 영역 편집' });
  expect(await within(panel).findByText(/결재 요청에서 열었습니다 — 김결재/)).toBeInTheDocument();
  fireEvent.click(within(panel).getByRole('button', { name: '승인' }));
  expect(
    await within(panel).findByText(/승인했습니다 — 버전 1이 승인본입니다/),
  ).toBeInTheDocument();
  expect(bodyOf('POST /api/v1/approval-challenges')).toMatchObject({
    target_kind: '기록(종류 무관)',
    target_id: AREA,
    target_version: 1,
    approval_request_id: 'apr-7',
  });
  expect(within(panel).queryByRole('button', { name: '승인' })).toBeNull();
  // 승인은 기능 영역 저장을 일으키지 않는다
  expect(seen.some((item) => item.call === `PUT /api/v1/records/${AREA}`)).toBe(false);
});

test('요구 표 — 중요도(계산) · 담당(물려받음 표시) 열, 상위 요구는 열 고르기, 찾으면 찾은 곳', async () => {
  store[0].assignee = { member_id: 'm-2', source_record_id: AREA, inherited: true };
  store.push({
    id: 'r2',
    no: 'REQ-0002',
    title: '초대 코드는 한 번만 쓴다',
    version: 1,
    shown: '초안',
    parentId: 'r1',
    field_values: { 'req.class': '기능', 'req.status': '후보', 'req.group': AREA },
  });
  renderApp('/projects/p1/requirements');

  const table = await screen.findByRole('table', { name: '요구 표' });
  const first = (await within(table).findByRole('button', { name: '초대로만 가입한다' })).closest(
    'tr',
  )!;
  expect(within(first).getByText('필수')).toHaveAttribute(
    'title',
    expect.stringContaining('수용 기준 줄 가운데 가장 높은 값'),
  );
  expect(await within(first).findByText('김결재 · 물려받음')).toBeInTheDocument();
  const second = within(table)
    .getByRole('button', { name: '초대 코드는 한 번만 쓴다' })
    .closest('tr')!;
  expect(within(second).getByText('담당 없음')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('checkbox', { name: '상위 요구' }));
  expect(
    within(second).getByRole('link', { name: 'REQ-0001 초대로만 가입한다' }),
  ).toBeInTheDocument();
  expect(within(first).getByText('없음')).toBeInTheDocument();

  type('검색어', '초대');
  expect(await screen.findAllByText('찾은 곳: 이름 · 수용 기준 줄 1')).not.toHaveLength(0);
});

test('요구 표 거르기 — 적용 분야와 상위 요구를 조건으로 보낸다', async () => {
  renderApp('/projects/p1/requirements');
  await screen.findByRole('table', { name: '요구 표' });
  fireEvent.click(screen.getByRole('button', { name: /^조건 더 보기/ }));

  fireEvent.change(screen.getByLabelText('적용 분야'), { target: { value: '보안' } });
  await waitFor(() =>
    expect(
      seen.some(
        (item) =>
          item.call === 'GET /api/v1/projects/p1/requirements' &&
          item.query.getAll('rqa_area').includes('보안'),
      ),
    ).toBe(true),
  );
  const parent = screen.getByLabelText('상위 요구', { selector: 'select' });
  await within(parent).findByRole('option', { name: 'REQ-0001 초대로만 가입한다' });
  fireEvent.change(parent, { target: { value: 'r1' } });
  await waitFor(() =>
    expect(
      seen.some(
        (item) =>
          item.call === 'GET /api/v1/projects/p1/requirements' &&
          item.query.get('parent_id') === 'r1',
      ),
    ).toBe(true),
  );
  expect(screen.getByRole('button', { name: '조건 더 보기 (2)' })).toBeInTheDocument();
});

test('상위 · 하위 요구 — 상위 한 줄과 하위 표, 하위 요구를 만들면 상위 링크까지 잇고 그 요구로 간다', async () => {
  permitted = ['P-REQ'];
  store.push({
    id: 'r2',
    no: 'REQ-0002',
    title: '초대 코드는 한 번만 쓴다',
    version: 1,
    shown: '초안',
    parentId: 'r1',
    field_values: { 'req.class': '기능', 'req.status': '후보', 'req.group': AREA },
  });
  areaStore.push({
    id: 'area-2',
    no: 'RG-0002',
    title: '회원 관리',
    field_values: { 'rg.status': '후보' },
  });
  store[0].field_values['req.group'] = 'area-2';
  renderApp('/projects/p1/requirements/r1');

  // 상위 · 하위 요구는 본문 탭의 오른쪽 카드(좁으면 본문 아래)
  const family = await screen.findByRole('region', { name: '상위 · 하위 요구' });
  expect(await within(family).findByText('없음 — 맨 위 요구')).toBeInTheDocument();
  const children = within(family).getByRole('table', { name: '하위 요구 표' });
  expect(await within(children).findByRole('link', { name: 'REQ-0002' })).toBeInTheDocument();
  expect(
    within(family).getByText('상위 요구는 추적 링크 탭에서 잇고 끊습니다'),
  ).toBeInTheDocument();

  // 하위 요구 만들기는 머리 단추
  fireEvent.click(screen.getByRole('button', { name: '하위 요구 만들기' }));
  const panel = await screen.findByRole('complementary', { name: '요구 만들기' });
  expect(within(panel).getByText('REQ-0001 초대로만 가입한다')).toBeInTheDocument();
  await waitFor(() =>
    expect(within(panel).getByLabelText('기능 영역', { exact: true })).toHaveValue('area-2'),
  );
  fireEvent.change(within(panel).getByLabelText('이름'), {
    target: { value: '초대는 7일 뒤 끝난다' },
  });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));

  expect(
    await screen.findByRole('heading', { name: 'REQ-0003 초대는 7일 뒤 끝난다' }),
  ).toBeInTheDocument();
  expect(bodyOf('POST /api/v1/trace-links')).toEqual({
    from_id: 'r3',
    from_ver: 1,
    to_id: 'r1',
    to_ver: 1,
    kind: '상위',
  });
  const own = await screen.findByRole('region', { name: '상위 · 하위 요구' });
  expect(
    await within(own).findByRole('link', { name: 'REQ-0001 초대로만 가입한다' }),
  ).toBeInTheDocument();
});

test('하위 요구 — 상위 링크 잇기만 실패하면 다시 저장할 때 요구를 또 만들지 않는다', async () => {
  permitted = ['P-REQ'];
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '하위 요구 만들기' }));
  const panel = await screen.findByRole('complementary', { name: '요구 만들기' });
  fireEvent.change(within(panel).getByLabelText('이름'), {
    target: { value: '초대는 7일 뒤 끝난다' },
  });
  await waitFor(() =>
    expect(within(panel).getByLabelText('기능 영역', { exact: true })).toHaveValue(AREA),
  );
  fail['POST /api/v1/trace-links'] = { status: 422 };
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  expect(await within(panel).findByText(/상위 요구를 잇지 못했습니다/)).toBeInTheDocument();
  delete fail['POST /api/v1/trace-links'];
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  expect(
    await screen.findByRole('heading', { name: 'REQ-0002 초대는 7일 뒤 끝난다' }),
  ).toBeInTheDocument();
  expect(
    seen.filter(
      (item) => item.call === 'POST /api/v1/projects/p1/records' && item.body.kind === '요구',
    ),
  ).toHaveLength(1);
});

test('기능 영역 편집 — 담당 칸(요구 상세와 같은 부품)과 [결재 요청]', async () => {
  permitted = ['P-REQ', 'P-ASSIGN'];
  renderApp('/projects/p1/requirements');
  fireEvent.click(await screen.findByRole('button', { name: '기능 영역 편집 — 공통' }));
  const panel = await screen.findByRole('complementary', { name: '기능 영역 편집' });
  expect(await within(panel).findByText('김결재')).toBeInTheDocument();
  expect(await within(panel).findByRole('button', { name: '담당 정하기' })).toBeInTheDocument();
  fireEvent.click(await within(panel).findByRole('button', { name: '결재 요청' }));
  expect(await within(panel).findByText(/결재를 요청했습니다/)).toBeInTheDocument();
  expect(bodyOf(`POST /api/v1/records/${AREA}/approval-requests`)).toEqual({ target_version: 1 });
  // 패널 안의 단추는 기능 영역 저장을 일으키지 않는다
  expect(seen.some((item) => item.call === `PUT /api/v1/records/${AREA}`)).toBe(false);
});

test('아키텍처 대상 — 건드리지 않으면 고치기에 싣지 않고, 바꾸면 그 값을 싣는다', async () => {
  store[0].field_values['req.driver'] = true;
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '편집' }));
  let panel = await screen.findByRole('complementary', { name: '요구 편집' });
  fireEvent.change(within(panel).getByLabelText('이름'), { target: { value: '이름만 고친다' } });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  await waitFor(() =>
    expect(bodyOf('PUT /api/v1/records/r1')).toMatchObject({ title: '이름만 고친다' }),
  );
  expect(bodyOf('PUT /api/v1/records/r1').field_values).not.toHaveProperty('req.driver');

  fireEvent.click(await screen.findByRole('button', { name: '편집' }));
  panel = await screen.findByRole('complementary', { name: '요구 편집' });
  fireEvent.click(within(panel).getByLabelText(/아키텍처 대상/));
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  await waitFor(() =>
    expect(bodyOf('PUT /api/v1/records/r1').field_values).toMatchObject({ 'req.driver': false }),
  );
});

test('수용 기준 줄 더하기는 아키텍처 대상을 싣지 않는다', () => {
  expect(
    toFieldValues(
      { title: 'x', kind: '기능', areaId: AREA, status: '후보', solution: '', memo: '' },
      { 'req.driver': true, 'req.order': 2 },
    ),
  ).not.toHaveProperty('req.driver');
});

test('상세를 열면 추적 링크 탭과 결재할 일은 읽지 않고, 그 기록의 열린 결재 요청만 읽는다', async () => {
  permitted = ['P-VIEW-CONTENT'];
  renderApp('/projects/p1/requirements/r1');
  await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' });
  await waitFor(() =>
    expect(seen.some((item) => item.call === 'GET /api/v1/me/permissions')).toBe(true),
  );
  // 상위 · 하위 카드가 본문 오른쪽에 있어 상위 링크와 하위 요구는 읽는다 — 들어오는 링크(추적 링크 탭)는 읽지 않는다
  expect(seen.some((item) => item.query.get('direction') === 'in')).toBe(false);
  expect(seen.some((item) => item.call === 'GET /api/v1/projects/p1/approval-requests')).toBe(
    false,
  );
  await waitFor(() =>
    expect(seen.some((item) => item.call === 'GET /api/v1/records/r1/approval-requests')).toBe(
      true,
    ),
  );
  // 쓰기 권한이 없으면 하위 요구 만들기 단추가 없다
  expect(screen.queryByRole('button', { name: '하위 요구 만들기' })).toBeNull();
});

test('요구 상세 › 이력 › 재확인 — 머리가 이미 읽은 열린 재확인이 있어도 줄을 그리고 닫힌 것을 묻는다', async () => {
  store.push({
    id: 'r2',
    no: 'REQ-0002',
    title: '상위',
    version: 3,
    shown: '승인',
    field_values: { 'req.class': '기능', 'req.status': '후보', 'req.group': AREA },
  });
  renderApp('/projects/p1/requirements/r1');
  expect(await screen.findByRole('link', { name: '열린 재확인 1' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: '추적 링크' }));
  await screen.findByText('이어진 기록이 없습니다');
  fireEvent.click(screen.getByRole('tab', { name: '이력' }));
  fireEvent.click(await screen.findByRole('tab', { name: /^재확인/ }));
  const table = await screen.findByRole('table', { name: '이 기록의 재확인 대상' });
  expect(
    await within(table).findByRole('link', { name: 'REQ-0002 상위' }, { timeout: 3000 }),
  ).toBeInTheDocument();
  await waitFor(() => expect(seen.some((item) => item.query.has('close'))).toBe(true));
});

test('줄 끝 [편집] 하나로 편집 패널을 열고, 옆 패널이 열리면 담당 열을 접는다', async () => {
  renderApp('/projects/p1/requirements');
  const table = await screen.findByRole('table', { name: '요구 표' });
  await within(table).findByRole('button', { name: '초대로만 가입한다' });
  expect(within(table).getByRole('columnheader', { name: '담당' })).toBeInTheDocument();
  expect(within(table).getAllByRole('button', { name: /^편집 — REQ-0001$/ })).toHaveLength(1);
  fireEvent.click(within(table).getByRole('button', { name: '편집 — REQ-0001' }));
  expect(await screen.findByRole('complementary', { name: '요구 편집' })).toBeInTheDocument();
  expect(within(table).queryByRole('columnheader', { name: '담당' })).toBeNull();
  expect(within(table).getByRole('columnheader', { name: '상태' })).toBeInTheDocument();
});

test('상세 머리 — 제목 옆 분류 · 요구 상태 칩과 요약(기능 영역 · 수용 기준 · 열린 변경 요청)', async () => {
  permitted = ['P-REQ'];
  renderApp('/projects/p1/requirements/r1');
  await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' });
  const head = document.querySelector('[data-design-id="PG-REQ-03:status"]')!;
  expect(head).toHaveTextContent('후보');
  expect(document.querySelector('[data-design-id="PG-REQ-03:kindb"]')).toHaveTextContent('기능');
  expect(document.querySelector('[data-design-id="PG-REQ-03:n-ac"]')).toHaveTextContent(
    /수용 기준 요약\s*\d+ · 검증 방법 없음 \d+/,
  );
  expect(await screen.findByRole('link', { name: '열린 변경 요청 0' })).toBeInTheDocument();
  // 승인된 적 없는 초안 — 「초안 버리기」(휴지통으로), 범위에서 빼기는 없다
  expect(screen.getByRole('button', { name: '초안 버리기' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '범위에서 빼기' })).toBeNull();
  expect(screen.getByRole('button', { name: '하위 요구 만들기' })).toBeInTheDocument();
});

test('범위에서 빼기 — 승인된 적 있는 초안은 그 자리에서 한 번 확인하고 같은 휴지통 연산을 부른다', async () => {
  permitted = ['P-REQ'];
  store[0].approvedVersion = 1;
  store[0].version = 2;
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '범위에서 빼기' }));
  const confirm = screen.getByRole('group', { name: '범위에서 빼기 확인' });
  fireEvent.click(within(confirm).getByRole('button', { name: '범위에서 빼기' }));
  await waitFor(() =>
    expect(seen.some((item) => item.call === 'POST /api/v1/records/r1/delete')).toBe(true),
  );
  expect(screen.queryByRole('button', { name: '초안 버리기' })).toBeNull();
});

test('범위에서 빼기 — 승인본은 상태를 폐기로 채운 변경 요청 패널을 연다', async () => {
  permitted = ['P-REQ'];
  store[0].shown = '승인';
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '범위에서 빼기' }));
  const panel = await screen.findByRole('complementary', { name: /변경 요청/ });
  expect(within(panel).getByText(/범위에서 빼는 변경 요청입니다/)).toBeInTheDocument();
  expect(within(panel).getByLabelText('상태', { exact: true })).toHaveValue('폐기');
});

test('복원 — 범위에서 뺀 초안은 확인 없이 같은 복원 연산을 부른다', async () => {
  permitted = ['P-REQ'];
  store[0].approvedVersion = 1;
  store[0].version = 2;
  store[0].field_values['req.status'] = '폐기';
  renderApp('/projects/p1/requirements/r1');
  fireEvent.click(await screen.findByRole('button', { name: '복원' }));
  await waitFor(() =>
    expect(seen.some((item) => item.call === 'POST /api/v1/records/r1/restore')).toBe(true),
  );
});

test('수용 기준 탭 — 줄을 가르는 법 안내와 검증 방법 · 빠진 것만 거르기(화면 안에서)', async () => {
  renderApp('/projects/p1/requirements/r1?tab=criteria');
  expect(await screen.findByText('초대 코드 없이 가입하면 거부한다')).toBeInTheDocument();
  expect(screen.getByText(/수용 기준은 이 요구가 끝났는지 가르는 조건/)).toBeInTheDocument();
  const before = seen.length;
  fireEvent.change(screen.getByLabelText('검증 방법'), { target: { value: '시연' } });
  expect(screen.queryByText('초대 코드 없이 가입하면 거부한다')).toBeNull();
  fireEvent.change(screen.getByLabelText('검증 방법'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('checkbox', { name: '검증 방법이 없는 줄만' }));
  expect(screen.getByText('초대 코드 없이 가입하면 거부한다')).toBeInTheDocument();
  expect(seen.slice(before).some((item) => item.call.startsWith('GET /api/v1/records/r1'))).toBe(
    false,
  );
});

test('새 요구에서 상위 요구를 고르면 저장한 뒤 하위 요구 만들기와 같은 상위 링크를 잇는다', async () => {
  renderApp('/projects/p1/requirements?panel=new-requirement');
  const panel = await screen.findByRole('complementary', { name: '요구 만들기' });
  expect(within(panel).getByRole('radiogroup', { name: '분류' })).toBeInTheDocument();
  fireEvent.change(within(panel).getByLabelText('이름'), {
    target: { value: '초대 링크는 한 번' },
  });
  await within(panel).findByRole('option', { name: 'REQ-0001 초대로만 가입한다' });
  fireEvent.change(within(panel).getByLabelText('상위 요구'), { target: { value: 'r1' } });
  await within(panel).findByRole('option', { name: '공통' });
  fireEvent.change(within(panel).getByLabelText('기능 영역'), { target: { value: AREA } });
  fireEvent.click(within(panel).getByRole('button', { name: '저장' }));
  await waitFor(() =>
    expect(bodyOf('POST /api/v1/trace-links')).toMatchObject({ to_id: 'r1', kind: '상위' }),
  );
});

test('분류 목차 — 영역마다 요구 수, 목차 안 찾기, 기능 묶음 옆 ＋로 기능 영역을 더한다', async () => {
  areaStore.push({
    id: 'area-2',
    no: 'RG-0002',
    title: '회원 관리',
    field_values: { 'rg.status': '후보' },
  });
  renderApp('/projects/p1/requirements');
  const toc = await screen.findByRole('region', { name: '기능 영역 목차' });
  expect(await within(toc).findByRole('button', { name: '회원 관리' })).toBeInTheDocument();
  fireEvent.change(within(toc).getByLabelText('목차 찾기'), { target: { value: '회원' } });
  expect(within(toc).queryByRole('button', { name: /^공통$/ })).toBeNull();
  fireEvent.click(within(toc).getByRole('button', { name: '기능 영역 추가' }));
  expect(
    await screen.findByRole('complementary', { name: '기능 영역 만들기' }),
  ).toBeInTheDocument();
});

test('묶기 — 처음은 분류 목차(기능은 기능 영역마다 · 비기능은 한 묶음), 머리를 누르면 접고 모두 접기로 한꺼번에', async () => {
  store.push({
    id: 'r2',
    no: 'REQ-0002',
    title: '응답은 2초 안에 온다',
    version: 1,
    shown: '초안',
    field_values: {
      'req.class': '비기능',
      'req.status': '후보',
      'req.group': AREA,
      'req.order': 1,
    },
  });
  renderApp('/projects/p1/requirements');
  const table = await screen.findByRole('table', { name: '요구 표' });
  const common = await within(table).findByRole('button', { name: /공통/ });
  const nonFunctional = within(table).getByRole('button', { name: /비기능/ });
  expect(common).toHaveAttribute('aria-expanded', 'true');
  expect(nonFunctional).toHaveAttribute('aria-expanded', 'true');
  // 묶음 수는 목록 조건에 그 묶음의 거르기를 더해 센다
  await waitFor(() =>
    expect(
      seen.some(
        (item) =>
          item.call === 'GET /api/v1/projects/p1/requirements' &&
          item.query.get('class') === '기능' &&
          item.query.get('area_id') === AREA,
      ),
    ).toBe(true),
  );
  fireEvent.click(common);
  expect(common).toHaveAttribute('aria-expanded', 'false');
  expect(within(table).queryByRole('button', { name: '초대로만 가입한다' })).toBeNull();
  expect(within(table).getByRole('button', { name: '응답은 2초 안에 온다' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '모두 접기' }));
  expect(within(table).queryByRole('button', { name: '응답은 2초 안에 온다' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '모두 펴기' }));
  expect(within(table).getByRole('button', { name: '초대로만 가입한다' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('묶기'), { target: { value: 'class' } });
  await waitFor(() =>
    expect(
      seen
        .filter((item) => item.call === 'GET /api/v1/projects/p1/requirements')
        .some((item) => item.query.get('sort') === 'req.class,no'),
    ).toBe(true),
  );
  expect(await within(table).findByRole('button', { name: /^기능 \d/ })).toBeInTheDocument();
});

test('빠른 줄 — 이름 · 분류 · 기능 영역만 넣고 더하면 후보 요구가 생기고 이름 칸이 비어 초점이 돌아온다', async () => {
  renderApp('/projects/p1/requirements');
  await screen.findByRole('button', { name: '초대로만 가입한다' });
  const toggle = screen.getByRole('button', { name: /빠른 줄 더하기/ });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const form = screen.getByRole('form', { name: '빠른 줄 더하기' });
  const name = within(form).getByLabelText('새 요구 이름');
  expect(name).toHaveFocus();
  // 기능 영역은 목차에서 고른 영역이 없으면 공통이 처음 값
  await waitFor(() => expect(within(form).getByLabelText('새 요구 기능 영역')).toHaveValue(AREA));
  fireEvent.change(name, { target: { value: '비밀번호를 다시 정한다' } });
  // 분류를 고르지 않으면 「미정」 — 이름과 기능 영역만 있으면 더할 수 있다
  expect(within(form).getByLabelText('새 요구 분류')).toHaveDisplayValue('미정');
  fireEvent.submit(form);
  expect(await within(form).findByText('더했습니다')).toBeInTheDocument();
  expect(bodyOf('POST /api/v1/projects/p1/records').field_values).not.toHaveProperty(['req.class']);
  fireEvent.change(name, { target: { value: '비밀번호를 다시 정한다' } });
  fireEvent.change(within(form).getByLabelText('새 요구 분류'), { target: { value: '기능' } });
  fireEvent.submit(form);
  expect(await within(form).findByText('더했습니다')).toBeInTheDocument();
  const body = bodyOf('POST /api/v1/projects/p1/records');
  expect(body.title).toBe('비밀번호를 다시 정한다');
  expect(body.field_values).toMatchObject({
    'req.class': '기능',
    'req.group': AREA,
    'req.status': '후보',
  });
  expect(name).toHaveValue('');
  expect(name).toHaveFocus();
  // 분류 · 기능 영역은 남아 다음 줄을 바로 적는다
  expect(within(form).getByLabelText('새 요구 분류')).toHaveValue('기능');
});

test('빠른 줄 — 서버 검증 실패는 그 칸에 글로 붙고 적던 이름은 남는다, 쓰기 권한이 없으면 단추가 없다', async () => {
  fail['POST /api/v1/projects/p1/records'] = {
    status: 422,
    errors: [{ field: '/title', message: '이름은 200자까지입니다' }],
  };
  renderApp('/projects/p1/requirements');
  await screen.findByRole('button', { name: '초대로만 가입한다' });
  fireEvent.click(screen.getByRole('button', { name: /빠른 줄 더하기/ }));
  const form = screen.getByRole('form', { name: '빠른 줄 더하기' });
  fireEvent.change(within(form).getByLabelText('새 요구 이름'), { target: { value: '긴 이름' } });
  fireEvent.change(within(form).getByLabelText('새 요구 분류'), { target: { value: '비기능' } });
  await waitFor(() => expect(within(form).getByLabelText('새 요구 기능 영역')).toHaveValue(AREA));
  fireEvent.submit(form);
  expect(await within(form).findByText('이름은 200자까지입니다')).toBeInTheDocument();
  expect(within(form).getByLabelText('새 요구 이름')).toHaveValue('긴 이름');
  expect(within(form).getByLabelText('새 요구 이름')).toHaveAttribute('aria-invalid', 'true');
});

test('빠른 줄 — 쓰기 권한이 없으면 빠른 줄 더하기가 보이지 않는다', async () => {
  renderApp('/projects/p1/requirements', false);
  await screen.findByRole('button', { name: '초대로만 가입한다' });
  expect(screen.queryByRole('button', { name: /빠른 줄 더하기/ })).toBeNull();
  expect(screen.getByLabelText('묶기')).toBeInTheDocument();
});
