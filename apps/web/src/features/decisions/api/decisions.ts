import { useQuery } from '@tanstack/react-query';

import { getProjectsProjectIdRecordsOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import {
  postProjectsProjectIdRecords,
  postRecordsRecordIdDelete,
  postRecordsRecordIdRestore,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import { useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions, useQ } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';
import { KIND } from '../model/decisions';

export interface DecisionListQuery {
  keyword: string;
  /** 보이는 상태로 거르기(없으면 거르지 않음) */
  status: string;
  /** 담당 구성원으로 거르기 */
  owner: string;
  /** 끄면 지금 유효한 결정만 — 전부 대체 · 반려 · 폐기를 뺀다 */
  all: boolean;
  sort: string;
  page: number;
  size: 25 | 50 | 100;
}

/** 상태 거르기에서 고르는 대체 표시 — 다른 결정이 바꿨거나(일부 · 전부 대체) 바꾸려고 올라온 것(대체 예정) */
export const SUPERSEDE_VALUES = ['일부 대체', '전부 대체', '대체 예정'] as const;

/** 목록 조건을 열 규칙으로 — 상태 칸의 「일부 대체 · 전부 대체」는 대체 표시 열로 거른다 */
export function listFilters(query: Pick<DecisionListQuery, 'status' | 'owner' | 'all'>): string[] {
  const filters: string[] = [];
  const superseded = (SUPERSEDE_VALUES as readonly string[]).includes(query.status);
  if (superseded) filters.push('superseded:eq:' + query.status);
  else if (query.status) filters.push('dec.status:eq:' + query.status);
  if (query.owner) filters.push('dec.owner:eq:' + query.owner);
  if (!query.all && !superseded) {
    filters.push('superseded:ne:전부 대체');
    if (!query.status) filters.push('dec.status:in:제안,승인');
  }
  return filters;
}

/** 결정 목록 — 서버 쪽 찾기 · 거르기 · 정렬 · 쪽 나누기 */
export function useDecisions(projectId: string, query: DecisionListQuery, enabled = true) {
  const filter = listFilters(query);
  return useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_decisions', {
      path: { project_id: projectId },
      query: {
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(filter.length ? { filter } : {}),
        sort: query.sort,
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

/** 수만 읽는 목록 조회 — 가장 작은 쪽(25줄) 한 번, 전체 수만 쓴다 */
function useDecisionTotal(projectId: string, filter: string[]) {
  const query = useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_decisions', {
      path: { project_id: projectId },
      query: { ...(filter.length ? { filter } : {}), sort: 'no', page: 1, size: 25 },
    }),
    retry: false,
  });
  return query.data?.total;
}

/**
 * 결정 기록의 수 — 유효(기본 거르기) · 전체 · 상태마다 · 대체 표시마다. 조회 8번(쪽 25줄 하나씩)이고 같은 조건은 화면끼리 캐시를 함께 쓴다.
 * 볼 권한이 닿는 기록만 센다(서버 판정).
 */
export function useDecisionCounts(projectId: string) {
  const valid = useDecisionTotal(projectId, listFilters({ status: '', owner: '', all: false }));
  const all = useDecisionTotal(projectId, []);
  const proposed = useDecisionTotal(projectId, ['dec.status:eq:제안']);
  const approved = useDecisionTotal(projectId, ['dec.status:eq:승인']);
  const rejected = useDecisionTotal(projectId, ['dec.status:eq:반려']);
  const discarded = useDecisionTotal(projectId, ['dec.status:eq:폐기']);
  const partly = useDecisionTotal(projectId, ['superseded:eq:일부 대체']);
  const fully = useDecisionTotal(projectId, ['superseded:eq:전부 대체']);
  return {
    valid,
    all,
    byStatus: { 제안: proposed, 승인: approved, 반려: rejected, 폐기: discarded },
    bySupersede: { '일부 대체': partly, '전부 대체': fully },
  };
}

/** 고를 결정 — 대체 · 보완으로 이을 상대를 번호나 제목으로 찾는다(대체 표시와 함께) */
export function useDecisionChoices(projectId: string, keyword: string) {
  return useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_decisions', {
      path: { project_id: projectId },
      query: { ...(keyword.trim() ? { q: keyword.trim() } : {}), page: 1, size: 25 },
    }),
    retry: false,
  });
}

/** 휴지통의 결정 — 옮긴 때가 늦은 것부터 */
export function useDecisionTrash(projectId: string, page: number, enabled: boolean) {
  return useQuery({
    ...getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind: KIND, trash: true, sort: '-trashed_at', page, size: 25 },
    }),
    enabled,
  });
}

/** 프로젝트 구성원 — 구성원 ID → 이름(역할마다 여러 줄이 와도 하나) */
export function useDecisionMembers(projectId: string) {
  const members = useQ('Q-0019-19', { path: { project_id: projectId } }, { retry: false });
  const names = new Map<string, string>();
  for (const row of members.data?.items ?? [])
    if (row.mem_id && !names.has(row.mem_id)) names.set(row.mem_id, row.member_name ?? '');
  return { names, loaded: members.data !== undefined, isError: members.isError };
}

/** 결정을 쓴 뒤 다시 읽을 것 */
export function useDecisionRefresh(projectId: string, recordId?: string) {
  return useWriteInvalidation(
    [
      'post_projects_project_id_records',
      'put_records_record_id',
      'post_approvals',
      'post_projects_project_id_change_requests',
      'post_records_record_id_delete',
      'post_records_record_id_restore',
      'post_trace_links',
      'post_trace_links_trace_link_id_end',
    ],
    { project_id: projectId, record_id: recordId },
  );
}

/** 결정 만들기 — 버전 1, 번호와 조항 번호는 서버가 매기고 상태는 「제안」으로 시작한다 */
export async function createDecision(
  projectId: string,
  title: string,
  fieldValues: Record<string, unknown>,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdRecords({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: { kind: KIND, title: title.trim(), field_values: fieldValues },
    throwOnError: true,
  });
  if (!data.id) throw new Error('만든 결정의 ID가 응답에 없다');
  return data.id;
}

/** 결정 고치기 — 덮어쓰지 않고 새 버전이 된다. 내가 본 버전을 함께 보낸다(그 사이 바뀌었으면 서버가 거부) */
export async function saveDecision(
  recordId: string,
  baseVersion: number,
  title: string,
  fieldValues: Record<string, unknown>,
  requestKey: string,
): Promise<void> {
  await putRecordsRecordId({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: { base_version: baseVersion, title: title.trim(), field_values: fieldValues },
    throwOnError: true,
  });
}

/** 지우기 — 승인된 적이 없으면 휴지통으로, 있으면 범위에서 뺀다(상태 폐기의 새 버전). 서버가 가른다 */
export async function removeDecision(recordId: string, version: number): Promise<void> {
  await postRecordsRecordIdDelete({
    headers: writeHeaders(crypto.randomUUID()),
    path: { record_id: recordId },
    body: { base_version: version },
    throwOnError: true,
  });
}

/** 복원 — 휴지통에서 꺼내거나 범위에서 뺀 것을 되돌린다 */
export async function restoreDecision(recordId: string, version: number): Promise<void> {
  await postRecordsRecordIdRestore({
    headers: writeHeaders(crypto.randomUUID()),
    path: { record_id: recordId },
    body: { base_version: version },
    throwOnError: true,
  });
}
