import { useQuery } from '@tanstack/react-query';

import { qOptions } from '../../../shared/api/queries.generated';

/** 메뉴 옆에 손댈 것 수를 달 화면 — 변경 관리 · 의사결정(나머지 메뉴는 현황 정의가 없어 수를 세지 않는다) */
export interface MenuTodo {
  /** 열린 변경 요청 수(변경 요청 메뉴) */
  'PG-CHG-01': number | undefined;
  /** 열린 재확인 대상 수(재확인 대상 메뉴) */
  'PG-CHG-04': number | undefined;
  /** 승인을 기다리는 결정 제안 수(의사결정 메뉴) */
  'PG-DEC-01': number | undefined;
}

/**
 * 메뉴 옆 손댈 것 수 — 목록 조회의 전체 수만 읽는다(쪽 하나씩). 읽지 못하거나 권한이 없으면 수를 보이지 않는다.
 * 수가 0이면 쓰는 쪽이 감춘다.
 */
export function useMenuTodo(projectId: string, enabled: boolean): MenuTodo {
  const on = enabled && projectId !== '';
  const path = { project_id: projectId };
  const changes = useQuery({
    ...qOptions('Q-0023-07', { path, query: { status: '열림', page: 1, size: 25 } }),
    enabled: on,
    retry: false,
  });
  const rechecks = useQuery({
    ...qOptions('Q-0047-02', { path, query: { page: 1, size: 25 } }),
    enabled: on,
    retry: false,
  });
  const proposed = useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_decisions', {
      path,
      query: { filter: ['dec.status:eq:제안'], sort: 'no', page: 1, size: 25 },
    }),
    enabled: on,
    retry: false,
  });
  return {
    'PG-CHG-01': changes.data?.total,
    'PG-CHG-04': rechecks.data?.total,
    'PG-DEC-01': proposed.data?.total,
  };
}
