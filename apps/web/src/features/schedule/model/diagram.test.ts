import { expect, test } from 'vitest';
import type { WorkDependency, WorkItem } from '../../../shared/api/generated/types.gen';
import {
  axisMonths,
  criticalPath,
  dayNumber,
  dependencyLines,
  lineKind,
  phaseCounts,
  phaseKey,
  progressOf,
  ganttAxis,
  ganttRows,
  neighborGraph,
  networkGraph,
  spanOf,
  topGroups,
  withPhaseHeads,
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
      { id: 'a', wbs_no: '1', kind: '실행 선행' },
      { id: 'zz', wbs_no: '9', kind: '실행 선행' },
    ],
  });
  expect(dependencyLines([a, b])).toEqual({
    lines: [{ from: 'a', to: 'b', kinds: ['실행 선행'] }],
    outside: 1,
  });
});

test('네트워크 — 앞 작업이 없는 작업이 첫 줄, 뒤 작업은 다음 줄에 놓인다', () => {
  const a = item('a', '1');
  const b = item('b', '2', {
    predecessors: [{ id: 'a', wbs_no: '1', kind: '실행 선행' }],
    status: '진행 중',
  });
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
  const b = item('b', '2', { predecessors: [{ id: 'a', wbs_no: '1', kind: '실행 선행' }] });
  const graph = networkGraph([a, b, ...many], new Map(), new Set());
  expect(graph.nodes).toHaveLength(3);
  expect([...graph.folded.values()][0]).toHaveLength(130);
  const open = networkGraph([a, b, ...many], new Map(), new Set(graph.folded.keys()));
  expect(open.nodes).toHaveLength(132);
});

test('선 — 같은 두 작업의 의존이 종류만 다르면 선 하나에 종류를 모은다', () => {
  const a = item('a', '1');
  const b = item('b', '2', {
    predecessors: [
      { id: 'a', wbs_no: '1', kind: '검증 의존' },
      { id: 'a', wbs_no: '1', kind: '산출물 의존' },
    ],
  });
  const { lines } = dependencyLines([a, b]);
  expect(lines).toEqual([{ from: 'a', to: 'b', kinds: ['검증 의존', '산출물 의존'] }]);
  expect(lineKind(lines[0])).toBe('산출물 의존');
});

test('단계 머리줄 — 단계 차례대로 끼우고 빈 단계는 접힌 머리줄만, 단계가 하나도 없으면 그대로', () => {
  const items = [
    { ...dated('a', '1', '2026-12-01', '2026-12-02'), phase: '개발' as const },
    { ...dated('b', '2', '2026-12-03', '2026-12-04'), phase: '설계' as const },
    dated('c', '3', '2026-12-05', '2026-12-06'),
  ];
  const rows = ganttRows(items, new Set(), 0);
  const withHeads = withPhaseHeads(rows, phaseCounts(items), new Set([phaseKey('개발')]));
  expect(withHeads.map((row) => row.phaseHead?.label ?? row.item.id)).toEqual([
    '기획 · 요구',
    '설계',
    'b',
    '개발',
    '시험',
    '배포 · 운영',
    '관리',
    '단계 없음',
    'c',
  ]);
  expect(withHeads[0].phaseHead).toMatchObject({ count: 0, folded: true });
  expect(withHeads[3].phaseHead).toMatchObject({ count: 1, folded: true });
  const plain = ganttRows([items[2]], new Set(), 0);
  expect(withPhaseHeads(plain, phaseCounts([items[2]]), new Set())).toEqual(plain);
});

test('임계 경로 — 선으로 이은 줄기 가운데 기간의 합이 가장 긴 것', () => {
  const pre = (id: string) => ({ id, wbs_no: '0', kind: '실행 선행' }) as const;
  const items = [
    dated('a', '1', '2026-12-01', '2026-12-03'),
    { ...dated('b', '2', '2026-12-04', '2026-12-04'), predecessors: [pre('a')] },
    { ...dated('c', '3', '2026-12-04', '2026-12-10'), predecessors: [pre('a')] },
    { ...dated('d', '4', '2026-12-11', '2026-12-12'), predecessors: [pre('b'), pre('c')] },
    dated('e', '5', '2026-12-01', '2026-12-30'),
  ];
  const { lines } = dependencyLines(items);
  expect([...criticalPath(items, lines)].sort()).toEqual(['a', 'c', 'd']);
  expect(criticalPath(items, []).size).toBe(0);
});

test('앞뒤 그림 — 앞 작업 · 이 작업 · 뒤 작업 세 줄, 같은 두 작업의 의존은 선 하나, 끊은 의존은 뺀다', () => {
  const dep = (
    id: string,
    before: string,
    after: string,
    patch: Partial<WorkDependency> = {},
  ): WorkDependency => ({
    id,
    kind: '실행 선행',
    before: { id: before, no: `WBS-${before}` },
    after: { id: after, no: `WBS-${after}` },
    before_name: `작업 ${before}`,
    after_name: `작업 ${after}`,
    before_done: false,
    ...patch,
  });
  const graph = neighborGraph({ id: 'm', no: '1.2', title: '가운데', status: '준비 안 됨' }, [
    dep('d1', 'a', 'm', { before_done: true }),
    dep('d2', 'a', 'm', { kind: '산출물 의존', before_done: true }),
    dep('d3', 'b', 'm', { kind: '검증 의존' }),
    dep('d4', 'm', 'z'),
    dep('d5', 'm', 'gone', { ended_at: '2026-12-01T00:00:00Z' }),
  ]);
  expect(graph.before).toBe(2);
  expect(graph.after).toBe(1);
  expect(graph.nodes.map((node) => `${node.band}:${node.id}`).sort()).toEqual([
    'after:z',
    'before:a',
    'before:b',
    'self:m',
  ]);
  expect(graph.nodes.find((node) => node.id === 'a')?.kind).toBe('완료');
  expect(graph.edges.map((edge) => edge.id).sort()).toEqual(['a>m', 'b>m', 'm>z']);
  // 실행 선행이 하나라도 있으면 실선, 나머지는 점선
  expect(graph.edges.find((edge) => edge.id === 'a>m')?.marks).toBeUndefined();
  expect(graph.edges.find((edge) => edge.id === 'b>m')?.marks).toEqual({ dashed: true });
  expect(graph.layout.bands.map((band) => band.id)).toEqual(['before', 'self', 'after']);

  // 이어진 것이 없으면 이 작업 상자 하나 · 선 0
  const alone = neighborGraph({ id: 'm', no: '1', title: '혼자', status: '다음 예정' }, []);
  expect(alone.nodes).toHaveLength(1);
  expect(alone.edges).toHaveLength(0);
});
