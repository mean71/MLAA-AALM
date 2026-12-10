import { expect, test } from 'vitest';
import type { WorkItem } from '../../../shared/api/generated/types.gen';
import {
  axisMonths,
  dayNumber,
  dependencyLines,
  progressOf,
  ganttAxis,
  ganttRows,
  networkGraph,
  spanOf,
  topGroups,
} from './diagram';

const item = (id: string, wbsNo: string, patch: Partial<WorkItem> = {}): WorkItem =>
  ({
    id,
    no: `WBS-${id}`,
    title: `작업 ${id}`,
    version: 1,
    state: '초안',
    status: '준비 안 됨',
    wbs_no: wbsNo,
    field_values: {},
    ...patch,
  }) as WorkItem;
const dated = (id: string, wbsNo: string, start: string | null, due: string | null, more = {}) =>
  item(id, wbsNo, {
    field_values: {
      ...(start ? { 'wbs.start_plan': start } : {}),
      ...(due ? { 'wbs.due': due } : {}),
      ...more,
    },
  } as Partial<WorkItem>);

const D = (value: string) => dayNumber(value) as number;

test('기간 — 시작 예정 ~ 마감, 하나만 있으면 그 하루, 둘 다 없으면 없음', () => {
  expect(spanOf(dated('a', '1', '2026-12-01', '2026-12-05'))).toEqual({
    start: D('2026-12-01'),
    end: D('2026-12-05'),
  });
  expect(spanOf(dated('a', '1', null, '2026-12-05'))).toEqual({
    start: D('2026-12-05'),
    end: D('2026-12-05'),
  });
  expect(spanOf(dated('a', '1', null, null))).toBeNull();
  expect(D('2026-12-02') - D('2026-12-01')).toBe(1);
});

test('진한 막대 — 착수 전이면 없음, 착수했으면 실제 시작부터 오늘까지, 끝났으면 실제 끝까지', () => {
  const span = { start: D('2026-12-01'), end: D('2026-12-10') };
  expect(progressOf(item('a', '1'), span, D('2026-12-05'))).toBeNull();
  expect(
    progressOf(item('a', '1', { actual_start: '2026-12-03T09:00:00Z' }), span, D('2026-12-05')),
  ).toEqual({ start: D('2026-12-03'), end: D('2026-12-05') });
  expect(
    progressOf(
      item('a', '1', { actual_start: '2026-12-03T09:00:00Z', actual_end: '2026-12-12T09:00:00Z' }),
      span,
      D('2026-12-20'),
    ),
  ).toEqual({ start: D('2026-12-03'), end: D('2026-12-12') });
  expect(progressOf(item('a', '1', { status: '완료' }), span, D('2026-12-05'))).toEqual(span);
});

test('간트 줄 — 받은 차례 그대로, 접은 묶음의 하위는 빼고, 날짜 없는 묶음은 하위의 기간을 합친다', () => {
  const top = item('t', '1', { children_done: 0, children_left: 2 });
  const a = dated('a', '1.1', '2026-12-01', '2026-12-03', { 'wbs.parent': 't' });
  const b = dated('b', '1.2', '2026-12-04', '2026-12-09', { 'wbs.parent': 't' });
  const rows = ganttRows([top, a, b], new Set(), D('2026-12-02'));
  expect(rows.map((row) => [row.item.id, row.depth, row.group])).toEqual([
    ['t', 0, true],
    ['a', 1, false],
    ['b', 1, false],
  ]);
  expect(rows[0].span).toEqual({ start: D('2026-12-01'), end: D('2026-12-09') });
  expect(ganttRows([top, a, b], new Set(['t']), 0).map((row) => row.item.id)).toEqual(['t']);
  expect([...topGroups([top, a, b])]).toEqual(['t']);
  const axis = ganttAxis(rows, D('2026-12-02'));
  expect(axis).toEqual({ from: D('2026-12-01') - 3, days: 19 });
  expect(axisMonths(axis.from, axis.days)).toEqual([
    { label: '2026년 11월', days: 3 },
    { label: '2026년 12월', days: 16 },
  ]);
  expect(ganttAxis([], 100)).toEqual({ from: 93, days: 28 });
});

test('선 — 읽은 작업끼리만 잇고, 읽지 않은 앞 작업은 수만 센다', () => {
  const a = item('a', '1');
  const b = item('b', '2', {
    predecessors: [
      { id: 'a', wbs_no: '1' },
      { id: 'zz', wbs_no: '9' },
    ],
  });
  expect(dependencyLines([a, b])).toEqual({ lines: [{ from: 'a', to: 'b' }], outside: 1 });
});

test('네트워크 — 앞 작업이 없는 작업이 첫 줄, 뒤 작업은 다음 줄에 놓인다', () => {
  const a = item('a', '1');
  const b = item('b', '2', { predecessors: [{ id: 'a', wbs_no: '1' }], status: '진행 중' });
  const graph = networkGraph([a, b], new Map(), new Set());
  expect(graph.edges).toHaveLength(1);
  const placed = new Map(graph.layout.nodes.map((node) => [node.id, node]));
  expect(placed.get('a')!.x).toBeLessThan(placed.get('b')!.x);
  expect(graph.nodes.find((node) => node.id === 'b')).toMatchObject({
    label: '2 작업 b',
    kind: '진행 중',
    sub: '담당 없음',
  });
});

test('네트워크 — 상자가 상한을 넘으면 선이 없는 작업을 상자 하나로 접고, 열면 펼친다', () => {
  const many = Array.from({ length: 130 }, (_, at) => item(`n${at}`, String(at + 3)));
  const a = item('a', '1');
  const b = item('b', '2', { predecessors: [{ id: 'a', wbs_no: '1' }] });
  const graph = networkGraph([a, b, ...many], new Map(), new Set());
  expect(graph.nodes).toHaveLength(3);
  expect([...graph.folded.values()][0]).toHaveLength(130);
  const open = networkGraph([a, b, ...many], new Map(), new Set(graph.folded.keys()));
  expect(open.nodes).toHaveLength(132);
});
