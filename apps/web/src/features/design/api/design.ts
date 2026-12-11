import { useQuery } from '@tanstack/react-query';

import { qOptions } from '../../../shared/api/queries.generated';

/** 권한 매트릭스 — 권한 설계 기록 하나의 머리 · 역할 · 행위 · 셀(한 번의 조회). 기록을 고르지 않으면 번호가 가장 앞선 것 */
export function useAuthzMatrix(projectId: string, recordId: string) {
  return useQuery({
    ...qOptions('Q-0048-23', {
      path: { project_id: projectId },
      query: recordId ? { record_id: recordId } : {},
    }),
    placeholderData: (previous) => previous,
  });
}

/** 상세 설계 현황 — 종류마다 수와 상태 전이의 살필 것 */
export function useDetailedSummary(projectId: string) {
  return useQuery(
    qOptions('Q-0048-14', {
      path: { project_id: projectId },
    }),
  );
}

/** 모듈 명세 한 장 — 모듈 요소와 그것을 가리키는 기록에서 모은 것(저장하지 않는 계산) */
export function useModuleSpec(projectId: string, moduleId: string) {
  return useQuery({
    ...qOptions('Q-0048-24', {
      path: { project_id: projectId, module_id: moduleId },
    }),
    enabled: !!moduleId,
  });
}

export interface DesignListQuery {
  kind: '프로그램 설계' | '상태 전이' | '시퀀스';
  keyword: string;
  page: number;
  size: 25 | 50 | 100;
  /** 딸린 줄을 함께(상태 전이의 상태 · 전이) */
  lines?: boolean;
}

/** 종류 하나의 기록 목록 — 서버 쪽 찾기 · 쪽 나누기(일반 기록 목록) */
export function useDesignRecords(projectId: string, query: DesignListQuery, enabled = true) {
  return useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_records', {
      path: { project_id: projectId },
      query: {
        kind: query.kind,
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(query.lines ? { include: 'lines' } : {}),
        sort: 'no',
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

/** 기록 하나(딸린 줄 포함) — 카드 */
export function useDesignRecord(recordId: string) {
  return useQuery({
    ...qOptions('Q-0023-02', 'get_records_record_id', { path: { record_id: recordId } }),
    enabled: !!recordId,
  });
}
