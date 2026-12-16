import { expect, test } from 'vitest';
import type { WorkDependency, WorkItem } from '../../../shared/api/generated/types.gen';
import {
  axisMonths,
  criticalPath,
  dayNumber,
  dependencyLines,
  firstOutline,
  ganttView,
  lineKind,
  outlineFolds,
  phaseCounts,
  phaseDone,
  phaseKey,
  progressOf,
  ganttAxis,
  ganttRows,
  lateDays,
  neighborGraph,
  networkGraph,
  spanOf,
  undatedNearPath,
  windowRange,
  withPhaseHeads,
  type OutlineLevel,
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
  // 계층 값이 없는 맨 위 묶음은 WBS 번호 깊이 1 — 요약 작업 수준에서 접힌다
  expect([...outlineFolds([top, a, b], '요약 작업')]).toEqual(['t']);
  expect([...outlineFolds([top, a, b], '전체')]).toEqual([]);
  const axis = ganttAxis(rows, D('2026-12-02'));
  expect(axis).toEqual({ from: D('2026-12-01') - 3, days: 19 });
  expect(axisMonths(axis.from, axis.days)).toEqual([
    { label: '2026년 11월', days: 3 },
    { label: '2026년 12월', days: 16 },
  ]);
  expect(ganttAxis([], 100)).toEqual({ from: 93, days: 28 });
});

