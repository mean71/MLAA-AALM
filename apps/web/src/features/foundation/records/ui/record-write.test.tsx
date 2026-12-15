import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';

import { HttpError } from '../../../../shared/api/http-error';
import type { KindScreen } from '../model/kind-screen';
import {
  checkDraft,
  conflictRows,
  diffSnapshots,
  diffSummary,
  reapply,
  type RecordSnapshot,
} from '../model/record-draft';
import { RecordEditor } from './record-editor';
import { RecordListFrame, useGroupFolding } from './record-list-frame';
import { RecordVersionDiff } from './record-version-diff';

// 두 버전 비교가 읽는 기록 — 버전마다 다른 모습을 돌려준다
const versions = new Map<number, object>();
vi.mock('../../../../shared/api/use-record', () => ({
  useRecord: (options: { query?: { version?: number } }) => ({
    data: versions.get(options.query?.version ?? 0),
    error: null,
    refetch: vi.fn(),
  }),
}));

/** 시험용 종류 — 칸 정의만으로 쓰기 틀이 도는지 본다(제품 종류가 아니다) */
const KIND: KindScreen = {
  kind: '시험 종류',
  noun: '경로',
  fields: [
    { key: 'k.method', label: '메서드', type: 'code', options: ['GET', 'POST'], required: true },
    {
      key: 'k.path',
      label: '경로',
      type: 'text',
      required: true,
      max: 20,
      pattern: { regex: '^/', message: '「/」로 시작합니다' },
    },
    { key: 'k.sum', label: '요약', type: 'text', multiline: true },
    { key: 'k.due', label: '마감', type: 'date' },
  ],
  peekFields: [],
  detailFields: [],
  lineArrays: [
    {
      name: 'k_lines',
      label: '오류 코드',
      columns: [
        {
          key: 'k.err',
          label: '오류 코드',
          format: (v) => ({ e1: '없음', e2: '겹침' })[String(v)] ?? '?',
        },
      ],
      emptyText: '오류 코드가 없습니다',
      pick: { field: 'k.err' },
    },
  ],
};

const base: RecordSnapshot = {
  title: '목록 읽기',
  values: { 'k.method': 'GET', 'k.path': '/a', k_lines: [{ line_id: 1, 'k.err': 'e1' }] },
};

beforeEach(() => versions.clear());

test('충돌 표는 서버에서 바뀐 칸 · 내가 바꾼 칸만 내고, 같은 칸을 둘 다 고치면 표지한다', () => {
  const theirs = { ...base, values: { ...base.values, 'k.sum': '그 사이 적음', 'k.path': '/b' } };
  const mine = { ...base, title: '목록 읽기 2', values: { ...base.values, 'k.path': '/c' } };
  const rows = conflictRows(KIND, base, theirs, mine);
  expect(rows.map((row) => row.label)).toEqual(['이름', '경로', '요약']);
  expect(rows.find((row) => row.key === 'k.path')).toMatchObject({
    clash: true,
    theirs: '/b',
    mine: '/c',
  });
  expect(rows.find((row) => row.key === 'k.sum')).toMatchObject({
    clash: false,
    mineChanged: false,
  });
  // 다시 적용 — 서버 판 위에 내가 바꾼 칸(이름 · 경로)만 얹는다
  const next = reapply(KIND, base, theirs, mine);
  expect(next.title).toBe('목록 읽기 2');
  expect(next.values['k.path']).toBe('/c');
  expect(next.values['k.sum']).toBe('그 사이 적음');
});

