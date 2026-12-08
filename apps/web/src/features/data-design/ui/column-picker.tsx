import { useState } from 'react';

import { useRecord } from '../../../shared/api/use-record';
import { SelectField } from '../../../shared/ui/base/field';
import { useTableDetail } from '../api/data-design';
import type { DesignRecord } from '../model/data-design';

export interface TableChoice {
  id: string;
  label: string;
}

/**
 * 컬럼 고름(두 단계) — 테이블을 고르면 그 테이블의 컬럼이 나온다. 고친 컬럼을 열면 그 컬럼의 테이블을 읽어 먼저 고른다.
 * 공통 편집 틀은 아직 칸마다 다른 입력을 끼울 자리가 없어, 편집 패널의 「가리키는 컬럼」은 지금 한 목록(테이블 · 컬럼)으로 고른다.
 * 공통 틀이 칸 입력을 받게 되면 이 고름을 「가리키는 컬럼」 칸에 끼운다.
 */
export function ColumnPicker({
  label,
  hint,
  value,
  tables,
  disabled,
  error,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  tables: readonly TableChoice[];
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  const current = useRecord(
    { path: { record_id: value } },
    { enabled: Boolean(value), retry: false },
  );
  const [picked, setPicked] = useState<string | null>(null);
  const ownerTable = (current.data as DesignRecord<{ 'col.table'?: string }> | undefined)
    ?.field_values?.['col.table'];
  const tableId = picked ?? ownerTable ?? '';
  const detail = useTableDetail(tableId, Boolean(tableId));
  return (
    <div className="flex flex-col gap-2">
      <div data-design-id="PG-DSN-22-T1:f-fkt">
        <SelectField
          label={`${label} — 테이블`}
          optional
          value={tableId}
          disabled={disabled}
          onChange={(event) => {
            setPicked(event.target.value);
            onChange('');
          }}
        >
          <option value="">없음</option>
          {tables.map((table) => (
            <option key={table.id} value={table.id}>
              {table.label}
            </option>
          ))}
        </SelectField>
        {hint ? <p className="mt-1 text-md text-text-muted">{hint}</p> : null}
      </div>
      {tableId ? (
        <div data-design-id="PG-DSN-22-T1:f-fkc">
          <SelectField
            label={`${label} — 컬럼`}
            value={value}
            error={error}
            disabled={disabled || !detail.data}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">{detail.data ? '컬럼을 고르세요' : '컬럼을 읽는 중…'}</option>
            {(detail.data?.columns ?? []).map((column) => (
              <option key={column.id} value={column.id}>
                {column.field_values?.['col.lname'] ?? column.title ?? column.no}
              </option>
            ))}
          </SelectField>
        </div>
      ) : null}
    </div>
  );
}
