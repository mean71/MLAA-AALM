import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { RecordView } from '../../../../shared/api/generated/types.gen';
import type { KindScreen } from '../model/kind-screen';
import {
  DESCRIPTION_FIELD,
  RecordDetailFrame,
  RecordFields,
  RecordLinesTable,
} from './record-detail-frame';
import { RecordEditor } from './record-editor';
import { RecordListFrame } from './record-list-frame';
import { RecordPeek, STATE_FIELD } from './record-peek';

/** 시험용 종류 — 제품 종류가 아니다. 칸 정의만으로 틀이 그려지는지 본다 */
const CHARTER: KindScreen = {
  kind: '시험 종류',
  noun: '헌장',
  fields: [
    { key: 'ch.status', label: '진행', type: 'code', options: ['작성', '폐기'], required: true },
    { key: 'ch.tags', label: '꼬리표', type: 'code-list', options: ['가', '나'], empty: '없음' },
    { key: 'ch.open', label: '열림', type: 'boolean', empty: '모름' },
    { key: 'ch.note', label: '메모', type: 'text', multiline: true, empty: '적지 않음' },
    { key: 'ch.size', label: '크기', type: 'integer' },
  ],
  peekFields: ['ch.status', STATE_FIELD, 'ch.note'],
  detailFields: ['ch.status', 'ch.tags', 'ch.open', DESCRIPTION_FIELD, 'ch.note'],
  lineArrays: [
    {
      name: 'ch_lines',
      label: '조항',
      columns: [
        { key: 'cl.no', label: '번호', mono: true },
        { key: 'cl.text', label: '내용' },
        { key: 'cl.tags', label: '꼬리표', empty: '미정' },
      ],
      emptyText: '조항이 없습니다',
    },
  ],
  peekLines: {
    array: 'ch_lines',
    label: '고른 헌장의 조항',
    columns: [
      { key: 'cl.no', label: '번호' },
      { key: 'cl.text', label: '내용' },
    ],
  },
};

const lines = Array.from({ length: 14 }, (_, index) => ({
  line_id: index + 1,
  'cl.no': String(index + 1),
  'cl.text': '조항 ' + (index + 1),
  'cl.tags': index === 0 ? ['가', '나'] : [],
}));

const record = {
  id: 'r1',
  kind: '시험 종류',
  no: 'CH-001',
  title: '첫 헌장',
  version: 2,
  state: '초안',
  field_values: { 'ch.status': '작성', 'ch.note': '여러\n줄', ch_lines: lines },
} as unknown as RecordView;

test('상세 칸은 종류 화면 정의대로 이름 · 값 · 빈 값의 뜻을 보인다', () => {
  render(
    <RecordFields
      screen={CHARTER}
      values={{ 'ch.status': '작성', 'ch.tags': ['가', '나'], 'ch.open': false }}
      description=""
    />,
  );
  const rows = screen.getAllByRole('definition').map((node) => node.textContent);
  expect(screen.getAllByRole('term').map((node) => node.textContent)).toEqual([
    '진행',
    '꼬리표',
    '열림',
    '설명',
    '메모',
  ]);
  expect(rows).toEqual(['작성', '가 · 나', '아니오', '미정 — 아직 적지 않음', '적지 않음']);
});

test('상세 칸은 종류 고유 값을 끼워 보일 수 있다', () => {
  render(
    <RecordFields
      screen={CHARTER}
      values={{ 'ch.status': '작성' }}
      display={(key) => (key === 'ch.status' ? '작성 중' : undefined)}
    />,
  );
  expect(screen.getByText('작성 중')).toBeInTheDocument();
});