test('칸 검사는 꼭 있어야 함 · 글자 수 · 꼴 · 날짜를 본다', () => {
  expect(checkDraft(KIND, { title: '', values: {} })).toEqual({
    '@title': '이름을 적어 주세요',
    'k.method': '메서드을(를) 정해 주세요',
    'k.path': '경로을(를) 정해 주세요',
  });
  const errors = checkDraft(KIND, {
    title: '가',
    values: { 'k.method': 'GET', 'k.path': 'a'.repeat(21), 'k.due': '내일' },
  });
  expect(errors['k.path']).toMatch('20자 안으로');
  expect(errors['k.due']).toBe('날짜를 골라 주세요');
  expect(
    checkDraft(KIND, { title: '가', values: { 'k.method': 'GET', 'k.path': 'x' } })['k.path'],
  ).toBe('「/」로 시작합니다');
});

test('두 모습 비교는 줄 ID로 짝지어 줄의 더함 · 뺌 · 바뀜을 센다', () => {
  const after: RecordSnapshot = {
    title: '목록 읽기',
    values: {
      'k.method': 'POST',
      'k.path': '/a',
      k_lines: [
        { line_id: 1, 'k.err': 'e2' },
        { line_id: 2, 'k.err': 'e1' },
      ],
    },
  };
  const diff = diffSnapshots(KIND, base, after);
  expect(diff.counts).toEqual({ fields: 1, added: 1, removed: 0, changed: 1 });
  expect(diffSummary(diff)).toBe('바뀐 칸 1 · 줄 더함 1 · 줄 바뀜 1');
  const removed = diffSnapshots(KIND, after, base);
  expect(removed.lines.filter((row) => row.kind === '뺌').map((row) => row.before)).toEqual([
    '없음',
  ]);
});

test('저장 충돌이면 지금 판을 읽어 달라진 칸을 보이고, 내 것을 다시 적용해 새 버전 위로 저장한다', async () => {
  const save = vi
    .fn()
    .mockRejectedValueOnce(
      new HttpError({
        status: 409,
        code: 'version_conflict',
        title: '그 사이 다른 저장이 있었습니다',
        detail: null,
        requestId: null,
      }),
    )
    .mockResolvedValueOnce(undefined);
  const readLatest = vi.fn().mockResolvedValue({
    version: 3,
    title: '목록 읽기',
    field_values: { ...base.values, 'k.sum': '다른 사람이 적음' },
  });
  render(
    <RecordEditor
      screen={KIND}
      title="경로 고치기"
      initialTitle={base.title}
      initialValues={base.values}
      baseVersion={2}
      readLatest={readLatest}
      choices={{
        k_lines: [
          ['e1', '없음'],
          ['e2', '겹침'],
        ],
      }}
      submitLabel="저장"
      onSave={save}
      onClose={() => {}}
    />,
  );
  expect(screen.getByText(/버전 2에서 고치는 중/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('경로'), { target: { value: '/z' } });
  fireEvent.click(screen.getByLabelText('겹침'));
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText('그 사이 다른 저장이 있었습니다')).toBeInTheDocument();
  const table = screen.getByRole('table', { name: '달라진 칸' });
  expect(within(table).getByText('다른 사람이 적음')).toBeInTheDocument();
  expect(within(table).getByText('/z')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: /내 것 다시 적용/ }));
  expect(screen.getByText(/버전 3 위에 내가 바꾼 칸을 다시 얹었습니다/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  const [, values, more] = save.mock.calls[1]!;
  expect(more.baseVersion).toBe(3);
  expect(values).toMatchObject({ 'k.path': '/z', 'k.sum': '다른 사람이 적음' });
  expect(values.k_lines).toEqual([
    { line_id: 1, 'k.err': 'e1' },
    { 'k.err': 'e2', client_line_key: 'k-e2' },
  ]);
});

