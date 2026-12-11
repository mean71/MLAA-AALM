import { useQuery } from '@tanstack/react-query';

import { getProjectsProjectIdRecords } from '../../../shared/api/generated/sdk.gen';
import { getProjectsProjectIdRecordsQueryKey } from '../../../shared/api/generated/@tanstack/react-query.gen';
import type {
  GetProjectsProjectIdRecordsData,
  RecordView,
} from '../../../shared/api/generated/types.gen';
import { valuesOf } from '../../foundation/records';

export type ListKind = NonNullable<NonNullable<GetProjectsProjectIdRecordsData['query']>['kind']>;

/**
 * 그 종류의 기록 전부(휴지통 밖, 번호 차례) — 서버 쪽을 끝까지 읽는다.
 * 설계 기록은 프로젝트에 수백 건 안쪽이라 표의 찾기 · 쪽 나누기 · 세기를 화면에서 한다.
 * 열쇠는 생성 목록 열쇠를 이어 써서 기록 쓰기 뒤 함께 다시 읽힌다.
 */
export const isTechSelection = (record: object) => valuesOf(record)['ael.kind'] === '기술';

export function useAllRecords(projectId: string, kind: ListKind) {
  const options = { path: { project_id: projectId }, query: { kind, sort: 'no' } };
  const [base] = getProjectsProjectIdRecordsQueryKey(options);
  return useQuery({
    queryKey: [{ ...base, every: true }],
    queryFn: async ({ signal }) => {
      const all: RecordView[] = [];
      for (let page = 1; ; page++) {
        const { data } = await getProjectsProjectIdRecords({
          path: options.path,
          query: { ...options.query, page, size: 100 },
          signal,
          throwOnError: true,
        });
        all.push(...data.items);
        // 요소 종류 「기술」은 기술 선택 기록 — 요소를 고르는 자리에는 내지 않는다
        if (!data.items.length || all.length >= data.total)
          return all.filter((record) => !isTechSelection(record));
      }
    },
  });
}
