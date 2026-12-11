import type { ArchitectureElement } from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import type { stackOf, StackRow } from '../model/stack';
import { isElementKind } from '../model/write-screens';

/**
 * 앱별 보기 — 앱(컨테이너)마다 카드, 그 안에 딸린 요소와 기술. 기술은 요소에 고른 기술 선택의 이름이고, 고른 것이 없으면 글로 적어 둔 값이다.
 * 둘 다 없으면 점선과 「미정」.
 */
export function StackApps({
  stack,
  onlyEmpty,
  onEdit,
}: {
  stack: ReturnType<typeof stackOf>;
  onlyEmpty: boolean;
  /** 쓰기 권한이 없으면 없음 */
  onEdit?: (element: ArchitectureElement) => void;
}) {
  const keep = (row: StackRow) => !onlyEmpty || row.empty;
  const line = (row: StackRow) => (
    <li
      key={row.element.id}
      style={{ paddingLeft: row.depth * 16 }}
      className={cn(
        'flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-surface-divider py-2',
        row.empty && 'border border-dashed border-surface-border-strong',
      )}
    >
      <span className="font-mono text-md text-text-muted">{row.element.no}</span>
      <span className="font-semibold text-text-strong">{row.element.title}</span>
      <span className="text-md text-text-muted">
        {row.element.kind}
        {row.element.env ? ` · ${row.element.env}` : ''}
      </span>
      <span className={cn('text-md', row.empty ? 'text-text-muted' : 'text-text-default')}>
        {row.empty ? '미정' : row.element.tech}
      </span>
      {onEdit && isElementKind(row.element.kind) ? (
        <button
          type="button"
          data-design-id="PG-DSN-05:b-edit"
          aria-label={`${row.element.title} 기술 적기`}
          className="ml-auto text-md text-text-link underline"
          onClick={() => onEdit(row.element)}
        >
          {row.empty ? '기술 적기' : '편집'}
        </button>
      ) : null}
    </li>
  );
  if (!stack.total)
    return (
      <p className="rounded-card border border-surface-border bg-surface-raised p-6 text-text-default">
        컨테이너나 배포 노드가 아직 없습니다 — 아키텍처 뷰에서 요소를 더하면 앱별 기술이 여기에
        보입니다
      </p>
    );
  return (
    <div data-design-id="PG-DSN-05:t-app" className="flex min-w-0 flex-col gap-4">
      {stack.cards
        .filter((card) => keep(card.app) || card.parts.some(keep))
        .map((card) => (
          <section
            key={card.app.element.id}
            aria-label={`앱 ${card.app.element.title}`}
            className="rounded-card border border-surface-border bg-surface-raised p-4"
          >
            <ul>{[card.app, ...card.parts].filter(keep).map(line)}</ul>
          </section>
        ))}
      {stack.nodes.some(keep) ? (
        <section
          aria-label="배포 노드"
          className="rounded-card border border-surface-border bg-surface-raised p-4"
        >
          <h3 className="mb-2 text-lg font-bold text-text-strong">배포 노드</h3>
          <ul>{stack.nodes.filter(keep).map(line)}</ul>
        </section>
      ) : null}
      {!stack.cards.some((card) => keep(card.app) || card.parts.some(keep)) &&
      !stack.nodes.some(keep) ? (
        <p role="status" className="text-text-muted">
          기술이 빈 요소가 없습니다 — 「전부」로 돌아가 모두 봅니다
        </p>
      ) : null}
    </div>
  );
}
