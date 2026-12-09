import { useQuery } from '@tanstack/react-query';

import { qOptions, useQ } from '../../../shared/api/queries.generated';

export interface ScreenListQuery {
  keyword: string;
  pageKind: string;
  state: string;
  noDesign: boolean;
  sort: string;
  page: number;
  size: 25 | 50 | 100;
}

/** 화면 목록 — 서버가 상태 · 화면 설계서 유무를 계산해 내려주고, 페이지 종류 · 상태 · 설계서 없음으로 거른다 */
export function useScreens(projectId: string, query: ScreenListQuery) {
  return useQuery({
    ...qOptions('Q-0048-01', {
      path: { project_id: projectId },
      query: {
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(query.pageKind ? { page_kind: query.pageKind } : {}),
        ...(query.state ? { state: query.state as '초안' | '승인' | '승인 뒤 고침' } : {}),
        ...(query.noDesign ? { only: '화면 설계서 없음' as const } : {}),
        sort: query.sort as 'no' | '-no' | 'title',
        page: query.page,
        size: query.size,
      },
    }),
    placeholderData: (previous) => previous,
    retry: false,
  });
}

/** 화면 하나의 그림 자료 — 화면 기록(또는 화면 설계서) ID로 머리 · 탭 합침 · 영역 · 구성요소를 한 번에 */
export function useDrawingModel(recordId: string) {
  return useQ('Q-0048-22', { path: { record_id: recordId } }, { retry: false });
}

/** 화면 설계서 하나(딸린 줄 포함) — 동작 · 검증 · 상태 문구 · 권한별 차이 표. 그림 자료와 따로 읽어 그림을 늦추지 않는다 */
export function useScreenDesignRecord(recordId: string) {
  return useQuery({
    ...qOptions('Q-0023-02', 'get_records_record_id', { path: { record_id: recordId } }),
    enabled: !!recordId,
    retry: false,
  });
}