test('의존 목록 — 읽은 작업끼리만 잇고, 읽지 않은 앞 작업은 수만 센다', () => {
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

const viewOf = (items: WorkItem[], folded: ReadonlySet<string> = new Set()) =>
  ganttView({ all: items, shown: null, folded, window: null, today: 0 });

test('네트워크 — 앞 작업이 없는 작업이 첫 줄, 뒤 작업은 다음 줄에 놓인다', () => {
  const a = item('a', '1');
  const b = item('b', '2', {
    predecessors: [{ id: 'a', wbs_no: '1', kind: '실행 선행' }],
    status: '진행 중',
  });
  const view = viewOf([a, b]);
  const graph = networkGraph(view.rows, view.lines, new Map(), new Set());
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
  const view = viewOf([a, b, ...many]);
  const graph = networkGraph(view.rows, view.lines, new Map(), new Set());
  expect(graph.nodes).toHaveLength(3);
  expect([...graph.folded.values()][0]).toHaveLength(130);
  const open = networkGraph(view.rows, view.lines, new Map(), new Set(graph.folded.keys()));
  expect(open.nodes).toHaveLength(132);
});

test('네트워크 — 접힌 묶음은 상자 하나, 그 안의 작업으로 가는 화살표는 묶음 상자에 닿는다', () => {
  const top = item('t', '1', { children_done: 0, children_left: 1 });
  const inner = item('i', '1.1', { field_values: { 'wbs.parent': 't' } } as Partial<WorkItem>);
  const after = item('z', '2', { predecessors: [{ id: 'i', wbs_no: '1.1', kind: '실행 선행' }] });
  const view = viewOf([top, inner, after], new Set(['t']));
  const graph = networkGraph(view.rows, view.lines, new Map(), new Set());
  expect(graph.nodes.map((node) => node.id).sort()).toEqual(['t', 'z']);
  expect(graph.edges.map((edge) => edge.id)).toEqual(['t>z']);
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
  // [0046 6-12] 머리줄은 끝난(상태 완료) 작업 수 / 전체
  const finished = [{ ...items[1], status: '완료' as const }, ...items];
  const heads = withPhaseHeads(
    ganttRows(finished, new Set(), 0),
    phaseCounts(finished),
    new Set(),
    new Map(),
    phaseDone(finished),
  );
  expect(heads.find((row) => row.phaseHead?.phase === '설계')?.phaseHead).toMatchObject({
    count: 2,
    done: 1,
  });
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

/**
 * 시연 자료 꼴 — 작업 209(요약 8 · 작업 패키지 192 · 마일스톤 9) · 의존 216.
 * 맨 위 요약 6개가 단계 여섯을 하나씩 맡고, 요약 둘은 다른 요약 아래, 작업 패키지 넷은 하위 작업 패키지를 둘씩 둔다.
 * 날짜가 없는 작업 패키지가 다섯 있다
 */
function demoShape(): WorkItem[] {
  const phases = ['기획·요구', '설계', '개발', '시험', '배포·운영', '관리'] as const;
  const items: WorkItem[] = [];
  const add = (id: string, wbsNo: string, more: Record<string, unknown>, patch = {}) =>
    items.push(
      item(id, wbsNo, {
        field_values: { 'wbs.name': id, ...more },
        ...patch,
      } as Partial<WorkItem>),
    );
  let day = D('2026-11-16');
  const date = (offset: number) => new Date((day + offset) * 86_400_000).toISOString().slice(0, 10);
  // 맨 위 요약 6(단계마다 하나) + 그 아래 요약 2
  phases.forEach((phase, at) =>
    add(`s${at}`, String(at + 1), { 'wbs.level': '요약' }, { phase, children_left: 1 }),
  );
  add(
    's6',
    '1.9',
    { 'wbs.level': '요약', 'wbs.parent': 's0' },
    { phase: phases[0], children_left: 1 },
  );
  add(
    's7',
    '2.9',
    { 'wbs.level': '요약', 'wbs.parent': 's1' },
    { phase: phases[1], children_left: 1 },
  );
  // 작업 패키지 192 — 요약 여덟에 24개씩, 각 요약의 앞 넷 가운데 하나는 하위 패키지 둘을 둔다
  let packages = 0;
  const parents = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7'];
  parents.forEach((parent, at) => {
    const phase = phases[at < 6 ? at : at - 6];
    const base = at < 6 ? String(at + 1) : at === 6 ? '1.9' : '2.9';
    for (let n = 1; n <= 24; n += 1) {
      packages += 1;
      const id = `p${packages}`;
      const sub = at < 4 && n > 22;
      const undated = packages % 40 === 0;
      add(
        id,
        sub ? `${base}.1.${n - 22}` : `${base}.${n}`,
        {
          'wbs.level': '작업 패키지',
          'wbs.parent': sub ? `p${packages - n + 1}` : parent,
          ...(undated ? {} : { 'wbs.start_plan': date(0), 'wbs.due': date(2) }),
        },
        { phase, ...(at < 4 && n === 1 ? { children_left: 2 } : {}) },
      );
      day += 1;
    }
  });
  // 마일스톤 9 — 맨 위
  for (let n = 1; n <= 9; n += 1)
    add(`m${n}`, `9.${n}`, { 'wbs.level': '마일스톤', 'wbs.due': date(n * 3) }, { phase: '관리' });
  // 의존 216 — 패키지마다 바로 앞 패키지(191) + 마일스톤마다 패키지 하나(9) + 단계를 건너는 의존(16)
  type Kind = NonNullable<WorkItem['predecessors']>[number]['kind'];
  const pre = (id: string, kind: Kind = '실행 선행') => ({ id, wbs_no: '', kind });
  const byId = new Map(items.map((one) => [one.id, one]));
  const link = (after: string, before: string, kind?: Kind) => {
    const target = byId.get(after) as WorkItem;
    target.predecessors = [...(target.predecessors ?? []), pre(before, kind)];
  };
  for (let n = 2; n <= 192; n += 1) link(`p${n}`, `p${n - 1}`);
  for (let n = 1; n <= 9; n += 1) link(`m${n}`, `p${n * 20}`, '검증 의존');
  for (let n = 0; n < 16; n += 1) link(`p${30 + n * 10}`, `p${5 + n * 7}`, '산출물 의존');
  return items;
}

const tallied = (view: ReturnType<typeof ganttView>) =>
  view.tally.drawn +
  view.tally.grouped +
  view.tally.edge +
  view.tally.undated +
  view.tally.inside +
  view.tally.unseen;

test('[0046 6-7] 시연 자료 꼴 209건 · 의존 216 — 개요 수준마다 버린 선 0, 모든 의존이 선 · 묶음 선 · 표지 가운데 하나', () => {
  const all = demoShape();
  expect(all).toHaveLength(209);
  expect(all.reduce((sum, one) => sum + (one.predecessors?.length ?? 0), 0)).toBe(216);
  expect(firstOutline(all.length)).toBe('요약 작업');
  for (const level of ['단계', '요약 작업', '작업 패키지', '전체'] as OutlineLevel[]) {
    const view = ganttView({
      all,
      shown: null,
      folded: outlineFolds(all, level),
      window: null,
      today: D('2026-12-16'),
    });
    expect(view.tally.total).toBe(216);
    expect(tallied(view)).toBe(216);
    // 거르기 · 기간 창이 없으면 두 끝이 모두 안 보이는 의존도 없다
    expect(view.tally.unseen).toBe(0);
    // 그린 선은 모두 지금 줄 사이, 모은 의존의 수가 그린 · 옮긴 선의 수와 같다
    const ids = new Set(view.rows.map((row) => row.item.id));
    for (const line of view.lines) expect(ids.has(line.from) && ids.has(line.to)).toBe(true);
    expect(view.lines.reduce((sum, line) => sum + line.deps.length, 0)).toBe(
      view.tally.drawn + view.tally.grouped + view.tally.undated,
    );
    // 표지는 모두 지금 줄에 달린다
    for (const row of view.edges.keys()) expect(ids.has(row)).toBe(true);
  }
});

test('[0046 6-6] 개요 수준마다 보이는 줄 수 — 단계는 머리줄만, 요약 작업은 맨 위 요약 · 마일스톤, 작업 패키지는 하위 패키지만 접힘', () => {
  const all = demoShape();
  const rows = (level: OutlineLevel) =>
    ganttView({ all, shown: null, folded: outlineFolds(all, level), window: null, today: 0 }).rows;
  const work = (level: OutlineLevel) => rows(level).filter((row) => !row.phaseHead).length;
  expect(rows('단계').every((row) => row.phaseHead)).toBe(true);
  expect(rows('단계')).toHaveLength(6);
  expect(work('요약 작업')).toBe(6 + 9);
  expect(work('작업 패키지')).toBe(209 - 8);
  expect(work('전체')).toBe(209);
});

test('[0046 6-7] 거르기 · 기간 창으로 빠진 작업으로 가는 의존은 줄 끝 표지에, 접힌 묶음 안끼리는 묶음 안에', () => {
  const all = demoShape();
  // p10 · p11만 보이게 거르면 p9 → p10은 p10 줄의 앞 작업, p11 → p12는 p11 줄의 뒤 작업
  const view = ganttView({
    all,
    shown: new Set(['p10', 'p11']),
    folded: new Set(),
    window: null,
    today: 0,
  });
  expect(view.edges.get('p10')?.before).toEqual(['p9']);
  expect(view.edges.get('p11')?.after).toEqual(['p12']);
  expect(view.tally.drawn).toBe(1);
  expect(tallied(view)).toBe(216);
  // 맨 위 요약을 접으면 그 안끼리 잇는 의존은 묶음 안으로 센다
  const folded = ganttView({
    all,
    shown: null,
    folded: new Set(['s2']),
    window: null,
    today: 0,
  });
  expect(folded.edges.get('s2')?.inside).toBe(23);
  // 기간 창 — 창 밖에만 있는 작업 줄이 빠지고 그 의존은 표지로 남는다
  const windowed = ganttView({
    all,
    shown: null,
    folded: new Set(),
    window: { start: D('2026-11-20'), end: D('2026-11-25') },
    today: D('2026-11-22'),
  });
  expect(windowed.rows.length).toBeLessThan(209);
  expect(windowed.tally.edge).toBeGreaterThan(0);
  expect(tallied(windowed)).toBe(216);
});

test('[0046 6-9] 임계 경로는 모든 작업으로 셈하고, 접힌 묶음 안이면 묶음 줄이 받는다', () => {
  const all = demoShape();
  const path = criticalPath(all, dependencyLines(all).lines);
  expect(path.size).toBeGreaterThan(10);
  // 거르기 · 접기와 상관없는 같은 셈 — 보이는 범위가 바뀌어도 받는 줄만 달라진다
  const view = ganttView({
    all,
    shown: null,
    folded: outlineFolds(all, '요약 작업'),
    window: null,
    today: 0,
  });
  const hot = new Set([...path].flatMap((id) => view.anchor(id) ?? []));
  expect(hot.has('s2')).toBe(true);
  expect([...hot].every((id) => view.rows.some((row) => row.item.id === id))).toBe(true);
  // 날짜 없는 작업이 줄기에 끼면 그 수
  expect(undatedNearPath(all, path)).toBeGreaterThan(0);
});

test('기간 창 — 오늘 둘레는 앞 2주 · 뒤 4주, 다음 마일스톤까지는 그 마일스톤 뒤 3일까지', () => {
  const all = demoShape();
  const today = D('2026-12-20');
  expect(windowRange(all, '전체', today)).toBeNull();
  expect(windowRange(all, '오늘 둘레', today)).toEqual({ start: today - 14, end: today + 28 });
  expect(windowRange(all, '다음 마일스톤까지', today)).toEqual({
    start: today - 14,
    end: (spanOf(all.find((one) => one.id === 'm1') as WorkItem) as { end: number }).end + 3,
  });
});

test('[0046 6-14] 지연 일수 — 마감 지남과 같은 셈: 끝나지 않고 마감이 지났으면 오늘 − 마감, 아니면 0', () => {
  const today = D('2026-12-17');
  const late = {
    ...dated('a', '1', '2026-12-01', '2026-12-14'),
    overdue: true,
    status: '진행 중',
  } as WorkItem;
  expect(lateDays(late, today)).toBe(3);
  expect(lateDays({ ...late, overdue: false }, today)).toBe(0);
  expect(lateDays({ ...late, status: '완료' } as WorkItem, today)).toBe(0);
  expect(lateDays({ ...item('b', '2'), overdue: true } as WorkItem, today)).toBe(0);
});