test('옆 패널은 엿보기 칸 · 상태 · 처음 12줄을 보이고 단추를 끼운다', () => {
  const close = vi.fn();
  render(
    <RecordPeek
      screen={CHARTER}
      label="고른 헌장"
      record={{ data: record, isError: false, error: null, isFetching: false, refetch: () => {} }}
      onClose={close}
      actions={<button type="button">자세히</button>}
    />,
  );
  const panel = screen.getByRole('complementary', { name: '고른 헌장' });
  expect(within(panel).getByText('CH-001')).toBeInTheDocument();
  expect(within(panel).getByText('초안')).toBeInTheDocument();
  expect(within(panel).getAllByRole('row')).toHaveLength(13);
  expect(within(panel).getByText('처음 12줄 — 자세히에서 전체를 봅니다')).toBeInTheDocument();
  fireEvent.click(within(panel).getByRole('button', { name: '옆 상세 닫기' }));
  expect(close).toHaveBeenCalled();
  expect(within(panel).getByRole('button', { name: '자세히' })).toBeInTheDocument();
});

test('줄 표는 줄 칸의 여럿 값을 잇고 빈 값은 정의대로 채운다', () => {
  render(
    <RecordLinesTable
      label="조항"
      columns={CHARTER.lineArrays[0]!.columns}
      lines={lines.slice(0, 2)}
      emptyText="조항이 없습니다"
    />,
  );
  const table = screen.getByRole('table', { name: '조항' });
  expect(within(table).getByText('가 · 나')).toBeInTheDocument();
  expect(within(table).getByText('미정')).toBeInTheDocument();
});

test('목록 틀은 열을 그리고 위 · 아래 화살표로 고른 줄을 옮긴다', () => {
  const select = vi.fn();
  const rows = [
    { id: 'a', no: 'CH-001' },
    { id: 'b', no: 'CH-002' },
  ];
  render(
    <RecordListFrame
      screenId="시험"
      title="헌장"
      search={{
        label: '헌장 찾기',
        keyword: '',
        onKeyword: () => {},
        moreOpen: false,
        onMore: () => {},
        filterCount: 0,
        onClear: () => {},
      }}
      pageSize={{ value: 50, options: [25, 50, 100], onChange: () => {} }}
      sort={{ value: 'no', options: [['no', '번호 오름차순']], onChange: () => {} }}
      optional={{
        columns: [{ key: 'extra', header: '더 보는 열', cell: () => '' }],
        chosen: [],
        onToggle: () => {},
      }}
      table={{
        label: '헌장 목록',
        columns: [
          { key: 'no', header: '번호', cell: (row) => <button type="button">{row.no}</button> },
        ],
        rows,
        rowKey: (row) => row.id,
        emptyText: '없음',
      }}
      selection={{ rows, selectedId: 'a', idOf: (row) => row.id, onSelect: select }}
    />,
  );
  expect(screen.getByRole('table', { name: '헌장 목록' })).toBeInTheDocument();
  expect(screen.getByText('더 보는 열')).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('button', { name: 'CH-001' }), { key: 'ArrowDown' });
  expect(select).toHaveBeenCalledWith('b');
});

test('상세 틀은 버전을 고르면 지금 버전이 아닐 때만 그 버전을 넘긴다', () => {
  const pick = vi.fn();
  render(
    <MemoryRouter>
      <RecordDetailFrame
        screenId="시험"
        back={{ to: '/', label: '헌장 목록' }}
        title="CH-001 첫 헌장"
        meta={{ state: '초안', version: 3, latestVersion: 3, onVersion: pick }}
        tabs={{
          label: '헌장 상세',
          items: [{ id: 'body', label: '내용' }],
          value: 'body',
          onChange: () => {},
        }}
      >
        <p>본문</p>
      </RecordDetailFrame>
    </MemoryRouter>,
  );
  const version = screen.getByLabelText('볼 버전');
  fireEvent.change(version, { target: { value: '1' } });
  expect(pick).toHaveBeenLastCalledWith(1);
  fireEvent.change(version, { target: { value: '3' } });
  expect(pick).toHaveBeenLastCalledWith(undefined);
  expect(screen.getByText('본문')).toBeInTheDocument();
});

