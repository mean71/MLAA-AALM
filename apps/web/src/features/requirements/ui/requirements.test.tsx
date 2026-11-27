import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub, useParams } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { newCriteriaLine, toFieldValues } from '../model/requirements';
import { RequirementDetailPage } from './requirement-detail-page';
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
  field_values: Record<string, unknown>;
}

let store: Stored[] = [];
let areaStore: Array<{
  id: string;
  no: string;
  title: string;
  field_values: Record<string, unknown>;
}> = [];
let seen: Array<{ call: string; body: Record<string, unknown> }> = [];
let fail: Record<string, { status: number; code?: string }> = {};

/** 계약 모양의 대역 응답 — 요구 목록 · 기능 영역 · 기록 만들기와 고치기 · 상세 · 버전 목록 */
const adapter: AxiosAdapter = (config) => {
  const [path] = (config.url ?? '').split('?');
  const query = new URL(config.url ?? '', 'http://localhost').searchParams;
  const call = `${config.method?.toUpperCase()} ${path}`;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  seen.push({ call, body });
  const ok = (status: number, data: unknown) =>
    Promise.resolve({ status, statusText: '', data, headers: {}, config });
  const rule = fail[call];
  if (rule) {
    return Promise.reject(
      new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
        status: rule.status,
        statusText: '',
        data: rule.code ? { code: rule.code } : {},
        headers: new AxiosHeaders(),
        config,
      }),
    );
  }
  if (call === 'GET /api/v1/projects/p1/records' && query.get('kind') === '요구') {
    return ok(200, {
      items: store.map((item) => ({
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
        line_counts: { aci_lines: ((item.field_values.aci_lines as unknown[]) ?? []).length },
      })),
      total: store.length,
      page: 1,
      size: 25,
    });
  }
  if (call === 'GET /api/v1/projects/p1/records') {
    return ok(200, {
      items: areaStore.map((area) => ({
        ...area,
        kind: '요구사항 문서',
        version: 1,
        state: '초안',
      })),
      total: areaStore.length,
      page: 1,
      size: 25,
    });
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
  if (call === 'GET /api/v1/records/r1/trace-links')
    return ok(200, { items: [], total: 0, page: 1, size: 50 });
  const record = store.find((item) => path === `/api/v1/records/${item.id}`);
  if (record && config.method === 'get') {
    return ok(200, {
      id: record.id,
      no: record.no,
      title: record.title,
      kind: '요구',
      version: record.version,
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
    record.field_values = body.field_values;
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
            'aci.release': 'R1',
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

test('요구 한 줄에 하나 — 번호 · 이름 · 분류 · 상태 · 버전 · 수용 기준 수', async () => {
  renderApp('/projects/p1/requirements');

  const table = await screen.findByRole('table', { name: '요구 표' });
  const link = await within(table).findByRole('link', { name: '초대로만 가입한다' });
  expect(link).toHaveAttribute('href', '/projects/p1/requirements/r1');
  const row = link.closest('tr')!;
  expect(within(row).getByText('REQ-0001')).toBeInTheDocument();
  expect(within(row).getByText('기능')).toBeInTheDocument();
  expect(within(row).getByText('초안')).toBeInTheDocument();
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
});

test('요구 만들기 — 목록 옆 패널에서 이름 · 분류 · 기능 영역을 적어 저장하면 번호가 붙은 상세가 열린다', async () => {
  renderApp('/projects/p1/requirements');
  await screen.findByRole('table', { name: '요구 표' });
  screen.getByRole('button', { name: '요구 만들기' }).click();

  const panel = await screen.findByRole('complementary', { name: '요구 만들기' });
  // 목록은 가려지지 않는다
  expect(screen.getByRole('table', { name: '요구 표' })).toBeInTheDocument();
  expect(within(panel).getByText('번호는 저장하면 매겨집니다')).toBeInTheDocument();

  // 이름과 기능 영역이 없으면 저장하지 않는다
  within(panel).getByRole('button', { name: '저장' }).click();
  expect(await within(panel).findByText('이름을 적어 주세요')).toBeInTheDocument();
  expect(within(panel).getByText('기능 영역을 고르세요', { selector: 'p' })).toBeInTheDocument();

  type('이름', ' 패스키로만 로그인한다 ');
  within(panel).getByLabelText('비기능').click();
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
  fireEvent.click(await screen.findByRole('tab', { name: '수용 기준' }));
  const criteria = await screen.findByRole('table', { name: '수용 기준' });
  expect(within(criteria).getByText('초대 코드 없이 가입하면 거부한다')).toBeInTheDocument();

  screen.getByRole('button', { name: '줄 더하기' }).click();
  expect(await screen.findByText('수용 기준의 내용을 적어 주세요')).toBeInTheDocument();
  type('새 수용 기준 줄', '쓴 초대 코드는 다시 쓰지 못한다');
  screen.getByRole('button', { name: '줄 더하기' }).click();

  expect(await within(criteria).findByText('쓴 초대 코드는 다시 쓰지 못한다')).toBeInTheDocument();
  const lines = (bodyOf('PUT /api/v1/records/r1').field_values as Record<string, unknown>)
    .aci_lines as Array<Record<string, unknown>>;
  expect(lines).toHaveLength(2);
  expect(lines[0].line_id).toBe(1);
  // 새 줄의 줄 ID는 서버가 매긴다
  expect(lines[1]).toEqual(newCriteriaLine('쓴 초대 코드는 다시 쓰지 못한다', [lines[0] as never]));
  expect(lines[1].line_id).toBeUndefined();
});

test('승인된 요구에는 편집과 줄 더하기가 없다 — 변경 요청으로 바꾼다', async () => {
  store[0].shown = '승인';
  renderApp('/projects/p1/requirements/r1');
  await screen.findByRole('heading', { name: 'REQ-0001 초대로만 가입한다' });

  expect(screen.queryByRole('button', { name: '편집' })).toBeNull();
  expect(screen.queryByRole('button', { name: '줄 더하기' })).toBeNull();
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

test('승인 권한이 없으면 까닭과 다음 행동을 알리고 요구는 그대로다', async () => {
  fail['POST /api/v1/approval-challenges'] = { status: 403, code: 'action_not_permitted' };
  stubPasskey(() => Promise.resolve(assertion));
  renderApp('/projects/p1/requirements/r1');
  (await screen.findByRole('button', { name: '승인' })).click();

  expect(await screen.findByRole('alert')).toHaveTextContent('승인 권한이 없습니다');
  expect(screen.getByRole('button', { name: '편집' })).toBeInTheDocument();
  expect(seen.map((item) => item.call)).not.toContain('POST /api/v1/approvals');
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
  expect(seen.some((call) => call.call.endsWith('/trace-links'))).toBe(false);
  fireEvent.click(screen.getByRole('tab', { name: '추적 링크' }));
  expect(await screen.findByText('이어진 기록이 없습니다')).toBeInTheDocument();
  expect(screen.queryByRole('table', { name: '수용 기준' })).not.toBeInTheDocument();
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
    field_values: { 'rg.no': 'RG-0001', 'rg.status': '후보' },
  });
  fireEvent.click(screen.getByRole('button', { name: '요구 만들기' }));
  const editor = await screen.findByRole('complementary', { name: '요구 만들기' });
  await within(editor).findByRole('option', { name: '회원 관리' });
  expect(within(editor).getByLabelText('기능 영역')).toHaveValue('area-new');
});

test('기능 영역을 만들 권한이 없으면 추가 단추가 꺼진다', async () => {
  renderApp('/projects/p1/requirements', false);
  expect(await screen.findByRole('button', { name: '기능 영역 추가' })).toBeDisabled();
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
