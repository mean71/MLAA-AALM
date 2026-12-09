import { cn } from '../../../../shared/lib/cn';
import { Button } from '../../../../shared/ui/base/button';
import { methodClass } from '../model/interfaces';

/** 쪽 넘김 — 건수(읽어 주는 영역) · 처음 · 이전 · 다음 · 끝 */
export function Pager({
  total,
  page,
  size,
  onPage,
  designId,
}: {
  total: number;
  page: number;
  size: number;
  onPage: (page: number) => void;
  designId?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-md text-text-muted">
      <span aria-live="polite" data-design-id={designId}>
        {total}건 가운데 {total === 0 ? 0 : (page - 1) * size + 1}–{Math.min(page * size, total)}
      </span>
      {pages > 1 ? (
        <span className="ml-auto flex items-center gap-2">
          <Button disabled={page <= 1} onClick={() => onPage(1)}>
            처음
          </Button>
          <Button disabled={page <= 1} onClick={() => onPage(page - 1)}>
            이전
          </Button>
          <span>
            {page} / {pages}쪽
          </span>
          <Button disabled={page >= pages} onClick={() => onPage(page + 1)}>
            다음
          </Button>
          <Button disabled={page >= pages} onClick={() => onPage(pages)}>
            끝
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** 메서드 칩 — 색과 글자(메서드 이름)를 함께 */
export function MethodChip({ method }: { method: string }) {
  return (
    <span
      className={cn(
        'inline-block min-w-14 rounded px-2 py-0.5 text-center font-mono text-sm font-bold',
        methodClass(method),
      )}
    >
      {method}
    </span>
  );
}
