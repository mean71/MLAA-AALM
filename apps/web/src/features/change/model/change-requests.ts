import type {
  FieldPath,
  GetChangeRequestsChangeRequestIdResponse,
  GetProjectsProjectIdChangeRequestsResponse,
} from '../../../shared/api/generated/types.gen';

import type { MessageKey } from '../../../shared/i18n/t';

/** 바뀌는 칸 하나 — 어느 칸을, 무엇에서 무엇으로 */
export interface FieldChange {
  path: FieldPath;
  old?: unknown;
  new_value?: unknown;
}

/** 변경 요청이 묶은 기록 하나 — 요청이 본 버전과 바뀌는 칸들 */
export interface ChangeTarget {
  target_id: string;
  seen_ver: number;
  changes: FieldChange[];
}

/** 변경 요청 — 서버가 주는 모양 */
export interface ChangeRequest {
  id: string;
  status: string;
  acc_id: string;
  reason?: string;
  change_request_at: string;
  approval_at?: string;
  done_at?: string;
  apply_kind?: string;
  reject_reason?: string;
  targets: ChangeTarget[];
}

type ResponseTargets = NonNullable<GetChangeRequestsChangeRequestIdResponse['targets']>;

function targetsOf(targets: ResponseTargets | undefined): ChangeTarget[] {
  return (targets ?? []).flatMap((target) =>
    target.target_id && target.seen_ver
      ? [
          {
            target_id: target.target_id,
            seen_ver: target.seen_ver,
            changes: (target.changes ?? []).map((change) => ({
              ...change,
              path: change.path ?? {},
            })),
          },
        ]
      : [],
  );
}

export function asChangeRequest(data: GetChangeRequestsChangeRequestIdResponse): ChangeRequest {
  return {
    id: '',
    status: data.status ?? '',
    acc_id: data.acc_id ?? '',
    reason: data.reason,
    change_request_at: data.change_request_at ?? '',
    approval_at: data.approval_at,
    done_at: data.done_at,
    targets: targetsOf(data.targets),
  };
}

export function asChangeRequests(
  data: GetProjectsProjectIdChangeRequestsResponse | undefined,
): ChangeRequest[] {
  return (data?.items ?? []).map((row) => ({
    id: row.id ?? '',
    status: row.status ?? '',
    acc_id: row.acc_id ?? '',
    reason: row.reason,
    change_request_at: row.at ?? '',
    approval_at: row.approval_at,
    done_at: row.done_at,
    apply_kind: row.apply_kind,
    reject_reason: row.reject_reason,
    targets: targetsOf(row.targets),
  }));
}

export function isOpen(request: ChangeRequest): boolean {
  return request.status === '열림';
}

/**
 * 다시 올리기 — 요청이 그 기록에서 바꾸려던 칸 값(칸 키 → 새 값). 딸린 줄 · 배열 칸은 요구 편집이 다루지
 * 않아 옮기지 않고 그 수만 센다. 그 기록이 요청의 대상이 아니면 null.
 */
export function resubmitValues(
  request: ChangeRequest,
  targetId: string,
): { values: Record<string, unknown>; skipped: number } | null {
  const target = request.targets.find((item) => item.target_id === targetId);
  if (!target) return null;
  const values: Record<string, unknown> = {};
  let skipped = 0;
  for (const change of target.changes) {
    const field = change.path.field;
    if (!field || change.path.array || Array.isArray(change.new_value)) skipped += 1;
    else values[field] = change.new_value ?? undefined;
  }
  return { values, skipped };
}

/** 바뀌는 칸 수 — 대상 기록을 다 더한다 */
export function changeCount(request: ChangeRequest): number {
  return request.targets.reduce((sum, target) => sum + target.changes.length, 0);
}

const FIELD_LABELS: Readonly<Record<string, MessageKey>> = {
  title: 'req.field.name',
  'req.class': 'req.field.kind',
  'req.status': 'req.field.status',
  'req.group': 'req.field.area',
  'req.solution': 'req.field.solution',
  'req.memo': 'req.field.memo',
};

/** 칸의 화면 이름 — 모르는 칸은 null(칸 키를 그대로 보인다) */
export function fieldLabelKey(field: string): MessageKey | null {
  return FIELD_LABELS[field] ?? null;
}

/** 값을 글로 — 빈 값은 빈 글 */
export function valueText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function same(a: unknown, b: unknown): boolean {
  return valueText(a) === valueText(b);
}

/**
 * 승인본과 바꾸려는 값을 견주어 바뀌는 칸만 남긴다.
 * 딸린 줄(배열)은 여기서 다루지 않는다 — 칸 값만 견준다.
 */
export function diffFields(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): FieldChange[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => !Array.isArray(before[key]) && !Array.isArray(after[key]),
  );
  return keys
    .filter((key) => !same(before[key], after[key]))
    .map((key) => ({
      path: { field: key },
      old: before[key] ?? null,
      new_value: after[key] ?? null,
    }));
}

/**
 * 서버가 주는 요청 상태 — 목록의 조건으로 고르는 값.
 * 낡음: 닫히지 않았는데 대상 기록이 그새 바뀌어 반영할 수 없는 요청(서버 계산) — 다시 올린다
 */
export const CHANGE_STATUSES = ['열림', '낡음', '반영됨', '반려됨'] as const;

/** 상태 표지의 톤 — 열림은 진행, 낡음은 주의, 반영됨은 성공, 반려됨은 중립 */
export function statusTone(status: string): 'progress' | 'warning' | 'success' | 'neutral' {
  return status === '열림'
    ? 'progress'
    : status === '낡음'
      ? 'warning'
      : status === '반영됨'
        ? 'success'
        : 'neutral';
}

/** 칸 하나의 화면 이름 — 줄의 칸이면 「줄 n · 칸」 */
export function changeFieldName(change: FieldChange, label: (key: MessageKey) => string): string {
  const key = fieldLabelKey(change.path.field ?? change.path.array ?? '');
  const name = key ? label(key) : (change.path.field ?? change.path.array ?? '');
  return change.path.array ? `줄 ${change.path.line_id ?? ''} · ${name}` : name;
}

/** 바뀌는 칸의 종류 — 앞 값이 없으면 더함, 새 값이 없으면 뺌, 둘 다 있으면 고침 */
export function changeKind(change: FieldChange): '더함' | '뺌' | '고침' {
  const before = valueText(change.old);
  const after = valueText(change.new_value);
  return before === '' ? '더함' : after === '' ? '뺌' : '고침';
}

/**
 * 대상 기록을 여는 화면 — 종류에 맞는 주인 화면. 요구는 요구 상세, 기능 영역은 그 영역을 편집하는 요구사항 목록.
 * 여는 화면이 없는 종류는 null(번호만 보인다).
 */
export function recordPath(projectId: string, kind: string, recordId: string): string | null {
  const project = '/projects/' + encodeURIComponent(projectId);
  if (kind === '요구') return project + '/requirements/' + encodeURIComponent(recordId);
  if (kind === '요구사항 문서') return project + '/requirements';
  return null;
}
