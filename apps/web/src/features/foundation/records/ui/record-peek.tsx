import type { ReactNode } from 'react';

import type { RecordView } from '../../../../shared/api/generated/types.gen';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import {
  fieldOf,
  fieldText,
  lineKey,
  linesOf,
  lineText,
  valuesOf,
  type FieldValues,
  type KindScreen,
} from '../model/kind-screen';

/** 옆 패널에 처음 보이는 줄 수 — 나머지는 상세에서 */
const PEEK_LINES = 12;

/** 지금 상태를 칸처럼 보이는 자리 */
export const STATE_FIELD = '@state';

export interface RecordPeekProps {
  screen: KindScreen;
  /** 옆 패널의 이름(「고른 요구」) */
  label: string;
  screenId?: string;
  designId?: string;
  record: {
    data: RecordView | undefined;
    isError: boolean;
    error: unknown;
    isFetching: boolean;
    refetch: () => unknown;
  };
  /** 칸 값을 종류 고유 방식으로 보일 때(가리키는 기록의 이름 등) — 없으면 일반 글 */
  display?: (key: string, values: FieldValues) => string | undefined;
  onClose: () => void;
  /** 아래 단추(자세히 · 편집) */
  actions?: ReactNode;
}

/** 목록 옆에서 고른 기록 하나를 읽는 패널 — 종류 화면 정의의 엿보기 칸 · 줄 표로 그린다 */
export function RecordPeek({
  screen,
  label,
  screenId,
  designId,
  record,
  display,
  onClose,
  actions,
}: RecordPeekProps) {
  const values = valuesOf(record.data);
  const peekLines = screen.peekLines;
  const lines = peekLines ? linesOf(values, peekLines.array) : [];
  return (
    <aside
      aria-label={label}
      data-screen-id={screenId}
      data-design-id={designId}
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-text-strong">{label}</h2>
        <Button onClick={onClose} aria-label="옆 상세 닫기">
          ×
        </Button>
      </div>
      {record.isError ? (
        <ErrorState
          error={record.error}
          onRetry={() => void record.refetch()}
          retrying={record.isFetching}
        />
      ) : !record.data ? (
        <p role="status">{t('common.loading')}</p>
      ) : (
        <>
          <p className="font-mono text-md text-text-muted">{record.data.no}</p>
          <h3 className="my-2 font-semibold text-text-strong">{record.data.title}</h3>
          <dl className="mb-3 flex flex-col gap-2 text-md">
            {screen.peekFields.map((key) => {
              if (key === STATE_FIELD) {
                return (
                  <div key={key}>
                    <dt className="text-text-muted">상태</dt>
                    <dd>{record.data!.state}</dd>
                  </div>
                );
              }
              const field = fieldOf(screen, key);
              if (!field) return null;
              return (
                <div key={key}>
                  <dt className="text-text-muted">{field.label}</dt>
                  <dd className={field.multiline ? 'whitespace-pre-wrap' : undefined}>
                    {display?.(key, values) ?? fieldText(field, values[key])}
                  </dd>
                </div>
              );
            })}
          </dl>
          {peekLines ? (
            <>
              <DataTable
                label={peekLines.label}
                columns={peekLines.columns.map((column) => ({
                  key: column.key,
                  header: column.label,
                  cell: (line: (typeof lines)[number]) => lineText(column, line[column.key]),
                }))}
                rows={lines.slice(0, PEEK_LINES)}
                rowKey={(line) => lineKey(line, lines.indexOf(line))}
                emptyText={
                  screen.lineArrays.find((array) => array.name === peekLines.array)?.emptyText ?? ''
                }
              />
              {lines.length > PEEK_LINES ? (
                <p className="mt-2 text-md text-text-muted">
                  처음 {PEEK_LINES}줄 — 자세히에서 전체를 봅니다
                </p>
              ) : null}
            </>
          ) : null}
          {actions ? <div className="mt-3 flex gap-2">{actions}</div> : null}
        </>
      )}
    </aside>
  );
}
