import { useQ } from '../../../shared/api/queries.generated';

/**
 * 값에 든 기록 ID(요구의 기능 영역 등)를 그 이름으로 바꾸는 함수 — 프로젝트의 기능 영역 첫 100개를 한 번 읽는다.
 * 모르는 ID는 undefined(화면은 ID 대신 「다른 기록」으로 갈음한다).
 */
export function useRecordNames(projectId: string | undefined): (id: string) => string | undefined {
  const areas = useQ(
    'Q-0023-10',
    {
      path: { project_id: projectId ?? '' },
      query: { include_discarded: true, page: 1, size: 100 },
    },
    { enabled: !!projectId },
  );
  const items = areas.data?.items ?? [];
  return (id) => {
    const area = items.find((item) => item.id === id);
    return area ? (area.title ?? area.no) : undefined;
  };
}
