import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  postDependenciesDependencyIdEnd,
  postProjectsProjectIdRecords,
  postRecordsRecordIdDependencies,
  postTraceLinks,
  postTraceLinksTraceLinkIdEnd,
  putRecordsRecordId,
  putRecordsRecordIdAssignment,
} from '../../../shared/api/generated/sdk.gen';
import type { FieldValuesWbs, WorkItem } from '../../../shared/api/generated/types.gen';
import { qOptions, useQ } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';
import { proposeChange } from '../../change';
import { approveWithPasskey } from '../../foundation/auth';
import { WORK_KIND, type WorkChange } from '../model/work';

/** 작업 목록의 조건 — 거르기는 서버의 「열:eq:값」 꼴로 보낸다 */
export interface WorkListQuery {
  keyword?: string;
  /** 상위로 좁힘 — 'none'이면 맨 위 작업만, ID면 그 작업의 하위만, 없으면 좁히지 않는다 */
  parent?: string;
  status?: string;
  level?: string;
  /** 단계(맨 위 작업에서 물려받은 것 포함) */
  phase?: string;
  overdue?: boolean;
  assigneeId?: string;
  sort?: string;
  page: number;
  size: number;
}

function filters(query: WorkListQuery): string[] {
  const rules: string[] = [];
  if (query.parent) rules.push(`parent:eq:${query.parent}`);
  if (query.status) rules.push(`status:eq:${query.status}`);
  if (query.level) rules.push(`level:eq:${query.level}`);
  if (query.phase) rules.push(`phase:eq:${query.phase}`);
  if (query.overdue) rules.push('overdue:eq:true');
  if (query.assigneeId) rules.push(`assignee:eq:${query.assigneeId}`);
  return rules;
}

/** 작업 목록 조회의 인자 */
function listArgs(projectId: string, query: WorkListQuery) {
  const rules = filters(query);
  return {
    path: { project_id: projectId },
    query: {
      ...(query.keyword ? { q: query.keyword } : {}),
      ...(rules.length ? { filter: rules } : {}),
      ...(query.sort ? { sort: query.sort } : {}),
      page: query.page,
      size: query.size as 25 | 50 | 100,
    },
  };
}

/** 작업 목록 한 쪽 — 한 번에 쪽 크기만큼만 읽는다 */
export function useWorkItems(projectId: string, query: WorkListQuery, enabled = true) {
  return useQ('Q-0012-01', listArgs(projectId, query), { enabled });
}

/** 목록 조회 한 번에 읽는 가장 많은 작업 수 */
const READ_SIZE = 100;

/**
 * 조건에 맞는 작업 전부 — 목록 조회를 쪽 1부터 끝까지 나란히 읽어 WBS 번호 순으로 합친다.
 * 첫 쪽에서 모두 몇 건인지 알고 나머지 쪽을 한꺼번에 부른다. 앞 작업은 줄에 실려 온다
 */
export function useAllWork(
  projectId: string,
  query: Omit<WorkListQuery, 'page' | 'size' | 'sort' | 'parent'>,
  enabled = true,
) {
  const first = useWorkItems(projectId, { ...query, page: 1, size: READ_SIZE }, enabled);
  const total = first.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / READ_SIZE));
  const rest = useQueries({
    queries: Array.from({ length: first.data ? pages - 1 : 0 }, (_, at) => ({
      ...qOptions('Q-0012-01', listArgs(projectId, { ...query, page: at + 2, size: READ_SIZE })),
      enabled,
    })),
  });
  const ready = !!first.data && rest.every((result) => !!result.data);
  const failed = [first, ...rest].find((result) => result.isError);
  return {
    items: ready
      ? [...(first.data?.items ?? []), ...rest.flatMap((result) => result.data?.items ?? [])]
      : undefined,
    total,
    isError: !!failed,
    error: failed?.error ?? null,
    refetch: () => Promise.all([first.refetch(), ...rest.map((result) => result.refetch())]),
  };
}

/** 펼친 작업들의 하위 작업 — 펼친 줄마다 한 번, 한 줄에 100건까지(상위 작업 ID → 그 쪽) */
export function useWorkChildren(projectId: string, parentIds: readonly string[]) {
  const results = useQueries({
    queries: parentIds.map((id) =>
      qOptions('Q-0012-01', {
        path: { project_id: projectId },
        query: { filter: [`parent:eq:${id}`], page: 1, size: 100 },
      }),
    ),
  });
  const byParent = new Map<string, { items: WorkItem[]; total: number }>();
  parentIds.forEach((id, index) => {
    const data = results[index]?.data;
    if (data) byParent.set(id, { items: data.items, total: data.total });
  });
  return byParent;
}

