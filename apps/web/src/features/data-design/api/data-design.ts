import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { getRecordsRecordIdOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import {
  getProjectsProjectIdRecords,
  postProjectsProjectIdRecordsBatch,
} from '../../../shared/api/generated/sdk.gen';
import { shouldInvalidate, useWriteInvalidation } from '../../../shared/api/invalidation';
import { qOptions } from '../../../shared/api/queries.generated';
import { writeHeaders } from '../../../shared/api/write-headers';
import type {
  ColumnRecord,
  ConstraintRecord,
  IndexRecord,
  RelationRecord,
  RuleRecord,
  TableRecord,
} from '../model/data-design';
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

/** 테이블 하나의 본문 — 컬럼 · 관계 · 쓰는 곳를 한 번에 */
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

/**
 * 테이블이 가리킨 저장 위치들의 이름 — 가리킨 기록마다 한 번 읽는다(같은 ID는 한 번).
 * 테이블 응답은 저장 위치의 ID만 주므로 이름은 그 기록에서 읽는다. 읽는 중이면 「…」, 못 읽으면 「읽지 못함」.
 */
export function useStoreNames(ids: readonly string[]): (id: string) => string {
  const unique = [...new Set(ids.filter(Boolean))].sort();
  const results = useQueries({
    queries: unique.map((id) => ({
      ...getRecordsRecordIdOptions({ path: { record_id: id } }),
      retry: false,
    })),
  });
  return (id: string) => {
    const found = results[unique.indexOf(id)];
    if (found?.data) return found.data.title ?? found.data.no;
    return found?.isError ? '읽지 못함' : '…';
  };
}

/** 저장 위치(아키텍처의 데이터 저장소)의 현행 · 목표 — 테이블은 따로 적지 않고 저장 위치의 표시를 따른다. 저장 위치가 없으면 목표 */
export function useStorePhase(storeId: string): '현행' | '목표' | undefined {
  const query = useQuery({
    ...getRecordsRecordIdOptions({ path: { record_id: storeId } }),
    enabled: Boolean(storeId),
    retry: false,
  });
  if (!storeId) return '목표';
  if (!query.data) return undefined;
  // 기록 조회의 형에는 칸 값이 없지만 응답에는 실린다 — 아키텍처 편집 화면과 같은 읽기
  const values = (query.data as { field_values?: Record<string, unknown> }).field_values;
  return values?.['ael.phase'] === '현행' ? '현행' : '목표';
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

/** 강제 위치마다 규칙 수 — 위치로 거른 가장 작은 쪽(25줄)을 위치마다 한 번 읽어 전체 수만 쓴다 */
export function useRulePlaceCounts(projectId: string, places: readonly string[]) {
  const results = useQueries({
    queries: places.map((where) =>
      qOptions('Q-0048-21', {
        path: { project_id: projectId },
        query: { where, page: 1, size: 25 },
      }),
    ),
  });
  if (results.some((result) => result.isError)) return { error: true as const };
  if (results.some((result) => !result.data)) return { error: false as const };
  return {
    error: false as const,
    counts: places.map((name, index) => ({ name, count: results[index]?.data?.total ?? 0 })),
  };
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
  return useKindTotal(projectId, '컬럼');
}

/** 그 종류 기록의 전체 수(휴지통 제외) */
export function useKindTotal(projectId: string, kind: '컬럼' | '테이블 제약' | '색인') {
  const query = useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_records', {
      path: { project_id: projectId },
      query: { kind, page: 1, size: 25 },
    }),
    retry: false,
  });
  return query.data?.total;
}

/** 한 종류의 기록 목록(인덱스 · 제약 조건) — 딸린 컬럼 줄까지, 서버 쪽 찾기 · 쪽 나누기(번호 차례) */
export function useKindList(
  projectId: string,
  kind: '색인' | '테이블 제약',
  query: { keyword: string; page: number; size: 25 | 50 | 100 },
  enabled = true,
) {
  return useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_records', {
      path: { project_id: projectId },
      query: {
        kind,
        include: 'lines',
        sort: 'no',
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    placeholderData: (previous) => previous,
    select: (data) => ({
      ...data,
      items: data.items as (IndexRecord | ConstraintRecord)[],
    }),
  });
}

