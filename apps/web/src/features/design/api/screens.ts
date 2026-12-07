import { useQueries, useQuery } from '@tanstack/react-query';

import { qOptions, useQ } from '../../../shared/api/queries.generated';

/** 기록 종류 「화면」 */
export const SCREEN_KIND = '화면';

export interface ScreenListQuery {
  keyword: string;
  sort: string;
  page: number;
  size: 25 | 50 | 100;
}

/** 화면 목록 — 일반 기록 목록(종류 「화면」)의 찾기 · 정렬 · 쪽 나누기 */
export function useScreens(projectId: string, query: ScreenListQuery) {
  return useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_records', {
      path: { project_id: projectId },
      query: {
        kind: SCREEN_KIND,
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        sort: query.sort,
        page: query.page,
        size: query.size,
      },
    }),
    placeholderData: (previous) => previous,
    retry: false,
  });
}

/** 이 쪽에 없는 부모 화면들의 이름 — 기록 하나 읽기(부모 칸은 기록 ID라 이름을 따로 읽는다) */
export function useScreenNames(ids: readonly string[]) {
  const results = useQueries({
    queries: ids.map((id) => ({
      ...qOptions('Q-0023-02', 'get_records_record_id', { path: { record_id: id } }),
      retry: false,
      staleTime: 60_000,
    })),
  });
  const names = new Map<string, { no: string; title?: string; ext?: string }>();
  results.forEach((result, i) => {
    const record = result.data as
      { no: string; title?: string; field_values?: Record<string, unknown> } | undefined;
    if (record)
      names.set(ids[i], {
        no: record.no,
        title: record.title,
        ext:
          typeof record.field_values?.['scr.ext_no'] === 'string'
            ? (record.field_values['scr.ext_no'] as string)
            : undefined,
      });
  });
  return names;
}

/** 화면 하나의 그림 자료 — 화면 기록(또는 화면 설계서) ID로 머리 · 탭 합침 · 영역 · 구성요소를 한 번에 */
export function useDrawingModel(recordId: string) {
  return useQ('Q-0048-22', { path: { record_id: recordId } }, { retry: false });
}