/** 다음 작업 — 앞 작업이 모두 끝났고 차단이 아닌 작업, 연결된 요구의 중요도 순 */
export function useNextWork(projectId: string) {
  return useQ('Q-0012-03', { path: { project_id: projectId }, query: { page: 1, size: 25 } });
}

/** 작업 하나의 의존(앞 · 뒤) */
export function useDependencies(recordId: string, enabled = true) {
  return useQ(
    'Q-0012-02',
    { path: { record_id: recordId }, query: { page: 1, size: 100 } },
    { enabled },
  );
}

/**
 * 함께 시작할 수 있는 작업 — 고른 작업과 같은 앞 작업을 기다리는 작업(앞 작업마다 그 뒤 작업을 한 번씩 읽는다).
 * 같은 작업이 여러 앞 작업에 걸려 있어도 한 줄로 모은다
 */
export function useParallelWork(workId: string, beforeIds: readonly string[]) {
  const results = useQueries({
    queries: beforeIds.map((id) =>
      qOptions('Q-0012-02', { path: { record_id: id }, query: { page: 1, size: 100 } }),
    ),
  });
  const found = new Map<string, { id: string; no: string; name: string; status: string }>();
  results.forEach((result, index) => {
    for (const row of result.data?.items ?? [])
      if (row.before.id === beforeIds[index] && row.after.id !== workId && !row.ended_at)
        found.set(row.after.id, {
          id: row.after.id,
          no: row.after.no ?? '',
          name: row.after_name ?? '',
          status: row.after_status ?? '',
        });
  });
  return {
    rows: [...found.values()].sort((a, b) => a.no.localeCompare(b.no, 'ko', { numeric: true })),
    loading: results.some((result) => result.isPending),
    failed: results.some((result) => result.isError),
  };
}

/** 작업 하나의 진행 상태와 기다리는 이유 */
export function useWorkStatus(recordId: string, enabled = true) {
  return useQ('Q-0012-04', { path: { record_id: recordId } }, { enabled });
}

/** 작업에 나가는 추적 링크(연결된 요구를 끊으려면 링크 ID가 필요하다) */
export function useWorkLinks(recordId: string) {
  return useQ('Q-0023-05', { path: { record_id: recordId } });
}

/** 프로젝트 구성원 — 구성원 ID → 이름 */
export function useMemberNames(projectId: string) {
  const members = useQ('Q-0019-19', { path: { project_id: projectId } }, { retry: false });
  const names = new Map<string, string>();
  for (const row of members.data?.items ?? [])
    if (row.mem_id && !names.has(row.mem_id)) names.set(row.mem_id, row.member_name ?? '');
  return names;
}

/** 이 프로젝트에서 나(로그인한 계정)의 구성원 ID — 「내 담당」 거르기에 쓴다(구성원 이름과 같은 조회) */
export function useMyMemberId(projectId: string, accountId: string | undefined) {
  const members = useQ('Q-0019-19', { path: { project_id: projectId } }, { retry: false });
  return accountId
    ? (members.data?.items ?? []).find((row) => row.id === accountId && row.mem_id)?.mem_id
    : undefined;
}

/** 요구 찾기 — 작업에 이을 요구를 고를 때(글자를 적었을 때만 읽는다) */
export function useRequirementSearch(projectId: string, keyword: string) {
  return useQ(
    'Q-0023-08',
    { path: { project_id: projectId }, query: { q: keyword, page: 1, size: 25 } },
    { enabled: keyword.trim().length > 0 },
  );
}

/** 기록의 담당(직접 담당 줄 — 바꿀 때 내가 본 줄을 함께 보낸다) */
/** 작업 하나의 담당을 읽는 조회 — 담당을 바꾸기 직전에 지금의 직접 담당을 다시 읽을 때도 쓴다 */
export function assignmentOptions(recordId: string) {
  return qOptions('Q-0023-02', 'get_records_record_id_assignment', {
    path: { record_id: recordId },
  });
}

export function useAssignment(recordId: string) {
  return useQuery({ ...assignmentOptions(recordId), retry: false });
}

/** 이 작업을 대상으로 한 열린 변경 요청 — 승인된 작업의 머리에 그 사실과 가는 길을 보인다 */
export function useOpenChanges(projectId: string, recordId: string, enabled = true) {
  return useQ(
    'Q-0023-07',
    {
      path: { project_id: projectId },
      query: { target_id: recordId, status: '열림', page: 1, size: 25 },
    },
    { enabled },
  );
}

/** 작업 승인 — 내가 본 버전을 도전값에 묶고 패스키로 본인임을 다시 확인한다. 그 버전이 승인본이 된다 */
export async function approveWork(
  projectId: string,
  recordId: string,
  version: number,
): Promise<void> {
  await approveWithPasskey({
    target_kind: '기록(종류 무관)',
    target_id: recordId,
    target_version: version,
    project_id: projectId,
  });
}

