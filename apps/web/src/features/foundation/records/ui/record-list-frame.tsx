import type { ReactNode } from 'react';

import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, SelectField, TextField } from '../../../../shared/ui/base/field';
import {
  DataTable,
  type Column,
  type DataTableProps,
} from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';

export interface RecordListFrameProps<Row> {
  /** 화면 ID */
  screenId: string;
  title: string;
  titleDesignId?: string;
  /** 제목 옆의 작은 글(유효 n / 전체 n 같은 수) */
  titleNote?: ReactNode;
  /** 머리의 주 행위(문서로 보기 · 새로 만들기 …) */
  headActions?: ReactNode;
  search: {
    /** 찾기 묶음의 이름 */
    label: string;
    keyword: string;
    onKeyword: (value: string) => void;
    keywordDesignId?: string;
    /** 조건 더 보기 */
    moreOpen: boolean;
    onMore: () => void;
    moreDesignId?: string;
    /** 걸린 조건 수 */
    filterCount: number;
    onClear: () => void;
  };
  /** 더 보는 조건(종류마다 다르다) */
  conditions?: ReactNode;
  conditionsDesignId?: string;
  /** 표 위 도구 줄의 앞자리(분류 목차 켜기 같은 종류 고유 단추) */
  toolbarStart?: ReactNode;
  pageSize: {
    value: number;
    options: readonly number[];
    onChange: (value: string) => void;
    designId?: string;
  };
  sort: {
    value: string;
    options: ReadonlyArray<readonly [string, string]>;
    onChange: (value: string) => void;
  };
  /** 골라 더 보는 열 */
  optional: {
    columns: ReadonlyArray<Column<Row>>;
    chosen: readonly string[];
    onToggle: (key: string) => void;
  };
  /** 표 위 띠(결재할 일 · 빠진 것 수 · 저장 알림 …) */
  bands?: ReactNode;
  /** 목차 · 목록 표 · 옆 패널 자리에 대신 보일 본문(휴지통 보기처럼 목록을 통째로 바꾸는 보기) */
  body?: ReactNode;
  /** 왼쪽 목차(없으면 null) */
  toc?: ReactNode;
  table: DataTableProps<Row> & { designId?: string };
  /** 오른쪽 옆 패널(엿보기 · 편집 · 결재할 일) */
  side?: ReactNode;
  /** 고른 줄 — 위 · 아래 화살표로 옆 패널의 줄을 옮긴다 */
  selection?: {
    rows: readonly Row[] | undefined;
    selectedId: string | null;
    idOf: (row: Row) => string;
    onSelect: (id: string) => void;
  };
}

/**
 * 기록 목록의 일반 틀 — 머리 · 찾기 · 더 보는 조건 · 도구 줄(쪽 크기 · 정렬 · 열 고르기) · 띠 · 목차 · 목록 표 · 옆 패널.
 * 종류마다 다른 것(열 · 조건 · 목차 · 옆 패널)은 받아서 끼운다.
 */
export function RecordListFrame<Row>({
  screenId,
  title,
  titleDesignId,
  titleNote,
  headActions,
  search,
  conditions,
  conditionsDesignId,
  toolbarStart,
  pageSize,
  sort,
  optional,
  bands,
  body,
  toc,
  table,
  side,
  selection,
}: RecordListFrameProps<Row>) {
  const { designId: tableDesignId, ...tableProps } = table;
  return (
    <div
      data-screen-id={screenId}
      onKeyDown={(event) => {
        if (
          !selection?.selectedId ||
          (event.target as HTMLElement).closest('input,textarea,select,[contenteditable]')
        )
          return;
        const rows = selection.rows;
        const index = rows?.findIndex((r) => selection.idOf(r) === selection.selectedId) ?? -1;
        const next =
          event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : -1;
        if (next >= 0 && rows?.[next]) {
          event.preventDefault();
          selection.onSelect(selection.idOf(rows[next]));
        }
      }}
    >
      <PageHead
        titleDesignId={titleDesignId}
        title={title}
        note={titleNote}
        actions={headActions}
      />
      <form
        role="search"
        aria-label={search.label}
        className="mb-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => event.preventDefault()}
      >
        <TextField
          data-design-id={search.keywordDesignId}
          label="검색어"
          type="search"
          maxLength={200}
          value={search.keyword}
          onChange={(event) => search.onKeyword(event.target.value)}
        />
        <Button
          data-design-id={search.moreDesignId}
          aria-expanded={search.moreOpen}
          onClick={search.onMore}
        >
          조건 더 보기
          {search.filterCount ? ` (${search.filterCount})` : ''}
        </Button>
        <Button onClick={search.onClear}>거르기 풀기</Button>
      </form>
      {search.moreOpen && conditions ? (
        <section
          aria-label="더 보는 조건"
          data-design-id={conditionsDesignId}
          className="mb-3 flex flex-wrap items-end gap-3"
        >
          {conditions}
        </section>
      ) : null}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {toolbarStart}
        <SelectField
          data-design-id={pageSize.designId}
          label="쪽 크기"
          value={pageSize.value}
          onChange={(e) => pageSize.onChange(e.target.value)}
        >
          {pageSize.options.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="정렬"
          value={sort.value}
          onChange={(e) => sort.onChange(e.target.value)}
        >
          {sort.options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        {optional.columns.length ? (
          <details>
            <summary className="cursor-pointer text-md text-text-link">열 고르기</summary>
            <div className="flex flex-wrap gap-3 rounded-md border border-surface-border bg-surface-raised p-3">
              {optional.columns.map((col) => (
                <Checkbox
                  key={col.key}
                  label={col.header}
                  checked={optional.chosen.includes(col.key)}
                  onChange={() => optional.onToggle(col.key)}
                />
              ))}
            </div>
          </details>
        ) : null}
      </div>
      {bands}
      {body ?? (
        <div className="body-split">
          <div className="split-pair split-toc">
            {toc ?? null}
            <div className="body-split min-w-0 w-full">
              <div className="split-pair">
                <div className="w-full min-w-0 flex-1">
                  <div data-design-id={tableDesignId}>
                    <DataTable {...tableProps} />
                  </div>
                </div>
                {side}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
