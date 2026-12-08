import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getProjectsProjectIdRecordsOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import {
  getRecordsRecordId,
  postProjectsProjectIdRecords,
  postProjectsProjectIdRecordsBatch,
  postRecordsRecordIdDelete,
  postRecordsRecordIdRestore,
  putRecordsRecordId,
} from '../../../shared/api/generated/sdk.gen';
import { shouldInvalidate, useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';
import type { ColumnRecord, RelationRecord, RuleRecord, TableRecord } from '../model/data-design';
import { keepOutside, KINDS, type DesignKind } from '../model/forms';
import type { BatchItem, ImportPlan } from '../model/import';

export interface TableListQuery {
  keyword: string;
  subject: string;
  state: string;
  sort: string;
  page: number;
  size: 25 | 50 | 100;
}

/** 테이블 정의서 — 서버 쪽 찾기 · 거르기 · 정렬 · 쪽 나누기. 응답의 빠진 것 셈은 프로젝트 전체 */
export function useTables(projectId: string, query: TableListQuery, enabled = true) {
  return useQuery({
    ...qOptions('Q-0048-05', {
      path: { project_id: projectId },
      query: {
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(query.subject ? { subject: query.subject } : {}),
        ...(query.state ? { state: query.state as '초안' | '승인' | '폐기' } : {}),
        ...(query.sort ? { sort: query.sort } : {}),
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    placeholderData: (previous) => previous,
    select: (data) => ({ ...data, items: data.items as TableRecord[] }),
  });
}

/** 테이블 하나의 본문 — 컬럼 · 관계 · 칸 역조회를 한 번에 */
export function useTableDetail(recordId: string, enabled = true) {
  return useQuery({
    ...qOptions('Q-0048-06', { path: { record_id: recordId } }),
    enabled,
    retry: false,
    select: (data) => ({
      table: data.table as TableRecord | undefined,
      columns: (data.columns ?? []) as ColumnRecord[],
      relations: (data.relations ?? []) as RelationRecord[],
      constraints: data.constraints ?? [],
      indexes: data.indexes ?? [],
      referrers: data.column_referrers ?? [],
    }),
  });
}

/**
 * 프로젝트의 테이블과 관계 — 컬럼 없이(지도 · 현황 · 이름 찾기). 테이블 수백 · 관계 수백 줄의 한 번 조회이고 같은 조건은 화면끼리 캐시를 함께 쓴다.
 * 영역을 주면 그 영역의 테이블과 이웃 테이블, 그 영역에 닿는 관계.
 */
export function useModel(
  projectId: string,
  subject?: string,
  columns: '없음' | '키' | '모두' = '없음',
  enabled = true,
) {
  return useQuery({
    ...qOptions('Q-0048-07', {
      path: { project_id: projectId },
      query: { columns, ...(subject ? { subject } : {}) },
    }),
    enabled,
    retry: false,
    select: (data) => ({
      tables: (data.tables ?? []) as TableRecord[],
      columns: (data.columns ?? []) as ColumnRecord[],
      relations: (data.relations ?? []) as RelationRecord[],
    }),
  });
}

export interface RuleListQuery {
  keyword: string;
  kind: string;
  where: string;
  only: string;
  page: number;
  size: 25 | 50 | 100;
}

/** 무결성 규칙 — 종류 · 강제 위치 · 빠진 것으로 거르고 쪽을 나눈다 */
export function useRules(projectId: string, query: RuleListQuery, enabled = true) {
  return useQuery({
    ...qOptions('Q-0048-21', {
      path: { project_id: projectId },
      query: {
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.where ? { where: query.where } : {}),
        ...(query.only ? { only: query.only as '강제 위치 없음' | 'DB 밖에서만 지킴' } : {}),
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    placeholderData: (previous) => previous,
    select: (data) => ({ ...data, items: data.items as RuleRecord[] }),
  });
}

/** 수만 읽는 조회 — 가장 작은 쪽(25줄) 한 번, 전체 수와 빠진 것만 쓴다 */
export function useRuleTotal(projectId: string, kind = '') {
  const query = useRules(projectId, { keyword: '', kind, where: '', only: '', page: 1, size: 25 });
  return { total: query.data?.total, gaps: query.data?.gaps, error: query.isError };
}

export function useTableTotal(projectId: string) {
  const query = useTables(projectId, {
    keyword: '',
    subject: '',
    state: '',
    sort: '',
    page: 1,
    size: 25,
  });
  return { total: query.data?.total, gaps: query.data?.gaps, error: query.isError };
}

/** 프로젝트의 컬럼 수 — 기록 목록의 전체 수(가장 작은 쪽 한 번) */
export function useColumnTotal(projectId: string) {
  const query = useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_records', {
      path: { project_id: projectId },
      query: { kind: '컬럼', page: 1, size: 25 },
    }),
    retry: false,
  });
  return query.data?.total;
}

/** 이 테이블에 이어진 기록 — 들어오는 링크(무결성 규칙의 「무결성 대상」 등) 한 번 */
export function useIncoming(recordId: string) {
  return useQuery({
    ...qOptions('Q-0023-05', {
      path: { record_id: recordId },
      query: { direction: 'in', page: 1, size: 100 },
    }),
    retry: false,
  });
}

/** 데이터 설계 기록을 쓴 뒤 다시 읽을 것 — 목록 · 본문 · ERD · 규칙 · 휴지통 */
export function useDataDesignRefresh(projectId: string, recordId?: string) {
  return useWriteInvalidation(
    [
      'post_projects_project_id_records',
      'put_records_record_id',
      'post_records_record_id_delete',
      'post_records_record_id_restore',
    ],
    { project_id: projectId, ...(recordId ? { record_id: recordId } : {}) },
  );
}

/**
 * 지금 보는 기록을 보관하고 떠날 때 — 같은 범위의 읽기를 낡음으로만 표시하고 지금 다시 읽지 않는다.
 * 보관한 기록의 상세를 다시 읽으면 「찾을 수 없음」이 나므로, 옮겨 간 화면이 열리며 새로 읽게 둔다.
 */
export function useDataDesignStale(projectId: string) {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      predicate: (query) =>
        shouldInvalidate(
          query.queryKey,
          [
            'post_projects_project_id_records',
            'put_records_record_id',
            'post_records_record_id_delete',
            'post_records_record_id_restore',
          ],
          { project_id: projectId },
        ),
      refetchType: 'none',
    });
}