/** 한 종류의 기록 전부(딸린 컬럼 줄까지) — 100줄 쪽을 첫 쪽의 전체 수만큼 읽는다. 다 읽기 전에는 items 없음 */
export function useAllKind(projectId: string, kind: '색인' | '테이블 제약', enabled = true) {
  const page = (number: number) =>
    qOptions('Q-0023-01', 'get_projects_project_id_records', {
      path: { project_id: projectId },
      query: { kind, include: 'lines', sort: 'no', page: number, size: 100 },
    });
  const head = useQuery({ ...page(1), enabled, retry: false });
  const pages = head.data ? Math.ceil(head.data.total / 100) : 0;
  const rest = useQueries({
    queries: Array.from({ length: Math.max(0, pages - 1) }, (_, index) => ({
      ...page(index + 2),
      enabled,
      retry: false,
    })),
  });
  const error = head.isError || rest.some((result) => result.isError);
  if (!head.data || rest.some((result) => !result.data)) return { error };
  return {
    error,
    items: [head.data, ...rest.map((result) => result.data!)].flatMap(
      (data) => data.items as (IndexRecord | ConstraintRecord)[],
    ),
  };
}

/** 이 테이블에 이어진 기록 — 들어오는 링크(무결성 규칙의 「무결성 대상」 등) 한 번 */
export function useIncoming(recordId: string, enabled = true) {
  return useQuery({
    ...qOptions('Q-0023-05', {
      path: { record_id: recordId },
      query: { direction: 'in', page: 1, size: 100 },
    }),
    enabled,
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
 * 지금 보는 기록을 휴지통에 옮기고 떠날 때 — 같은 범위의 읽기를 낡음으로만 표시하고 지금 다시 읽지 않는다.
 * 옮긴 기록의 상세를 다시 읽으면 「찾을 수 없음」이 나므로, 옮겨 간 화면이 열리며 새로 읽게 둔다.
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

/** 초안으로 가져오기 실행 — 만들기 묶음을 차례로(묶음마다 전부 아니면 없음), 그다음 외래 키 잇기. 거부가 나면 거기서 멈추고 까닭을 낸다 */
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

/** 고치기 묶음이 중간에 거절됨 — 앞 묶음에서 이미 적은 수와 까닭 */
export class EditsStopped extends Error {
  readonly saved: number;
  readonly reason: unknown;
  constructor(saved: number, reason: unknown) {
    super(reason instanceof Error ? reason.message : String(reason));
    this.name = 'EditsStopped';
    this.saved = saved;
    this.reason = reason;
  }
}

/** DB 값 적기 — 고치기 묶음을 차례로(묶음마다 전부 아니면 없음). 거절된 묶음에서 멈추고 앞에서 적은 수를 함께 낸다 */
export async function runEdits(
  projectId: string,
  batches: readonly BatchItem[][],
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  let saved = 0;
  for (const [index, items] of batches.entries()) {
    try {
      const { data } = await postProjectsProjectIdRecordsBatch({
        headers: writeHeaders(crypto.randomUUID()),
        path: { project_id: projectId },
        body: { mode: '전부 아니면 없음', items: items as never },
        throwOnError: true,
      });
      const refused = data.results.find((r) => r.status === '거부');
      if (refused)
        throw new Error(refused.problem?.detail ?? refused.problem?.title ?? '거부되었습니다');
      saved += data.results.length;
    } catch (error) {
      throw new EditsStopped(saved, error);
    }
    onProgress?.(index + 1, batches.length);
  }
  return saved;
}

/** 제약 · 인덱스는 프로젝트 전체를 100줄씩 끝까지 읽는다(컬럼 줄 포함) */
export function useAllRecords<T>(projectId: string, kind: '테이블 제약' | '색인') {
  return useQuery({
    queryKey: ['data-design-document', projectId, kind],
    retry: false,
    queryFn: async ({ signal }) => {
      const items: unknown[] = [];
      for (let page = 1; ; page += 1) {
        const { data } = await getProjectsProjectIdRecords({
          path: { project_id: projectId },
          query: { kind, include: 'lines', page, size: 100 },
          signal,
          throwOnError: true,
        });
        items.push(...data.items);
        if (!data.items.length || items.length >= data.total) return items as T[];
      }
    },
  });
}

/** 저장 위치 기록 — 설계서의 데이터베이스 정의서가 읽는다 */
export function useStoreRecords(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => ({
      ...getRecordsRecordIdOptions({ path: { record_id: id } }),
      retry: false,
    })),
  });
}
