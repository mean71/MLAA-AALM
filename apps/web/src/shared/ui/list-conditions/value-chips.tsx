import { cn } from '../../lib/cn';

/**
 * 값 칩 — 목록 칸의 값을 칩으로 늘어놓고 눌러서 거른다. 눌린 칩은 aria-pressed로 알리고 다시 누르면 풀린다.
 * 고른 값이 하나뿐인 칸이면 쓰는 화면이 하나만 남기고(onChange가 새 값을 정한다), 여럿 고르는 칸이면 모은다.
 */
export function ValueChips({
  label,
  values,
  chosen,
  onToggle,
  designId,
}: {
  /** 칩 묶음의 이름(화면 읽기 프로그램이 읽는 이름) */
  label: string;
  values: readonly string[];
  chosen: readonly string[];
  onToggle: (value: string) => void;
  designId?: string;
}) {
  return (
    <div role="group" aria-label={label} data-design-id={designId} className="flex flex-wrap gap-1">
      {values.map((value) => {
        const on = chosen.includes(value);
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(value)}
            className={cn(
              'h-7 rounded-full border px-3 text-md',
              on
                ? 'border-state-selected-border bg-state-selected font-bold text-text-strong'
                : 'border-surface-border bg-surface-raised text-text-muted hover:bg-state-hover',
            )}
          >
            {value}
          </button>
        );
      })}
    </div>
  );
}