test('충돌에서 다시 읽기를 고르면 내 것을 버리고 지금 판으로 연다', async () => {
  const save = vi.fn().mockRejectedValue(
    new HttpError({
      status: 409,
      code: 'version_conflict',
      title: '',
      detail: null,
      requestId: null,
    }),
  );
  render(
    <RecordEditor
      screen={KIND}
      title="경로 고치기"
      initialTitle={base.title}
      initialValues={base.values}
      baseVersion={2}
      readLatest={() =>
        Promise.resolve({ version: 4, title: '새 이름', field_values: base.values })
      }
      submitLabel="저장"
      onSave={save}
      onClose={() => {}}
    />,
  );
  fireEvent.change(screen.getByLabelText('경로'), { target: { value: '/mine' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  fireEvent.click(await screen.findByRole('button', { name: /다시 읽기/ }));
  expect(screen.getByLabelText('이름')).toHaveValue('새 이름');
  expect(screen.getByLabelText('경로')).toHaveValue('/a');
  expect(screen.getByText(/버전 4에서 고치는 중/)).toBeInTheDocument();
});

test('바뀐 것이 있으면 취소는 한 번 묻고, 서버의 칸 오류는 그 칸 아래에 보인다', async () => {
  const close = vi.fn();
  const save = vi.fn().mockRejectedValue(
    new HttpError({
      status: 422,
      code: 'value_check_failed',
      title: '값이 맞지 않습니다',
      detail: '경로가 겹칩니다',
      errors: [
        {
          field: '/field_values/k.path',
          code: 'value_check_failed',
          message: '이미 있는 경로입니다',
        },
      ],
      requestId: null,
    }),
  );
  render(
    <RecordEditor
      screen={KIND}
      title="경로 더하기"
      initialValues={{ 'k.method': 'GET' }}
      submitLabel="저장"
      onSave={save}
      onClose={close}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(close).toHaveBeenCalledTimes(1);
  close.mockClear();
  fireEvent.change(screen.getByLabelText('이름'), { target: { value: '새 경로' } });
  fireEvent.change(screen.getByLabelText('경로'), { target: { value: '/a' } });
  expect(screen.getByText('바뀐 것 있음')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText('이미 있는 경로입니다')).toBeInTheDocument();
  expect(screen.getAllByRole('alert').map((node) => node.textContent)).toContain('경로가 겹칩니다');
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByText('저장하지 않은 내용이 있습니다')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '계속 편집' }));
  expect(screen.getByLabelText('이름')).toHaveValue('새 경로');
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  fireEvent.click(screen.getByRole('button', { name: '버리고 나가기' }));
  expect(close).toHaveBeenCalledTimes(1);
});

test('칸 오류는 값을 맞게 고치면 그 자리에서 사라지고, 여전히 틀리면 남는다', () => {
  const save = vi.fn();
  render(
    <RecordEditor
      screen={KIND}
      title="경로 더하기"
      initialValues={{ 'k.method': 'GET' }}
      submitLabel="저장"
      onSave={save}
      onClose={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText('이름'), { target: { value: '새 경로' } });
  fireEvent.change(screen.getByLabelText('경로'), { target: { value: 'a' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(screen.getByText('「/」로 시작합니다')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('경로'), { target: { value: 'ab' } });
  expect(screen.getByText('「/」로 시작합니다')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('경로'), { target: { value: '/ab' } });
  expect(screen.queryByText('「/」로 시작합니다')).not.toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
});

test('두 버전 비교는 바뀐 것만 보이다가 끄면 같은 칸도 보이고, 이전 · 다음 바뀐 곳으로 옮긴다', () => {
  versions.set(1, { version: 1, title: '목록 읽기', field_values: base.values });
  versions.set(2, {
    version: 2,
    title: '목록 읽기',
    field_values: {
      'k.method': 'POST',
      'k.path': '/a',
      k_lines: [
        { line_id: 1, 'k.err': 'e1' },
        { line_id: 2, 'k.err': 'e2' },
      ],
    },
  });
  render(<RecordVersionDiff recordId="r1" screen={KIND} latest={2} />);
  expect(screen.getByRole('status')).toHaveTextContent('바뀐 칸 1 · 줄 더함 1');
  const table = screen.getByRole('table', { name: '버전 1과 버전 2의 칸' });
  expect(within(table).getByText('메서드')).toBeInTheDocument();
  expect(within(table).queryByText('경로')).toBeNull();
  expect(within(table).getByText('+ 더함')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '다음 바뀐 곳' }));
  expect(within(table).getByText('메서드').closest('tr')).toHaveAttribute('aria-current', 'true');
  fireEvent.click(screen.getByRole('button', { name: '다음 바뀐 곳' }));
  expect(screen.getByRole('button', { name: '다음 바뀐 곳' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '이전 바뀐 곳' }));
  expect(within(table).getByText('메서드').closest('tr')).toHaveAttribute('aria-current', 'true');
  fireEvent.click(screen.getByLabelText('바뀐 것만'));
  expect(within(table).getByText('경로')).toBeInTheDocument();
});

type Row = { id: string; area: string };

function GroupedList({ rows }: { rows: Row[] }) {
  const folding = useGroupFolding('area');
  return (
    <MemoryRouter>
      <RecordListFrame<Row>
        screenId="PG-TEST-01"
        title="목록"
        search={{
          label: '찾기',
          keyword: '',
          onKeyword: () => {},
          moreOpen: false,
          onMore: () => {},
          filterCount: 0,
          onClear: () => {},
        }}
        pageSize={{ value: 25, options: [25], onChange: () => {} }}
        sort={{ value: 'no', options: [['no', '번호']], onChange: () => {} }}
        optional={{ columns: [], chosen: [], onToggle: () => {} }}
        grouping={{
          value: 'area',
          options: [
            ['', '묶지 않음'],
            ['area', '영역'],
          ],
          onChange: () => {},
          keyOf: (row) => row.area,
          header: (key) => key + ' 묶음',
          folding,
        }}
        table={{
          label: '줄',
          columns: [{ key: 'id', header: 'ID', cell: (row) => row.id }],
          rows,
          rowKey: (row) => row.id,
          emptyText: '없음',
        }}
      />
    </MemoryRouter>
  );
}

test('목록 틀의 묶기는 묶음 머리를 세우고 모두 접고 편다', () => {
  render(
    <GroupedList
      rows={[
        { id: 'a1', area: '가' },
        { id: 'a2', area: '가' },
        { id: 'b1', area: '나' },
      ]}
    />,
  );
  expect(screen.getByLabelText('묶기')).toHaveValue('area');
  expect(screen.getByText('가 묶음')).toBeInTheDocument();
  expect(screen.getByText('a2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '모두 접기' }));
  expect(screen.queryByText('a2')).toBeNull();
  expect(screen.queryByText('b1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '모두 펴기' }));
  expect(screen.getByText('b1')).toBeInTheDocument();
});

test('칸 입력 자리를 넘긴 칸은 화면이 그린 입력으로 받고, 값 · 검사 · 저장은 틀이 그대로 맡는다', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(
    <RecordEditor
      screen={KIND}
      title="경로 더하기"
      initialTitle="새 경로"
      initialValues={{ 'k.method': 'GET' }}
      submitLabel="저장"
      onSave={save}
      onClose={() => {}}
      fieldInputs={{
        'k.path': ({ field, value, error, onChange }) => (
          <div role="group" aria-label={`${field.label} 두 단계`}>
            <button type="button" onClick={() => onChange('/picked')}>
              고르기
            </button>
            <span>{typeof value === 'string' ? value : '없음'}</span>
            {error ? <span role="alert">{error}</span> : null}
          </div>
        ),
      }}
    />,
  );
  // 넘기지 않은 칸은 기본 입력 그대로
  expect(screen.getByLabelText('메서드')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: '경로' })).not.toBeInTheDocument();
  // 필수 칸을 비운 채 저장하면 틀의 검사 글이 그 칸의 입력에 간다
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  const group = screen.getByRole('group', { name: '경로 두 단계' });
  expect(await within(group).findByRole('alert')).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '고르기' }));
  expect(screen.getByText('/picked')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0]![1]).toMatchObject({ 'k.method': 'GET', 'k.path': '/picked' });
});
