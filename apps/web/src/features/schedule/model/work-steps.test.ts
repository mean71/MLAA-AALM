import { expect, test } from 'vitest';
import type { WorkItem } from '../../../shared/api/generated/types.gen';
import { workSteps } from './work-steps';

const item = (id: string, values: Record<string, unknown>, patch: Partial<WorkItem> = {}) =>
  ({
    id,
    no: `WBS-${id}`,
    title: `작업 ${id}`,
    version: 1,
    state: '초안',
    status: '준비 안 됨',
    wbs_no: id,
    field_values: values,
    ...patch,
  }) as WorkItem;

test('[0012 14-22] 차례 — 작업이 없으면 모두 미완, 첫 미완은 단계 정하기', () => {
  const steps = workSteps([]);
  expect(steps.map((step) => step.label)).toEqual([
    '단계 정하기',
    '작업 나누기',
    '앞뒤 잇기',
    '담당 정하기',
    '일정 잡기',
    '마일스톤 정하기',
    '기준 일정 정하기',
  ]);
  expect(steps.every((step) => !step.done)).toBe(true);
});

test('[0012 14-22] 차례 — 작업 자료에서 센다(요약 줄은 앞뒤 잇기 · 일정 잡기에서 뺀다), 기준선은 읽을 곳이 없어 미완', () => {
  const top = item('1', { 'wbs.level': '요약' }, { phase: '설계' } as Partial<WorkItem>);
  const a = item(
    '1.1',
    {
      'wbs.level': '작업 패키지',
      'wbs.parent': '1',
      'wbs.start_plan': '2026-12-01',
      'wbs.due': '2026-12-03',
    },
    { phase: '설계', assignee: { member_id: 'm1' } } as Partial<WorkItem>,
  );
  const b = item(
    '1.2',
    {
      'wbs.level': '마일스톤',
      'wbs.parent': '1',
      'wbs.start_plan': '2026-12-04',
      'wbs.due': '2026-12-04',
    },
    {
      phase: '설계',
      predecessors: [{ id: '1.1', wbs_no: '1.1', kind: '실행 선행' }],
    } as Partial<WorkItem>,
  );
  const steps = workSteps([top, a, b]);
  expect(steps.map((step) => [step.id, step.done, step.value])).toEqual([
    ['w0', true, '단계가 빈 맨 위 작업 0'],
    ['w1', true, '작업 3'],
    ['w2', true, '앞뒤가 없는 작업 0'],
    ['w5', true, '담당 없는 작업 패키지 0'],
    ['w3', true, '시작이나 끝이 없는 작업 0'],
    ['w4', true, '마일스톤 1'],
    ['w6', false, '기준 일정 0'],
  ]);
  // 이은 선을 지우면 두 작업이 앞뒤 없음, 마감을 지우면 일정 잡기가 미완
  const loose = workSteps([
    top,
    { ...a, field_values: { ...a.field_values, 'wbs.due': '' } },
    { ...b, predecessors: [] },
  ]);
  expect(loose.find((step) => step.id === 'w2')?.value).toBe('앞뒤가 없는 작업 2');
  expect(loose.find((step) => step.id === 'w3')?.done).toBe(false);
});
