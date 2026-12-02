import type {
  FieldValuesReq,
  GetProjectsProjectIdRequirementsResponse,
} from '../../../shared/api/generated/types.gen';

/** 요구 표의 한 줄 */
export type RequirementRow = GetProjectsProjectIdRequirementsResponse['items'][number];

/** 수용 기준 줄 */
export type CriteriaLine = NonNullable<FieldValuesReq['aci_lines']>[number];

export type RequirementClass = FieldValuesReq['req.class'];
export type RequirementStatus = FieldValuesReq['req.status'];

/** 편집 패널의 칸 */
export interface RequirementDraft {
  title: string;
  kind: RequirementClass;
  /** 기능 영역(묶음)의 ID */
  areaId: string;
  status: RequirementStatus;
  solution: string;
  memo: string;
  order?: number;
  gitLink?: string;
  warnAck?: boolean;
  /** 설명 — 기록의 공통 칸(값 묶음 밖) */
  description?: string;
  /** 적용 분야 — 여럿 */
  fields?: ApplicableField[];
  /** 아키텍처 대상(드라이버) 지정 — 사람이 건드리지 않았으면 비운다(고치기에서 보내지 않음) */
  driver?: boolean;
}

export type ApplicableField = NonNullable<FieldValuesReq['rqa.area']>[number];
export const APPLICABLE_FIELDS: readonly ApplicableField[] = ['데이터', '보안', '성능'];

/** 서버가 준 값 묶음을 요구 종류의 모양으로 읽는다 — 모르는 값이면 기본값 */
export function readFieldValues(values: unknown): Partial<FieldValuesReq> {
  return typeof values === 'object' && values !== null ? (values as Partial<FieldValuesReq>) : {};
}

/**
 * 편집한 칸을 저장할 값 묶음으로 만든다.
 * 패널이 다루지 않는 칸(묶음 안 순서 · 수용 기준 줄)은 앞 버전의 값을 그대로 싣는다 — 빠뜨리면 새 버전에서 사라진다.
 */
export function toFieldValues(
  draft: RequirementDraft,
  before: Partial<FieldValuesReq> = {},
): FieldValuesReq {
  const solution = draft.solution.trim();
  const memo = draft.memo.trim();
  // 아키텍처 대상은 사람이 정했을 때만 싣는다 — 빼면 서버가 앞 값을 지킨다(「미확인」이 「아니오」로 바뀌지 않게)
  const kept = { ...before };
  delete kept['req.driver'];
  return {
    ...kept,
    'req.class': draft.kind,
    'req.status': draft.status,
    'req.group': draft.areaId,
    'req.order': draft.order ?? before['req.order'] ?? 1,
    'req.solution': solution || undefined,
    'req.memo': memo || undefined,
    ...(draft.driver !== undefined ? { 'req.driver': draft.driver } : {}),
    'rqa.area': draft.fields ?? before['rqa.area'] ?? [],
  };
}

/** 새 수용 기준 줄 — 줄 ID는 서버가 매긴다. 줄 번호는 지금 줄 수의 다음(이미 쓴 번호면 그 다음 빈 번호) */
export function newCriteriaLine(text: string, existing: readonly CriteriaLine[]): CriteriaLine {
  const used = new Set(existing.map((line) => line['aci.line_no']));
  let next = existing.length + 1;
  while (used.has(String(next))) next += 1;
  return {
    'aci.text': text.trim(),
    'aci.line_no': String(next),
    'aci.line_kind': '수용 기준',
    'aci.release': 'R1',
    'aci.moscow': '필수',
    'aci.cleanup': '정리 전',
  };
}

/** 생성기가 비어 있는 object 형을 생략하므로 계약의 값 묶음을 따로 읽는다 */
export function fieldValuesOf(record: object): unknown {
  return (record as { field_values?: unknown }).field_values;
}

/** 수용 기준 줄 수 — 목록은 줄을 싣지 않고 수만 싣는다 */
export function criteriaCount(row: {
  line_counts?: Record<string, number>;
  aci_line_count?: number;
}): number {
  return row.aci_line_count ?? row.line_counts?.['aci_lines'] ?? 0;
}

/** 지금 버전이 승인본인가 — 승인본은 고칠 수 없고 변경 요청으로 바꾼다 */
export function isApprovedState(state: string): boolean {
  return state === '승인';
}

/** 찾은 곳 — 이름 · 설명 · 수용 기준 줄(줄 수) */
export function matchPlaces(
  matches: ReadonlyArray<{ field: 'title' | 'description' | 'aci.text'; line_id?: number }>,
): string {
  const lines = matches.filter((match) => match.field === 'aci.text').length;
  return [
    matches.some((match) => match.field === 'title') ? '이름' : null,
    matches.some((match) => match.field === 'description') ? '설명' : null,
    lines ? `수용 기준 줄 ${lines}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