export interface DesignWrite {
  title: string;
  description?: string;
  fieldValues: Record<string, unknown>;
}

/** 만들기 — 초안 버전 1, 번호는 서버가 매긴다 */
export async function createDesignRecord(
  projectId: string,
  kind: DesignKind,
  write: DesignWrite,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdRecords({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      kind: KINDS[kind],
      title: write.title,
      ...(write.description !== undefined ? { description: write.description } : {}),
      field_values: write.fieldValues,
    },
    throwOnError: true,
  });
  if (!data.id) throw new Error('만든 기록의 ID가 응답에 없다');
  return data.id;
}

/** 고치기 — 새 버전. 본 버전을 함께 보내 그 사이 바뀌었으면 서버가 거부한다 */
/**
 * 고쳐 저장 — 서버는 칸 값 묶음을 통째로 바꾸므로, 양식에 없는 칸(예: 값 범위 · 파기 방식)은 지금 기록의 값을 그대로 얹어 보낸다.
 * 양식의 칸은 양식 값이 이긴다(비운 선택 칸은 빠진다). 읽은 뒤 누가 고쳤으면 서버가 버전 충돌로 막는다.
 */
export async function saveDesignRecord(
  kind: DesignKind,
  recordId: string,
  baseVersion: number,
  write: DesignWrite,
  requestKey: string,
): Promise<void> {
  const { data: current } = await getRecordsRecordId({
    path: { record_id: recordId },
    throwOnError: true,
  });
  await putRecordsRecordId({
    headers: writeHeaders(requestKey),
    path: { record_id: recordId },
    body: {
      base_version: baseVersion,
      title: write.title,
      description: write.description ?? null,
      field_values: keepOutside(
        kind,
        (current as { field_values?: unknown }).field_values,
        write.fieldValues,
      ),
    },
    throwOnError: true,
  });
}

/** 보관 — 승인된 적이 없으면 휴지통으로, 있으면 범위에서 뺀다(서버가 가른다) */
export async function removeDesignRecord(recordId: string, version: number): Promise<void> {
  await postRecordsRecordIdDelete({
    headers: writeHeaders(crypto.randomUUID()),
    path: { record_id: recordId },
    body: { base_version: version },
    throwOnError: true,
  });
}

/** 되살리기 — 휴지통에서 꺼낸다 */
export async function restoreDesignRecord(recordId: string, version: number): Promise<void> {
  await postRecordsRecordIdRestore({
    headers: writeHeaders(crypto.randomUUID()),
    path: { record_id: recordId },
    body: { base_version: version },
    throwOnError: true,
  });
}

/** 휴지통의 데이터 설계 기록 — 종류 하나, 옮긴 때가 늦은 것부터 */
export function useDesignTrash(
  projectId: string,
  kind: DesignKind,
  page: number,
  enabled: boolean,
) {
  return useQuery({
    ...getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind: KINDS[kind], trash: true, sort: '-trashed_at', page, size: 25 },
    }),
    enabled,
  });
}

/** 정의 들이기 실행 — 만들기 묶음을 차례로(묶음마다 전부 아니면 없음), 그다음 외래 키 잇기. 거부가 나면 거기서 멈추고 까닭을 낸다 */
export async function runImport(
  projectId: string,
  plan: ImportPlan,
  onProgress?: (done: number, total: number) => void,
): Promise<{ saved: number; linked: number }> {
  const batches = [...plan.creates, ...plan.links];
  let saved = 0;
  let linked = 0;
  for (const [index, items] of batches.entries()) {
    const { data } = await postProjectsProjectIdRecordsBatch({
      headers: writeHeaders(crypto.randomUUID()),
      path: { project_id: projectId },
      body: { mode: '전부 아니면 없음', items: items as BatchItem[] as never },
      throwOnError: true,
    });
    const refused = data.results.find((r) => r.status === '거부');
    if (refused)
      throw new Error(
        `${refused.client_key} — ${refused.problem?.detail ?? refused.problem?.title ?? '거부'}`,
      );
    if (index < plan.creates.length) saved += data.results.length;
    else linked += data.results.length;
    onProgress?.(index + 1, batches.length);
  }
  return { saved, linked };
}
