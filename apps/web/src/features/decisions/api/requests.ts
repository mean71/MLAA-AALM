import { useQuery } from '@tanstack/react-query';

import {
  postProjectsProjectIdJudgmentAnswers,
  postProjectsProjectIdRecords,
  postRecordsRecordIdJudgmentClose,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import type {
  GetProjectsProjectIdJudgmentItemsData,
  JudgmentAnswerResult,
  PostRecordsRecordIdJudgmentCloseData,
} from '../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions, useQ } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';
import { REQUEST_KIND } from '../model/requests';

type RequestStatus = NonNullable<
  NonNullable<GetProjectsProjectIdJudgmentItemsData['query']>['status']
>;

export interface RequestListQuery {
  keyword: string;
  status: string;
  category: string;
  type: string;
  page: number;
  size: 25 | 50 | 100;
}

export function useRequests(projectId: string, query: RequestListQuery, enabled = true) {
  const filter = [
    ...(query.category ? ['ji.class:eq:' + query.category] : []),
    ...(query.type ? ['ji.kind:eq:' + query.type] : []),
  ];
  return useQuery({
    ...qOptions('Q-0026-03', {
      path: { project_id: projectId },
      query: {
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(query.status ? { status: query.status as RequestStatus } : {}),
        ...(filter.length ? { filter } : {}),
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    retry: false,
    placeholderData: (previous) => previous,
  });
}

/** 상태 하나의 물음 — 현황의 수와 「이어지지 않은 물음」(가장 작은 쪽) */
export function useRequestsIn(projectId: string, status: string) {
  return useRequests(projectId, {
    keyword: '',
    status,
    category: '',
    type: '',
    page: 1,
    size: 25,
  });
}

/** 내가 답할 수 있는 열린 물음 — 답할 수 없는 사람에게는 빈 양식 */
export function useRequestForm(projectId: string) {
  return useQuery({
    ...qOptions('Q-0026-02', {
      path: { project_id: projectId },
    }),
    retry: false,
  });
}

/** 막는 작업으로 고를 작업 — 번호나 이름으로 찾는다 */
export function useBlockingWorks(projectId: string, keyword: string) {
  return useQ('Q-0012-01', {
    path: { project_id: projectId },
    query: { ...(keyword.trim() ? { q: keyword.trim() } : {}), page: 1, size: 100 },
  });
}

export function useRequestRefresh(projectId: string) {
  return useWriteInvalidation(
    [
      'post_projects_project_id_records',
      'put_records_record_id',
      'post_records_record_id_judgment_close',
      'post_projects_project_id_judgment_answers',
    ],
    { project_id: projectId },
  );
}

export async function createRequest(
  projectId: string,
  fieldValues: Record<string, unknown>,
  requestKey: string,
): Promise<void> {
  await postProjectsProjectIdRecords({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      kind: REQUEST_KIND,
      title: String(fieldValues['ji.question']).slice(0, 200),
      field_values: fieldValues,
    },
    throwOnError: true,
  });
}

export async function saveRequest(
  recordId: string,
  baseVersion: number,
  fieldValues: Record<string, unknown>,
  requestKey: string,
): Promise<void> {
  await putRecordsRecordId({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: {
      base_version: baseVersion,
      title: String(fieldValues['ji.question']).slice(0, 200),
      field_values: fieldValues,
    },
    throwOnError: true,
  });
}

/** 닫기(보류 · 대체 · 취소)와 보류 다시 열기(close = null) */
export async function closeRequest(
  recordId: string,
  baseVersion: number,
  close: string | null,
  reason: string,
): Promise<void> {
  await postRecordsRecordIdJudgmentClose({
    headers: writeHeaders(crypto.randomUUID()),
    path: { record_id: recordId },
    body: {
      base_version: baseVersion,
      close: close as PostRecordsRecordIdJudgmentCloseData['body']['close'],
      ...(close && reason.trim() ? { close_reason: reason.trim() } : {}),
    },
    throwOnError: true,
  });
}

export interface GivenAnswer {
  item_id: string;
  item_version: number;
  choice: number;
  utterance?: string;
}

export async function sendAnswers(
  projectId: string,
  answers: GivenAnswer[],
  requestKey: string,
): Promise<JudgmentAnswerResult> {
  const { data } = await postProjectsProjectIdJudgmentAnswers({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: { answers },
    throwOnError: true,
  });
  return data;
}
