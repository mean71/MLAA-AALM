import { useQueries, useQuery } from '@tanstack/react-query';

import { getProjectsProjectIdRecordsOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import type {
  ArchitectureElement,
  ArchitectureRelation,
} from '../../../shared/api/generated/types.gen';
import { canWriteKind, useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { qOptions } from '../../../shared/api/queries.generated';
import { recordQueryOptions } from '../../../shared/api/use-record';
import { VIEWS, type ViewId } from '../model/architecture';
import { isElementKind } from '../model/write-screens';

/** 아키텍처를 쓸 수 있는가 — 요소 종류의 쓰기 행위가 내 유효 행위에 있을 때. 모르면 거짓 */
export function useCanWriteArchitecture(projectId: string): boolean {
  const permissions = useProjectPermissions(projectId);
  return canWriteKind(permissions.data, '아키텍처 요소');
}

/**
 * 이 프로젝트의 요소 전부(휴지통 밖) — 세 뷰의 응답을 합친다.
 * 사람 · 시스템 · 컨테이너는 맥락 · 컨테이너 뷰에, 배포 노드는 배포 뷰에 있어 셋을 합치면 편집이 다루는 다섯 종류가 다 모인다.
 */
export function useAllElements(projectId: string, enabled = true) {
  const results = useQueries({
    queries: VIEWS.map((view) => ({
      ...qOptions('Q-0049-02', {
        path: { project_id: projectId, view: view.id satisfies ViewId },
      }),
      enabled,
    })),
  });
  const loading = results.some((result) => result.isPending && result.fetchStatus !== 'idle');
  const seen = new Map<string, ArchitectureElement>();
  const links = new Map<string, ArchitectureRelation>();
  for (const result of results) {
    for (const element of result.data?.elements ?? [])
      if (isElementKind(element.kind) && !seen.has(element.id)) seen.set(element.id, element);
    for (const relation of result.data?.relations ?? [])
      if (!links.has(relation.id)) links.set(relation.id, relation);
  }
  return { elements: [...seen.values()], relations: [...links.values()], loading };
}

/** 근거로 고를 결정의 목록(휴지통 밖, 번호 순 100건) */
export function useDecisionList(projectId: string) {
  return useQuery(
    getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind: '결정', sort: 'no', page: 1, size: 100 },
    }),
  );
}

/** 정의서 절 글 기록의 목록(휴지통 밖) — 번호 · 이름 · ID */
export function useSectionRecordList(projectId: string, enabled: boolean) {
  return useQuery({
    ...getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind: '정의서 절 글', sort: 'no', page: 1, size: 100 },
    }),
    enabled,
  });
}

/**
 * 절 번호에 맞는 정의서 절 글 기록 — 목록의 기록을 하나씩 읽어 절 번호 칸이 같은 것을 찾는다.
 * 문서 보기 응답은 글이 있는 절에만 기록 ID를 싣기 때문에, 「해당 없음」만 적은 절도 찾으려고 한다.
 */
export function useSectionRecord(projectId: string, no: number, enabled: boolean) {
  const list = useSectionRecordList(projectId, enabled);
  const items = list.data?.items ?? [];
  const reads = useQueries({
    queries: items.map((item) => ({
      ...recordQueryOptions({ path: { record_id: item.id } }),
      enabled,
    })),
  });
  const pending = list.isPending || reads.some((read) => read.isPending);
  const found = reads
    .map((read) => read.data)
    .find((record) => {
      const values = (record as { field_values?: Record<string, unknown> } | undefined)
        ?.field_values;
      return values?.['asc.no'] === no;
    });
  return { record: found, pending: enabled && pending, error: list.error };
}
