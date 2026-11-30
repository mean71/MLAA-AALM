import { READ_CALLS } from '../../../shared/api/queries.generated';
import {
  postProjectsProjectIdRecords,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import type { FieldValuesReq } from '../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../shared/api/write-headers';
import { toFieldValues, type RequirementDraft } from '../model/requirements';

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
      ...(draft.gitLink?.trim() ? { git_link: draft.gitLink.trim() } : {}),
      ...(draft.description?.trim() ? { description: draft.description.trim() } : {}),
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
  options: { git_link?: string | null; description?: string | null; warn_ack?: boolean } = {},
): Promise<void> {
  await putRecordsRecordId({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: { base_version: baseVersion, title: title.trim(), field_values: fieldValues, ...options },
    throwOnError: true,
  });
}
export const readLatestRequirement = (recordId: string) =>
  READ_CALLS['Q-0023-02'].get_records_record_id({
    path: { record_id: recordId },
    throwOnError: true,
  });
