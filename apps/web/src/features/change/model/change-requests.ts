import type {
  FieldPath,
  GetChangeRequestsChangeRequestIdResponse,
  GetProjectsProjectIdChangeRequestsResponse,
} from '../../../shared/api/generated/types.gen';

import { t, type MessageKey } from '../../../shared/i18n/t';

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

/** 칸의 화면 이름 — 기록 종류 정의(요구 · 기능 영역 · 딸린 줄)의 모든 칸. 화면에 칸 키를 내지 않는다 */
const FIELD_LABELS: Readonly<Record<string, MessageKey>> = {
  title: 'req.field.name',
  description: 'fld.description',
  git_link: 'fld.gitLink',
  'req.class': 'req.field.kind',
  'req.status': 'req.field.status',
  'req.group': 'req.field.area',
  'req.order': 'fld.order',
  'req.solution': 'req.field.solution',
  'req.memo': 'req.field.memo',
  'rqa.area': 'fld.domain',
  'req.driver': 'fld.driver',
  'rg.no': 'fld.area.no',
  'rg.status': 'fld.area.status',
  'rg.abbr': 'fld.area.abbr',
  'rg.parent': 'fld.area.parent',
  'rg.order': 'fld.order',
  aci_lines: 'fld.lines',
  'aci.text': 'fld.line.text',
  'aci.line_no': 'fld.line.no',
  'aci.line_kind': 'fld.line.kind',
  'aci.release': 'fld.line.release',
  'aci.moscow': 'fld.line.moscow',
  'aci.cleanup': 'fld.line.cleanup',
  'aci.release_reason': 'fld.line.releaseReason',
  'aci.moscow_reason': 'fld.line.moscowReason',
  verify_methods: 'fld.line.verify',
};

/** 칸의 화면 이름 — 모르는 칸은 null */
export function fieldLabelKey(field: string): MessageKey | null {
  return FIELD_LABELS[field] ?? null;
}

/** 줄 묶음(딸린 줄 하나)인가 — 줄 본문 칸이 있으면 줄이다 */
export function isLine(value: unknown): value is Readonly<Record<string, unknown>> {
  return (
    typeof value === 'object' && value !== null && !Array.isArray(value) && 'aci.text' in value
  );
}

/** 줄의 사람이 읽는 이름 — 「수용 기준 1-2」(줄 구분 + 하위 번호) */
export function lineName(line: Readonly<Record<string, unknown>>): string {
  const kind = typeof line['aci.line_kind'] === 'string' ? line['aci.line_kind'] : t('fld.line');
  const no = typeof line['aci.line_no'] === 'string' ? line['aci.line_no'] : '';
  return `${kind} ${no}`.trim();
}

/** 화면에 내지 않는 줄의 칸 — 줄 ID · 화면이 붙인 임시 열쇠 */
const HIDDEN_KEYS = new Set(['line_id', 'client_line_key']);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 값을 사람이 읽는 글로 — 빈 값은 빈 글, 목록은 「 · 」로, 예 · 아니오, 딸린 줄은 본문과 우선순위 · 중요도 · 검증 방법.
 * names를 주면 기록 ID(기능 영역 등)를 그 이름으로 바꾼다 — 이름을 모르면 「기록」으로 갈음하고 ID는 내지 않는다.
 */
export function valueText(value: unknown, names?: (id: string) => string | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return UUID.test(value) ? (names?.(value) ?? t('fld.record')) : value;
  }
  if (typeof value === 'boolean') {
    return t(value ? 'fld.yes' : 'fld.no');
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => valueText(item, names)).join(' · ');
  }
  if (typeof value === 'object') {
    const record = value as Readonly<Record<string, unknown>>;
    if (isLine(record)) {
      const details = (['aci.release', 'aci.moscow', 'verify_methods'] as const)
        // 우선순위를 비운 줄은 「미정」으로 보인다(서버는 빈 칸을 빼고 낸다)
        .map(
          (key) =>
            [
              key,
              key === 'aci.release' && record[key] == null ? '미정' : valueText(record[key]),
            ] as const,
        )
        .filter(([, text]) => text !== '')
        .map(([key, text]) => `${t(FIELD_LABELS[key]!)} ${text}`);
      const text = valueText(record['aci.text']);
      return details.length ? `${text} — ${details.join(' · ')}` : text;
    }
    return Object.entries(record)
      .filter(([key]) => !HIDDEN_KEYS.has(key))
      .map(([key, item]) => {
        const label = fieldLabelKey(key);
        return `${label ? t(label) : t('fld.other')} ${valueText(item, names)}`;
      })
      .join(' · ');
  }
  return String(value);
}

