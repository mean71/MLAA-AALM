import { useQueries, useQuery } from '@tanstack/react-query';

import {
  getProjectsProjectIdInterfacesErrorCodesOptions,
  getProjectsProjectIdInterfacesOptions,
  getProjectsProjectIdInterfacesQueriesOptions,
  getProjectsProjectIdInterfacesSummaryOptions,
  getRecordsRecordIdInterfaceLinksOptions,
  getRecordsRecordIdInterfaceOptions,
  getRecordsRecordIdOptions,
  getProjectsProjectIdRecordsOptions,
} from '../../../../shared/api/generated/@tanstack/react-query.gen';
import type { InterfaceListQuery } from '../model/interfaces';
import { isTechSelection } from '../../api/all-records';

/** 현황 — 타일 · 모듈 분포 · 묶음 수를 한 번에(열 때 한 번) */
export function useInterfaceSummary(projectId: string) {
  return useQuery(
    getProjectsProjectIdInterfacesSummaryOptions({ path: { project_id: projectId } }),
  );
}

/** HTTP 경로 목록 — 서버 쪽 찾기 · 거르기 · 쪽 나누기 */
export function useInterfaceOperations(
  projectId: string,
  query: Pick<InterfaceListQuery, 'keyword' | 'method' | 'tag' | 'pair' | 'page' | 'size'>,
  enabled = true,
) {
  return useQuery({
    ...getProjectsProjectIdInterfacesOptions({
      path: { project_id: projectId },
      query: {
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(query.method ? { method: query.method as 'GET' } : {}),
        ...(query.tag ? { tag: query.tag } : {}),
        ...(query.pair ? { pair: query.pair as '있음' } : {}),
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

/** 연산(조회 정의) 목록과 짝지은 경로 */
export function useInterfaceQueries(
  projectId: string,
  query: Pick<InterfaceListQuery, 'keyword' | 'pair' | 'page' | 'size'>,
  enabled = true,
) {
  return useQuery({
    ...getProjectsProjectIdInterfacesQueriesOptions({
      path: { project_id: projectId },
      query: {
        ...(query.keyword.trim() ? { q: query.keyword.trim() } : {}),
        ...(query.pair ? { pair: query.pair as '있음' } : {}),
        page: query.page,
        size: query.size,
      },
    }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

/** 오류 코드 모아 보기 */
export function useInterfaceErrorCodes(
  projectId: string,
  page: number,
  size: number,
  enabled = true,
) {
  return useQuery({
    ...getProjectsProjectIdInterfacesErrorCodesOptions({
      path: { project_id: projectId },
      query: { page, size: size as 50 },
    }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

/** 인터페이스 하나 — 펼친 줄만 읽는다(한 번에 칸 · 오류 코드 · 짝) */
export function useInterfaceDetail(recordId: string) {
  return useQuery(getRecordsRecordIdInterfaceOptions({ path: { record_id: recordId } }));
}

/** 이어진 기록 — 위쪽(요구 · 결정 · 조회 정의) · 아래쪽(화면 · 시험 · 작업 등), 상대 기록의 번호 · 제목까지 한 번에 */
export function useInterfaceLinks(recordId: string, side: 'up' | 'down', page: number) {
  return useQuery({
    ...getRecordsRecordIdInterfaceLinksOptions({
      path: { record_id: recordId },
      query: { side, page, size: 50 },
    }),
    placeholderData: (previous) => previous,
  });
}

/** 고를 거리 — 그 종류의 기록(휴지통 밖) 앞 100개의 「번호 이름」. 편집 패널의 고르기 칸과 비교의 이름표가 쓴다 */
export function useRecordChoices(
  projectId: string,
  kind: '오류 코드' | '아키텍처 요소',
  enabled = true,
) {
  return useQuery({
    ...getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind, sort: 'no', page: 1, size: 100 },
    }),
    enabled,
    select: (data) =>
      (data.items ?? [])
        .filter((item) => !isTechSelection(item))
        .map((item) => [item.id, `${item.no} ${item.title ?? ''}`.trim()] as const),
  });
}

/** 원천 컬럼 고를 거리 한 쪽 — 컬럼은 수천 건이라 찾는 말로 좁혀 쪽마다 받는다 */
export function useColumnChoicePage(projectId: string, keyword: string, page: number, size: 25) {
  return useQuery({
    ...getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind: '컬럼', sort: 'no', page, size, ...(keyword ? { q: keyword } : {}) },
    }),
    select: (data) => ({
      total: data.total ?? 0,
      items: (data.items ?? []).map(
        (item) => [item.id, `${item.no} ${item.title ?? ''}`.trim()] as const,
      ),
    }),
  });
}

/** 가리킨 기록들의 이름 — 그 기록마다 한 번(같은 ID는 한 번). 종류 전부를 읽지 않고 가리킨 것만 읽을 때 쓴다 */
export function useRecordNames(ids: readonly string[]): (id: string) => string {
  const unique = [...new Set(ids.filter(Boolean))];
  const results = useQueries({
    queries: unique.map((id) => getRecordsRecordIdOptions({ path: { record_id: id } })),
  });
  return (id: string) => {
    if (!id) return '미정';
    const found = results[unique.indexOf(id)];
    if (found?.data) return found.data.title ?? found.data.no;
    return found?.isError ? '읽지 못함' : '…';
  };
}