test('편집 틀은 꼭 있어야 하는 칸이 비면 저장하지 않고, 채우면 값 묶음으로 넘긴다', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(
    <RecordEditor
      screen={CHARTER}
      title="새 헌장"
      submitLabel="저장"
      onSave={save}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  expect(await screen.findByText('이름을 적어 주세요')).toBeInTheDocument();
  expect(screen.getByText('진행을(를) 정해 주세요')).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('이름'), { target: { value: '첫 헌장' } });
  fireEvent.change(screen.getByLabelText('진행'), { target: { value: '작성' } });
  fireEvent.click(screen.getByLabelText('가'));
  fireEvent.change(screen.getByLabelText(/크기/), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await vi.waitFor(() => expect(save).toHaveBeenCalled());
  expect(save).toHaveBeenCalledWith(
    '첫 헌장',
    {
      'ch.status': '작성',
      'ch.tags': ['가'],
      'ch.size': 3,
    },
    expect.objectContaining({ baseVersion: undefined, requestKey: expect.any(String) }),
  );
});

function renderFrame(extra: { filterCount?: number } = {}) {
  const calls = { sort: vi.fn(), toggle: vi.fn(), clear: vi.fn() };
  render(
    <RecordListFrame
      screenId="시험"
      title="헌장"
      search={{
        label: '헌장 찾기',
        keyword: '',
        onKeyword: () => {},
        moreOpen: false,
        onMore: () => {},
        filterCount: extra.filterCount ?? 0,
        onClear: calls.clear,
      }}
      pageSize={{ value: 50, options: [25, 50, 100], onChange: () => {} }}
      sort={{
        value: 'old',
        options: [
          ['no', '번호 오름차순'],
          ['old', '오래된 순'],
        ],
        onChange: calls.sort,
      }}
      optional={{
        columns: [{ key: 'extra', header: '더 보는 열', cell: () => '' }],
        chosen: ['extra'],
        onToggle: calls.toggle,
      }}
      table={{
        label: '헌장 목록',
        columns: [{ key: 'no', header: '번호', cell: (row) => row.no }],
        rows: [{ id: 'a', no: 'CH-001' }],
        rowKey: (row) => row.id,
        emptyText: '없음',
      }}
    />,
  );
  return calls;
}

test('목록 틀 — 줄 높이를 고르면 표에 퍼지고 이 브라우저에 남는다', () => {
  window.localStorage.clear();
  renderFrame();
  const frame = document.querySelector('[data-screen-id="시험"]') as HTMLElement;
  expect(frame).toHaveAttribute('data-density', 'normal');
  fireEvent.click(screen.getByRole('radio', { name: '좁게' }));
  expect(frame).toHaveAttribute('data-density', 'compact');
  expect(window.localStorage.getItem('mlaa.list.density')).toBe('compact');
});

test('목록 틀 — [기본 보기로]는 정렬 · 열 · 줄 높이 · 거르기를 처음으로 돌린다', () => {
  window.localStorage.clear();
  const calls = renderFrame({ filterCount: 2 });
  fireEvent.click(screen.getByRole('radio', { name: '넓게' }));
  fireEvent.click(screen.getByRole('button', { name: '기본 보기로' }));
  expect(calls.sort).toHaveBeenCalledWith('no');
  expect(calls.toggle).toHaveBeenCalledWith('extra');
  expect(calls.clear).toHaveBeenCalled();
  expect(window.localStorage.getItem('mlaa.list.density')).toBeNull();
});

test('목록 틀 — 건수와 조회한 때 · 걸린 조건 수를 보인다', () => {
  renderFrame({ filterCount: 2 });
  expect(screen.getByText('거른 뒤 1건')).toBeInTheDocument();
  expect(screen.getByText(/조회 .* · 걸린 조건 2개/)).toBeInTheDocument();
});
