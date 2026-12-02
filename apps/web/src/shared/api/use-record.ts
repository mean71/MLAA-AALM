import { useQuery } from '@tanstack/react-query';
import type { getRecordsRecordIdOptions } from './generated/@tanstack/react-query.gen';
import { qOptions } from './queries.generated';

type RecordReadOptions = Parameters<typeof getRecordsRecordIdOptions>[0];
/** refetchOnMount: false — 같은 화면의 주인 부품이 이미 읽은 기록을 딸린 부품이 붙을 때 다시 읽지 않는다 */
type RecordReadSettings = {
  enabled?: boolean;
  retry?: boolean;
  staleTime?: number;
  refetchOnMount?: boolean;
};

/** 기록 하나 읽기 — 같은 조회 정의에 담당 읽기도 묶여 있어 연산을 골라 부른다. version을 주면 그 버전을 읽는다 */
export const recordQueryOptions = (options: RecordReadOptions) =>
  qOptions('Q-0023-02', 'get_records_record_id', options);

export function useRecord(options: RecordReadOptions, settings?: RecordReadSettings) {
  return useQuery({ ...recordQueryOptions(options), ...settings });
}
