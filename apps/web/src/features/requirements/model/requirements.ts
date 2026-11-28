import {
  postProjectsProjectIdRecords,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import type { FieldValuesReq, RecordView } from '../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../shared/api/write-headers';

/** 요구 표의 한 줄 */
export type RequirementRow = RecordView;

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
}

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
  return {
    ...before,
    'req.class': draft.kind,
    'req.status': draft.status,
    'req.group': draft.areaId,
    'req.order': draft.order ?? before['req.order'] ?? 1,
    'req.solution': solution || undefined,
    'req.memo': memo || undefined,
  };
}

/** 새 수용 기준 줄 — 줄 ID는 서버가 매긴다. 줄 번호는 지금 줄 수의 다음 */
export function newCriteriaLine(text: string, existing: readonly CriteriaLine[]): CriteriaLine {
  return {
    'aci.text': text.trim(),
    'aci.line_no': String(existing.length + 1),
    'aci.line_kind': '수용 기준',
    'aci.release': 'R1',
    'aci.moscow': '필수',
    'aci.cleanup': '정리 전',
  };
}

/** 요구 만들기 — 버전 1, 번호는 서버가 매긴다 */
export async function createRequirement(
  projectId: string,
  draft: RequirementDraft,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdRecords({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      kind: '요구',
      title: draft.title.trim(),
      field_values: toFieldValues(draft),
      ...(draft.gitLink ? { git_link: draft.gitLink.trim() } : {}),
      ...(draft.warnAck ? { warn_ack: true } : {}),
    },
    throwOnError: true,
  });
  if (!data.id) {
    throw new Error('만든 요구의 ID가 응답에 없다');
  }
  return data.id;
}

/**
 * 요구 고치기 — 덮어쓰지 않고 새 버전이 된다.
 * 내가 본 버전을 함께 보낸다: 그 사이 다른 사람이 고쳤으면 서버가 거부한다.
 */
export async function saveRequirementVersion(
  recordId: string,
  baseVersion: number,
  title: string,
  fieldValues: FieldValuesReq,
  requestKey: string,
  options: { git_link?: string; warn_ack?: boolean } = {},
): Promise<void> {
  await putRecordsRecordId({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: { base_version: baseVersion, title: title.trim(), field_values: fieldValues, ...options },
    throwOnError: true,
  });
}

/** 생성기가 비어 있는 object 형을 생략하므로 계약의 값 묶음을 따로 읽는다 */
export function fieldValuesOf(record: object): unknown {
  return (record as { field_values?: unknown }).field_values;
}

/** 수용 기준 줄 수 — 목록은 줄을 싣지 않고 수만 싣는다 */
export function criteriaCount(row: Pick<RecordView, 'line_counts'>): number {
  return row.line_counts?.['aci_lines'] ?? 0;
}

/** 지금 버전이 승인본인가 — 승인본은 고칠 수 없고 변경 요청으로 바꾼다 */
export function isApprovedState(state: string): boolean {
  return state === '승인';
}
