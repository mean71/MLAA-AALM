import type { WorkItem } from '../../../shared/api/generated/types.gen';
import type { StatusTone } from '../../../shared/ui/base/status-badge';
import { DESCRIPTION_FIELD, valuesOf, type KindScreen } from '../../foundation/records';

/** 작업의 기록 종류(서버 종류 정의의 이름) */
export const WORK_KIND = 'WBS 요소';

export const LEVELS = ['요약', '작업 패키지', '마일스톤'] as const;
/** 사람이 고르는 상태 — 나머지 보이는 상태는 서비스가 계산한다 */
export const PICKED_STATUSES = ['진행 중', '완료', '차단'] as const;
/** 상태를 고르지 못하는 사람에게 보이는 까닭 */
export const STATUS_CHOOSER_NOTE = '상태는 이 작업의 담당과 프로젝트 관리자가 고릅니다';
export const SHOWN_STATUSES = [
  '차단',
  '승인 필요',
  '재확인 필요',
  '완료',
  '진행 중',
  '다음 예정',
  '준비 안 됨',
] as const;
export const DEPENDENCY_KINDS = ['실행 선행', '산출물 의존', '검증 의존'] as const;
/** 단계 — 맨 위 작업에서 고르고 아래 작업은 물려받는다(차례가 곧 단계의 차례) */
export const PHASES = ['기획·요구', '설계', '개발', '시험', '배포·운영', '관리'] as const;
/** 단계의 화면 이름 — 값은 그대로, 가운뎃점 둘레만 띄운다 */
export const phaseLabel = (phase: string | undefined): string =>
  phase ? phase.replace('·', ' · ') : '단계 없음';

/**
 * 작업의 종류 화면 정의 — 칸 이름과 빈 값의 뜻.
 * 미정(아직 정하지 않음)과 해당 없음(맨 위 작업의 상위)은 다른 말로 보인다.
 */
export const WORK_SCREEN: KindScreen = {
  kind: WORK_KIND,
  noun: '작업',
  fields: [
    { key: 'wbs.name', label: '작업 이름', type: 'text', required: true },
    {
      key: 'wbs.level',
      label: '계층',
      type: 'code',
      options: LEVELS,
      required: true,
      designId: 'PG-SCH-04-T1:level',
    },
    {
      key: 'wbs.parent',
      label: '상위 작업',
      type: 'id',
      empty: '해당 없음 — 맨 위 작업',
      designId: 'PG-SCH-04-T1:up',
    },
    {
      key: 'wbs.order',
      label: '형제 안 순서',
      type: 'integer',
      required: true,
      designId: 'PG-SCH-04-T1:ord',
    },
    {
      key: 'wbs.done',
      label: '완료 기준',
      type: 'text',
      multiline: true,
      empty: '없음 — 요약 작업은 하위 작업의 완료 기준으로 본다',
      designId: 'PG-SCH-04-T1:done',
    },
    {
      key: 'wbs.phase',
      label: '단계',
      type: 'code',
      options: PHASES,
      empty: '해당 없음 — 맨 위 작업에서 물려받는다',
    },
    { key: 'wbs.code', label: '작업 코드', type: 'text', empty: '없음' },
    { key: 'wbs.due', label: '마감', type: 'text', designId: 'PG-SCH-04-T1:due' },
    { key: 'wbs.start_plan', label: '시작 예정', type: 'text', designId: 'PG-SCH-04-T1:start' },
    { key: 'wbs.size', label: '추정 크기', type: 'text', designId: 'PG-SCH-04-T1:size' },
    {
      key: 'wbs.status',
      label: '고른 상태',
      type: 'code',
      options: PICKED_STATUSES,
      empty: '미정 — 고르지 않으면 계산한 상태만 보인다',
    },
  ],
  peekFields: ['wbs.level', 'wbs.done', 'wbs.start_plan', 'wbs.due'],
  detailFields: ['wbs.level', 'wbs.parent', 'wbs.order', 'wbs.done', DESCRIPTION_FIELD],
  lineArrays: [],
};

/** 보이는 상태의 색 — 문제(차단 · 재확인)는 눈에 띄게, 끝난 것은 차분하게 */
export function statusTone(status: string | undefined): StatusTone {
  switch (status) {
    case '차단':
      return 'danger';
    case '승인 필요':
    case '재확인 필요':
    case '사람 답변 대기':
      return 'warning';
    case '완료':
      return 'success';
    case '진행 중':
      return 'progress';
    case '다음 예정':
      return 'info';
    default:
      return 'neutral';
  }
}

/** 새 작업 · 고치기의 입력 */
export interface WorkDraft {
  name: string;
  level: string;
  parentId: string;
  order: string;
  done: string;
  startPlan: string;
  due: string;
  size: string;
  status: string;
  /** 맨 위 작업만 — 상위가 있으면 물려받아 싣지 않는다 */
  phase: string;
  /** 프로젝트 안에서 하나뿐인 작업 코드(다른 도구의 번호를 이을 때) */
  code: string;
  /** 가져올 때 실린 실제 시작 · 끝 — 화면에서 고치지 않고 그대로 잇는다 */
  actualStartSrc: string;
  actualEndSrc: string;
}

