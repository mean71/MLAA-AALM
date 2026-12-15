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
  /** 빈 글 = 분류 미정 */
  kind: NonNullable<RequirementClass> | '';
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
  // 분류를 비우면 값 묶음에서 뺀다(분류 미정)
  delete kept['req.class'];
  return {
    ...kept,
    ...(draft.kind ? { 'req.class': draft.kind } : {}),
    'req.status': draft.status,
    'req.group': draft.areaId,
    'req.order': draft.order ?? before['req.order'] ?? 1,
    'req.solution': solution || undefined,
    'req.memo': memo || undefined,
    ...(draft.driver !== undefined ? { 'req.driver': draft.driver } : {}),
    'rqa.area': draft.fields ?? before['rqa.area'] ?? [],
  };
}

/** 수용 기준 줄의 검증 방법 — 여럿을 고를 수 있고 비워 둘 수 있다 */
export const VERIFY_METHODS = ['시험', '검토(인스펙션)', '시연', '분석'] as const;

/** 목록에서 거르는 줄 우선순위(구현 차례) — 1 · 2 · 3과 「미정」(비운 줄). 4 이상인 줄은 줄 표에서 본다 */
export const ORDER_FILTER_CHOICES = ['1', '2', '3', '미정'] as const;

const ORDER_WORDS: Readonly<Record<string, string>> = { '1': '먼저', '2': '다음', '3': '그 뒤' };

/** 우선순위(구현 차례)를 고르는 칸 · 줄 보기의 글 — 「1 먼저」. 그 밖의 순번과 「미정」은 그대로 */
export function orderText(value: string): string {
  return ORDER_WORDS[value] ? `${value} ${ORDER_WORDS[value]}` : value;
}

/** 줄에서 고르는 우선순위 — 「1 · 2 · 3」. 이미 그 밖의 순번이면 그 값도 고를 거리에 든다(「미정」은 고르지 않는다) */
export function lineOrderChoices(current: number | undefined): string[] {
  const value = current === undefined ? undefined : String(current);
  const choices = ['1', '2', '3'];
  if (value && !choices.includes(value)) choices.push(value);
  return choices;
}

/**
 * 새 수용 기준 줄 — 줄 ID와 번호는 서버가 매긴다(번호를 보내지 않는다. 걷어낸 줄의 번호를 다시 쓰지 않게 서버가
 * 그 요구에서 쓴 가장 큰 번호의 다음을 준다).
 */
export function newCriteriaLine(text: string): CriteriaLine {
  return {
    'aci.text': text.trim(),
    'aci.line_kind': '수용 기준',
    // 업무 규칙 줄의 값 — 수용 기준 줄은 화면에서 고른 중요도로 덮는다
    'aci.moscow': '필수',
    'aci.cleanup': '정리됨',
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

/** 중요도 — 앞일수록 높다 */
export const PRIORITY_ORDER = ['필수', '권장', '선택', '제외'] as const;
export type Priority = (typeof PRIORITY_ORDER)[number];

/** 중요도를 셀 수용 기준 줄이 없을 때 */
export const PRIORITY_EMPTY = '없음 — 수용 기준 줄이 없다';

/**
 * 요구의 중요도 — 그 버전의 수용 기준 줄 중요도 가운데 가장 높은 것(목록의 중요도 열과 같은 계산). 줄의
 * 우선순위(구현 차례)는 조건이 아니다. 요구에 따로 적는 값이 아니며, 셀 줄이 없으면 undefined
 */
export function requirementPriority(
  lines: readonly CriteriaLine[] | undefined,
): Priority | undefined {
  let best: number | undefined;
  for (const line of lines ?? []) {
    if (line['aci.line_kind'] !== '수용 기준') continue;
    const rank = PRIORITY_ORDER.indexOf(line['aci.moscow'] as Priority);
    if (rank >= 0 && (best === undefined || rank < best)) best = rank;
  }
  return best === undefined ? undefined : PRIORITY_ORDER[best];
}

/**
 * 요구 상태 — 입력 값은 후보 · 보류 · 폐기, 「승인」은 지금 버전이 승인본이라는 사실의 계산(저장하지 않는다).
 * 요구 목록 · 상세 · 요구사항 정의서 · 요구사항 추적표가 같은 식으로 보인다.
 */
export type RequirementState = '후보' | '승인' | '보류' | '폐기';

export function requirementState(row: {
  version: number | null | undefined;
  approved_version?: number | null;
  field_values?: unknown;
}): RequirementState {
  const status = readFieldValues(fieldValuesOf(row))['req.status'];
  if (status === '보류' || status === '폐기') return status;
  return row.approved_version != null && row.approved_version === row.version ? '승인' : '후보';
}

/** 요구 상태의 색 — 글과 함께 보인다(색만으로 가르지 않는다) */
export const REQUIREMENT_STATE_TONE = {
  후보: 'info',
  승인: 'success',
  보류: 'warning',
  폐기: 'neutral',
} as const satisfies Record<RequirementState, string>;