/** 승인된 작업 고치기 — 바뀐 칸을 변경 요청으로 올린다(승인되기 전에는 작업이 그대로다). 올린 요청의 ID를 돌려준다 */
export function proposeWorkChange(
  projectId: string,
  recordId: string,
  seenVersion: number,
  changes: readonly WorkChange[],
  reason: string,
  requestKey: string,
): Promise<string> {
  return proposeChange(
    projectId,
    { target_id: recordId, seen_ver: seenVersion, changes: [...changes] },
    reason,
    requestKey,
  );
}

/** 작업에 닿는 조회를 모두 다시 읽게 한다 — 쓰기 뒤에 부른다(번호 · 상태 · 다음 작업은 서로 물려 있다) */
export function useWorkRefresh() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}

export async function createWork(
  projectId: string,
  values: Record<string, unknown>,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdRecords({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      kind: WORK_KIND,
      title: String(values['wbs.name']),
      field_values: values as FieldValuesWbs,
    },
    throwOnError: true,
  });
  if (!data.id) throw new Error('만든 작업의 ID가 응답에 없습니다');
  return data.id;
}

/** 작업 고치기 — 새 버전이 된다. 내가 본 버전을 함께 보낸다(그 사이 바뀌었으면 서버가 거부) */
export async function saveWork(
  recordId: string,
  baseVersion: number,
  values: Record<string, unknown>,
  requestKey: string,
  description?: string | null,
): Promise<void> {
  await putRecordsRecordId({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: {
      base_version: baseVersion,
      title: String(values['wbs.name']),
      field_values: values as FieldValuesWbs,
      ...(description === undefined ? {} : { description }),
    },
    throwOnError: true,
  });
}

/** 의존 잇기 — 이 작업(뒤 작업)이 앞 작업을 기다린다 */
export async function linkDependency(
  afterId: string,
  beforeId: string,
  kind: '산출물 의존' | '실행 선행' | '검증 의존',
  baseVersion: number,
  requestKey: string,
): Promise<void> {
  await postRecordsRecordIdDependencies({
    headers: writeHeaders(requestKey),
    path: { record_id: afterId },
    body: { before_id: beforeId, kind, base_version: baseVersion },
    throwOnError: true,
  });
}

/** 의존 끊기 — 지우지 않고 끊은 때가 남는다 */
export async function endDependency(
  dependencyId: string,
  baseVersion: number,
  requestKey: string,
): Promise<void> {
  await postDependenciesDependencyIdEnd({
    headers: writeHeaders(requestKey),
    path: { dependency_id: dependencyId },
    body: { base_version: baseVersion },
    throwOnError: true,
  });
}

/** 작업에 요구를 잇는다(요구–WBS 연결) */
export async function linkRequirement(
  workId: string,
  requirementId: string,
  requirementVersion: number,
  requestKey: string,
): Promise<void> {
  await postTraceLinks({
    headers: writeHeaders(requestKey),
    body: {
      from_id: workId,
      to_id: requirementId,
      to_ver: requirementVersion,
      kind: '요구–WBS 연결',
    },
    throwOnError: true,
  });
}

export async function endRequirementLink(
  linkId: string,
  baseVersion: number,
  requestKey: string,
): Promise<void> {
  await postTraceLinksTraceLinkIdEnd({
    headers: writeHeaders(requestKey),
    path: { trace_link_id: linkId },
    body: { base_version: baseVersion },
    throwOnError: true,
  });
}

/** 담당 정하기 · 바꾸기 · 풀기(member null) */
export async function saveAssignment(
  recordId: string,
  memberId: string | null,
  currentAssignmentId: string | null,
  requestKey: string,
): Promise<void> {
  await putRecordsRecordIdAssignment({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: { member_id: memberId, current_assignment_id: currentAssignmentId },
    throwOnError: true,
  });
}

/**
 * 담당을 정하거나(구성원 ID) 푼다(null) — 지금의 직접 담당을 다시 읽어 그 줄을 끊고 새로 잇는다.
 * 목록 줄에는 담당 줄의 ID가 없어 쓰기 직전에 한 번 읽고, 쓴 뒤 담당으로 보이는지 한 번 더 읽는다
 */
export function useAssign() {
  const queryClient = useQueryClient();
  return async (
    recordId: string,
    memberId: string | null,
    requestKey: string,
  ): Promise<{ shown: boolean }> => {
    const read = () => queryClient.fetchQuery({ ...assignmentOptions(recordId), staleTime: 0 });
    const now = await read();
    await saveAssignment(recordId, memberId, now.direct_assignment?.id ?? null, requestKey);
    // 정한 구성원에게 연결된 업무 계정이 없으면 서버가 담당으로 보이지 않는다 — 그 사실을 돌려준다
    return { shown: !memberId || (await read()).shown_assignee?.member_id === memberId };
  };
}