export const EMPTY_DRAFT: WorkDraft = {
  name: '',
  level: '작업 패키지',
  parentId: '',
  order: '1',
  done: '',
  startPlan: '',
  due: '',
  size: '',
  status: '',
  phase: '',
  code: '',
  actualStartSrc: '',
  actualEndSrc: '',
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export function draftOf(item: WorkItem): WorkDraft {
  const values = valuesOf(item);
  return {
    name: text(values['wbs.name']) || (item.title ?? ''),
    level: text(values['wbs.level']),
    parentId: text(values['wbs.parent']),
    order: typeof values['wbs.order'] === 'number' ? String(values['wbs.order']) : '1',
    done: text(values['wbs.done']),
    startPlan: text(values['wbs.start_plan']),
    due: text(values['wbs.due']),
    size: text(values['wbs.size']),
    status: text(values['wbs.status']),
    phase: text(values['wbs.phase']),
    code: text(values['wbs.code']),
    actualStartSrc: text(values['wbs.actual_start_src']),
    actualEndSrc: text(values['wbs.actual_end_src']),
  };
}

export type DraftErrors = Partial<Record<keyof WorkDraft, string>>;

/** 저장 전에 보는 검사 — 서버도 같은 것을 다시 본다 */
export function validateDraft(draft: WorkDraft): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.name.trim()) errors.name = '작업 이름을 적어 주세요';
  if (!draft.done.trim() && draft.level !== '요약')
    errors.done = '완료 기준을 적어 주세요 — 요약 작업만 비울 수 있습니다';
  if (!/^\d+$/.test(draft.order.trim()) || Number(draft.order) < 1)
    errors.order = '순서는 1 이상의 수로 적어 주세요';
  if (draft.startPlan && draft.due && draft.due < draft.startPlan)
    errors.due = '마감이 시작 예정보다 앞입니다';
  return errors;
}

/** 서버로 보내는 값 묶음 — 빈 칸은 싣지 않는다(미정) */
export function toFieldValues(draft: WorkDraft): Record<string, unknown> {
  const values: Record<string, unknown> = {
    'wbs.name': draft.name.trim(),
    'wbs.level': draft.level,
    'wbs.order': Number(draft.order),
  };
  if (draft.done.trim()) values['wbs.done'] = draft.done.trim();
  if (draft.parentId) values['wbs.parent'] = draft.parentId;
  else if (draft.phase) values['wbs.phase'] = draft.phase;
  if (draft.code.trim()) values['wbs.code'] = draft.code.trim();
  if (draft.actualStartSrc) values['wbs.actual_start_src'] = draft.actualStartSrc;
  if (draft.actualEndSrc) values['wbs.actual_end_src'] = draft.actualEndSrc;
  if (draft.startPlan) values['wbs.start_plan'] = draft.startPlan;
  if (draft.due) values['wbs.due'] = draft.due;
  if (draft.size.trim()) values['wbs.size'] = draft.size.trim();
  if (draft.status) values['wbs.status'] = draft.status;
  return values;
}

/** 변경 요청에 싣는 한 줄 — 칸 하나와 새 값(비우면 null) */
export interface WorkChange {
  path: { field: string };
  new_value: unknown;
}

/**
 * 승인된 작업을 고칠 때 — 승인본과 견주어 바뀐 칸만 변경 요청에 싣는다.
 * 작업 이름이 바뀌면 기록의 제목도 함께 바꾼다(직접 고칠 때와 같게).
 */
export function proposalChanges(before: WorkDraft, after: WorkDraft): WorkChange[] {
  const old = toFieldValues(before);
  const now = toFieldValues(after);
  const changes: WorkChange[] = [];
  for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
    if (old[key] === now[key]) continue;
    changes.push({ path: { field: key }, new_value: now[key] ?? null });
    if (key === 'wbs.name') changes.push({ path: { field: 'title' }, new_value: now[key] });
  }
  return changes;
}

/** 서버의 칸 경로를 입력 칸으로 */
export const FIELD_OF_PATH: Readonly<Record<string, keyof WorkDraft>> = {
  '/title': 'name',
  '/field_values/wbs.name': 'name',
  '/field_values/wbs.level': 'level',
  '/field_values/wbs.parent': 'parentId',
  '/field_values/wbs.order': 'order',
  '/field_values/wbs.done': 'done',
  '/field_values/wbs.start_plan': 'startPlan',
  '/field_values/wbs.due': 'due',
  '/field_values/wbs.size': 'size',
  '/field_values/wbs.status': 'status',
  '/field_values/wbs.phase': 'phase',
  '/field_values/wbs.code': 'code',
};

/** 연-월-일 글을 화면 공통 날짜 꼴로 — 시간대에 따라 하루가 밀리지 않게 그 날의 낮 12시로 읽는다 */
export function dayIso(value: unknown): string | undefined {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T12:00:00`
    : undefined;
}

/** 지금 판이 승인본인가 — 승인된 작업은 변경 요청으로만 바꾼다 */
export function isApproved(item: Pick<WorkItem, 'state'>): boolean {
  return item.state === '승인';
}

export function hasChildren(item: WorkItem): boolean {
  return (item.children_done ?? 0) + (item.children_left ?? 0) > 0;
}
