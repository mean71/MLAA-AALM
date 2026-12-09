import { useState, type ReactNode } from 'react';

import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../../shared/ui/base/field';
import {
  DataTable,
  type Column,
  type DataTableProps,
} from '../../../../shared/ui/data-grid/data-table';
import { ListConditionBar } from '../../../../shared/ui/list-conditions/list-condition-bar';
import { PageHead } from '../../../../shared/ui/page-head/page-head';

/**
 * 목록의 묶기 — 묶을 칸을 고르면 묶음마다 머리 줄(이름 · 수 · 접기)이 서고 줄은 묶음끼리 붙는다.
 * 쪽 나누기는 그대로(줄만 센다) — 서버 쪽 쪽이면 쓰는 화면이 묶음 칸을 정렬 앞에 두어 묶음끼리 붙게 한다.
 */
export interface ListGrouping<Row> {
  /** 고른 묶기(빈 값 = 묶지 않음) */
  value: string;
  /** 고를 거리 — 첫 줄은 보통 ['', '묶지 않음'] */
  options: ReadonlyArray<readonly [string, string]>;
  onChange: (value: string) => void;
  designId?: string;
  /** 줄의 묶음 열쇠 */
  keyOf: (row: Row) => string;
  /** 묶음 머리의 내용(이름 · 수) */
  header: (key: string, firstRow: Row) => ReactNode;
  /** 접은 묶음 · 접고 펴기 — useGroupFolding으로 */
  folding: ReturnType<typeof useGroupFolding>;
  /** 쪽 맨 위 묶음이 앞 쪽에서 이어지면 참 */
  continuesFromPrevious?: boolean;
  headerDesignId?: string;
  foldDesignId?: string;
}

/** 접은 묶음 열쇠 — 묶기를 바꾸면(resetKey) 비운다 */
export function useGroupFolding(resetKey: string) {
  const [state, setState] = useState<{ key: string; collapsed: string[] }>({
    key: resetKey,
    collapsed: [],
  });
  const collapsed = state.key === resetKey ? state.collapsed : [];
  return {
    collapsed,
    toggle: (key: string) =>
      setState({
        key: resetKey,
        collapsed: collapsed.includes(key)
          ? collapsed.filter((item) => item !== key)
          : [...collapsed, key],
      }),
    setAll: (keys: string[]) => setState({ key: resetKey, collapsed: keys }),
  };
}

export interface RecordListFrameProps<Row> {
  /** 화면 ID */
  screenId: string;
  title: string;
  titleDesignId?: string;
  /** 제목 옆의 작은 글(유효 n / 전체 n 같은 수) */
  titleNote?: ReactNode;
  /** 메뉴 틀(탭) 안에 놓이면 2 */
  titleLevel?: 1 | 2;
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
  /** 묶기(없으면 묶기 도구가 없다) */
  grouping?: ListGrouping<Row>;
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
 * 기록 목록의 일반 틀 — 머리 · 목록 조건 줄(찾기 · 거르기 · 정렬 · 쪽 크기 · 열 고르기 · 거르기 풀기) · 띠 · 목차 · 목록 표 · 옆 패널.
 * 종류마다 다른 것(열 · 조건 · 목차 · 옆 패널)은 받아서 끼운다.
 */
export function RecordListFrame<Row>({
  screenId,
  title,
  titleDesignId,
  titleNote,
  titleLevel,
  headActions,
  search,
  conditions,
  conditionsDesignId,
  toolbarStart,
  pageSize,
  sort,
  optional,
  grouping,
  bands,
  body,
  toc,
  table,
  side,
  selection,
}: RecordListFrameProps<Row>) {
  const { designId: tableDesignId, ...tableProps } = table;
  const grouped = grouping && grouping.value !== '' ? grouping : undefined;
  const pageGroups = grouped ? [...new Set((table.rows ?? []).map(grouped.keyOf))] : [];
  const allFolded =
    pageGroups.length > 0 && pageGroups.every((key) => grouped?.folding.collapsed.includes(key));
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
        level={titleLevel}
        actions={headActions}
      />
      <ListConditionBar
        label={search.label}
        keyword={{
          value: search.keyword,
          onChange: search.onKeyword,
          designId: search.keywordDesignId,
        }}
        filters={conditions}
        filtersDesignId={conditionsDesignId}
        filterCount={search.filterCount}
        onClear={search.onClear}
        open={search.moreOpen}
        onToggle={search.onMore}
        toggleDesignId={search.moreDesignId}
        tools={
          <>
            {toolbarStart}
            {grouping ? (
              <>
                <SelectField
                  data-design-id={grouping.designId}
                  label="묶기"
                  value={grouping.value}
                  onChange={(e) => grouping.onChange(e.target.value)}
                >
                  {grouping.options.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectField>
                {grouped ? (
                  <Button
                    data-design-id={grouping.foldDesignId}
                    disabled={!pageGroups.length}
                    onClick={() => grouping.folding.setAll(allFolded ? [] : pageGroups)}
                  >
                    {allFolded ? '모두 펴기' : '모두 접기'}
                  </Button>
                ) : null}
              </>
            ) : null}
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
            {optional.columns.length ? (
              <details className="relative">
                <summary className="cursor-pointer text-md text-text-link">열 고르기</summary>
                <div className="absolute right-0 z-dropdown mt-1 grid w-max max-w-80 gap-2 rounded-md border border-surface-border bg-surface-popover p-3 shadow-md">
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
          </>
        }
      />
      {bands}
      {body ?? (
        <div className="body-split">
          <div className="split-pair split-toc">
            {toc ?? null}
            <div className="body-split min-w-0 w-full">
              <div className="split-pair">
                <div className="w-full min-w-0 flex-1">
                  <div data-design-id={tableDesignId}>
                    <DataTable
                      {...tableProps}
                      groups={
                        grouped
                          ? {
                              keyOf: grouped.keyOf,
                              header: grouped.header,
                              collapsed: grouped.folding.collapsed,
                              onToggle: grouped.folding.toggle,
                              continuesFromPrevious: grouped.continuesFromPrevious,
                              designId: grouped.headerDesignId,
                            }
                          : tableProps.groups
                      }
                    />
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
