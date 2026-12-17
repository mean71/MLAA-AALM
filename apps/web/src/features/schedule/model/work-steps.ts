import { valuesOf } from '../../foundation/records';
import type { WorkItem } from '../../../shared/api/generated/types.gen';

/** 차례가 가리키는 곳 — 같은 화면의 보기(또는 아직 없는 화면이면 없음) */
export type StepGo = 'table' | 'net' | 'gantt' | 'raci' | null;

export interface WorkStep {
  id: string;
  label: string;
  /** 완료 기준 — 사람이 읽는 글 */
  rule: string;
  /** 지금 센 값 — 사람이 읽는 글 */
  value: string;
  done: boolean;
  go: StepGo;
}

const level = (item: WorkItem) => valuesOf(item)['wbs.level'];
const filled = (value: unknown) => typeof value === 'string' && value !== '';

/**
 * WBS · 일정의 차례 일곱(메뉴 차례 설계 — 단계 정하기 · 작업 나누기 · 앞뒤 잇기 · 담당 정하기 · 일정 잡기 · 마일스톤 정하기 · 기준 일정 정하기).
 * 상태는 사람이 적지 않고 지금 작업 자료에서 센다. 기준선은 아직 읽을 곳이 없어 늘 미완으로 센다.
 * 앞뒤 잇기 · 일정 잡기는 묶음(요약) 줄을 빼고 센다 — 요약의 기간과 선은 아래 작업에서 오므로
 */
export function workSteps(items: readonly WorkItem[], baselines = 0): WorkStep[] {
  const work = items.filter((item) => level(item) !== '요약');
  const linked = new Set<string>();
  for (const item of items)
    for (const before of item.predecessors ?? []) {
      linked.add(before.id);
      linked.add(item.id);
    }
  const noPhase = items.filter((item) => !filled(valuesOf(item)['wbs.parent']) && !item.phase);
  const loose = work.filter((item) => !linked.has(item.id));
  const noOwner = items.filter((item) => level(item) === '작업 패키지' && !item.assignee);
  const undated = work.filter((item) => {
    const values = valuesOf(item);
    return !filled(values['wbs.start_plan']) || !filled(values['wbs.due']);
  });
  const milestones = items.filter((item) => level(item) === '마일스톤');
  return [
    {
      id: 'w0',
      label: '단계 정하기',
      rule: '단계가 비어 있는 맨 위 작업이 0',
      value: `단계가 빈 맨 위 작업 ${noPhase.length}`,
      done: items.length > 0 && noPhase.length === 0,
      go: 'table',
    },
    {
      id: 'w1',
      label: '작업 나누기',
      rule: '작업이 하나 이상',
      value: `작업 ${items.length}`,
      done: items.length > 0,
      go: 'table',
    },
    {
      id: 'w2',
      label: '앞뒤 잇기',
      rule: '앞 작업도 뒤 작업도 없는 작업이 0(요약 줄 빼고)',
      value: `앞뒤가 없는 작업 ${loose.length}`,
      done: work.length > 0 && loose.length === 0,
      go: 'net',
    },
    {
      id: 'w5',
      label: '담당 정하기',
      rule: '담당이 없는 작업 패키지가 0',
      value: `담당 없는 작업 패키지 ${noOwner.length}`,
      done: items.length > 0 && noOwner.length === 0,
      go: 'raci',
    },
    {
      id: 'w3',
      label: '일정 잡기',
      rule: '시작과 끝이 없는 작업이 0(요약 줄 빼고)',
      value: `시작이나 끝이 없는 작업 ${undated.length}`,
      done: work.length > 0 && undated.length === 0,
      go: 'gantt',
    },
    {
      id: 'w4',
      label: '마일스톤 정하기',
      rule: '마일스톤이 하나 이상',
      value: `마일스톤 ${milestones.length}`,
      done: milestones.length > 0,
      go: 'gantt',
    },
    {
      id: 'w6',
      label: '기준 일정 정하기',
      rule: '종류가 기준 일정인 기준선이 하나 이상',
      value: `기준 일정 ${baselines}`,
      done: baselines > 0,
      go: null,
    },
  ];
}
