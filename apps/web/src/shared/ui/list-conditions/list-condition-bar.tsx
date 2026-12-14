import { useId, type ReactNode } from 'react';

import { cn } from '../../lib/cn';
import { Button } from '../base/button';

export interface ListConditionBarProps {
  /** 찾기 묶음의 이름(화면 읽기 프로그램이 읽는 이름) */
  label: string;
  keyword: {
    value: string;
    onChange: (value: string) => void;
    designId?: string;
    /** 무엇으로 찾는지 — 번호 · 제목으로 찾지 않는 목록만 준다 */
    placeholder?: string;
  };
  /** 거르기 칸들 — 넓은 폭에서는 같은 줄에 놓이고 이름이 칸 옆에 붙는다 */
  filters?: ReactNode;
  filtersDesignId?: string;
  /** 걸린 거르기 수 */
  filterCount: number;
  onClear: () => void;
  /** 좁은 폭에서 거르기 칸을 펼쳤는가 */
  open: boolean;
  onToggle: () => void;
  toggleDesignId?: string;
  /** 정렬 · 쪽 크기 · 열 고르기처럼 줄 끝에 놓는 도구 */
  tools?: ReactNode;
  /** 고른 조건으로 다시 읽는 중인가 — 「적용 중」을 보인다 */
  applying?: boolean;
}

/**
 * 목록 조건 줄 — 찾기 · 거르기 · 정렬 · 쪽 크기 · 거르기 풀기를 표 위 한 줄에 둔다(넓은 폭에서 넘치면 감긴다).
 * 거르기 칸의 이름은 칸 옆에 붙어 줄이 세로로 쌓이지 않는다. 좁은 폭에서는 거르기 칸이 접히고 [조건 더 보기 (n)]로 편다.
 * 조건 값을 주소에 남기는 일은 쓰는 화면이 한다(새로 고침 · 뒤로 가기에 유지).
 */
export function ListConditionBar({
  label,
  keyword,
  filters,
  filtersDesignId,
  filterCount,
  onClear,
  open,
  onToggle,
  toggleDesignId,
  tools,
  applying = false,
}: ListConditionBarProps) {
  const id = useId();
  const filtersId = id + '-filters';
  return (
    <form
      role="search"
      aria-label={label}
      className="list-conditions mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-surface-border bg-surface-raised px-3 py-2"
      onSubmit={(event) => event.preventDefault()}
    >
      <input
        data-design-id={keyword.designId}
        aria-label="검색어"
        placeholder={keyword.placeholder ?? '번호나 제목으로 찾기'}
        type="search"
        maxLength={200}
        value={keyword.value}
        onChange={(event) => keyword.onChange(event.target.value)}
        className="input h-9 w-full min-w-0 rounded-md border border-surface-border-strong bg-surface-bg px-3 text-text-strong tablet:w-60"
      />
      {filters ? (
        <Button
          data-design-id={toggleDesignId}
          className="tablet:hidden"
          aria-expanded={open}
          aria-controls={filtersId}
          onClick={onToggle}
        >
          조건 더 보기{filterCount ? ` (${filterCount})` : ''}
        </Button>
      ) : null}
      {filters ? (
        <div
          id={filtersId}
          role="group"
          aria-label="거르기"
          data-design-id={filtersDesignId}
          className={cn(
            'w-full flex-wrap items-center gap-x-3 gap-y-2 tablet:flex tablet:w-auto',
            open ? 'flex' : 'hidden',
            // 칸의 이름을 칸 옆으로 — 공용 칸(이름 위 · 칸 아래)을 이 줄에서만 가로로 눕힌다
            '[&_.flex-col]:flex-row [&_.flex-col]:items-center [&_.flex-col]:gap-2',
            '[&_label]:text-md [&_label]:font-regular [&_label]:text-text-muted',
            '[&_label>span.block]:sr-only [&_select]:h-9',
          )}
        >
          {filters}
        </div>
      ) : null}
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-2 tablet:ml-auto',
          '[&_.flex-col]:flex-row [&_.flex-col]:items-center [&_.flex-col]:gap-2',
          '[&_label]:text-md [&_label]:font-regular [&_label]:text-text-muted',
          '[&_label>span.block]:sr-only [&_select]:h-9',
        )}
      >
        {tools}
        <span aria-live="polite" className="text-md text-text-muted">
          {applying ? '적용 중' : ''}
        </span>
        <Button onClick={onClear}>거르기 풀기</Button>
      </div>
    </form>
  );
}