/** 바뀌는 칸 하나의 값 — 줄의 우선순위 칸이 비면 「미정」 */
export function changedValueText(
  field: string | null | undefined,
  value: unknown,
  names?: (id: string) => string | undefined,
): string {
  if (field === 'aci.release' && (value === null || value === undefined)) return '미정';
  return valueText(value, names);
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

/** 글로 적은 칸 경로(「배열#줄 ID#칸」 — 추적 링크의 출발 칸 등)를 칸 경로 구조로 */
export function pathOf(text: string): FieldPath {
  const parts = text.split('#');
  if (parts.length !== 3) return { field: text };
  const lineId = Number(parts[1]);
  return {
    array: parts[0],
    ...(parts[2] ? { field: parts[2] } : {}),
    ...(parts[1] && Number.isInteger(lineId) ? { line_id: lineId } : {}),
  };
}

/** 기록 종류의 화면 이름 — 요구사항 문서(데이터 정의의 이름)는 화면에서 기능 영역이다 */
export function kindName(kind: string): string {
  if (kind === '요구사항 문서') return t('req.field.area');
  // 기록 종류 이름 「색인」은 계약 값 — 화면 글은 실무 낱말 「인덱스」
  return kind === '색인' ? '인덱스' : kind;
}

/** 줄 ID로 줄을 찾는 함수 — 대상 기록의 본 버전 · 지금 버전에서 찾는다 */
export type LineLookup = (
  array: string,
  lineId: number,
) => Readonly<Record<string, unknown>> | undefined;

/** 기록 값 묶음에서 줄 ID로 줄을 찾는 함수를 만든다 — 앞의 묶음에서 먼저 찾는다 */
export function lineLookup(
  ...sources: ReadonlyArray<Readonly<Record<string, unknown>> | undefined>
): LineLookup {
  return (array, lineId) => {
    for (const values of sources) {
      const lines = values?.[array];
      if (!Array.isArray(lines)) continue;
      const found = lines.find(
        (line: unknown) =>
          typeof line === 'object' &&
          line !== null &&
          (line as Record<string, unknown>)['line_id'] === lineId,
      ) as Readonly<Record<string, unknown>> | undefined;
      if (found) return found;
    }
    return undefined;
  };
}

/**
 * 칸 하나의 화면 이름 — 머리의 칸은 칸 이름, 줄의 칸은 「수용 기준 1-2 · 중요도」, 줄 하나는 「수용 기준 1-2」,
 * 새 줄은 「새 줄 · 수용 기준 3」. 줄 ID · 칸 키는 내지 않는다 — 줄을 찾지 못하면 「수용 기준 · 업무 규칙 줄」.
 */
export function changeFieldName(
  change: FieldChange,
  label: (key: MessageKey) => string,
  lines?: LineLookup,
): string {
  const { field, array } = change.path;
  const fieldName = (key: string) => {
    const found = fieldLabelKey(key);
    return found ? label(found) : label('fld.other');
  };
  if (!array) return fieldName(field ?? '');
  const arrayName = fieldName(array);
  const lineId = change.path.line_id;
  const line =
    (lineId !== undefined ? lines?.(array, lineId) : undefined) ??
    (isLine(change.old) ? change.old : isLine(change.new_value) ? change.new_value : undefined);
  const lineText = line ? lineName(line) : `${arrayName} ${label('fld.line')}`;
  if (change.path.client_line_key !== undefined) {
    // 번호 없이 올린 새 줄 — 번호는 반영할 때 서버가 매긴다
    const numbered = line && typeof line['aci.line_no'] === 'string';
    return `${label('fld.line.new')} · ${lineText}${numbered || !line ? '' : ` · ${label('fld.line.no.pending')}`}`;
  }
  if (lineId === undefined) return arrayName;
  return field ? `${lineText} · ${fieldName(field)}` : lineText;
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
