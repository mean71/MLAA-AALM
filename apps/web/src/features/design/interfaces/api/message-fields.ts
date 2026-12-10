import { postProjectsProjectIdRecordsBatch } from '../../../../shared/api/generated/sdk.gen';
import type { RecordView } from '../../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { valuesOf } from '../../../foundation/records';

/** 전문 항목의 차례를 바꾼다 — 한 번에 보내고, 하나라도 거부되면 아무것도 저장하지 않는다 */
export const swapOrder = (projectId: string, rows: ReadonlyArray<readonly [RecordView, number]>) =>
  postProjectsProjectIdRecordsBatch({
    headers: writeHeaders(crypto.randomUUID()),
    path: { project_id: projectId },
    body: {
      mode: '전부 아니면 없음',
      items: rows.map(([record, order]) => ({
        op: '고치기' as const,
        client_key: record.id,
        record_id: record.id,
        base_version: record.version,
        title: record.title ?? '',
        field_values: { ...valuesOf(record), 'exf.order': order },
      })),
    },
    throwOnError: true,
  });
