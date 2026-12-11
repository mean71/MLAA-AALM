import type {
  ArchitectureStack,
  TechStackItem,
  TechStackSelection,
} from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { StatusBadge } from '../../../shared/ui/base/status-badge';

const CELL =
  'border-b border-surface-divider px-3 py-2 align-top break-keep [overflow-wrap:anywhere]';

/** 줄의 동작 — 쓰기 권한이 없으면 편집 · 삭제 · 적기가 없다 */
export interface SelectionActions {
  peek: (selection: TechStackSelection) => void;
  edit?: (selection: TechStackSelection) => void;
  remove?: (selection: TechStackSelection) => void;
  add?: (item: string) => void;
}

export function SelectionButtons({
  selection,
  actions,
}: {
  selection: TechStackSelection;
  actions: SelectionActions;
}) {
  return (
    <span className="whitespace-nowrap">
      {actions.edit ? (
        <button
          type="button"
          data-design-id="PG-DSN-05:b-edit"
          aria-label={`${selection.name} 편집`}
          className="mr-2 text-text-link underline"
          onClick={() => actions.edit?.(selection)}
        >
          편집
        </button>
      ) : null}
      {actions.remove ? (
        <button
          type="button"
          aria-label={`${selection.name} 삭제`}
          className="text-text-link underline"
          onClick={() => actions.remove?.(selection)}
        >
          삭제
        </button>
      ) : null}
    </span>
  );
}

function Marks({ item, selection }: { item?: TechStackItem; selection?: TechStackSelection }) {
  return (
    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
      {item && !item.required && item.level !== '필수' ? (
        <span className="text-sm text-text-muted">{item.level}</span>
      ) : null}
      {selection?.sel_state === '조건부' || selection?.sel_state === '미정' ? (
        <StatusBadge tone="info">{selection.sel_state}</StatusBadge>
      ) : null}
      {selection?.version_missing ? <StatusBadge tone="warning">버전 필요</StatusBadge> : null}
    </span>
  );
}

/** 표준 항목 보기 — 항목표의 묶음마다 한 줄 = 표준 항목 · 제품 이름과 설명 · 버전. 비어 있는 선택 항목은 묶음 아래 한 줄에 모은다 */
export function StackCatalog({
  stack,
  onlyUndecided,
  actions,
}: {
  stack: ArchitectureStack;
  onlyUndecided: boolean;
  actions: SelectionActions;
}) {
  const known = new Set(stack.groups.flatMap((group) => group.items.map((item) => item.id)));
  const kept = (selection: TechStackSelection) => !onlyUndecided || selection.sel_state === '미정';
  const of = (item: string) =>
    stack.selections.filter((selection) => selection.std_item === item && kept(selection));
  const others = stack.selections.filter(
    (selection) => (!selection.std_item || !known.has(selection.std_item)) && kept(selection),
  );

  const row = (item: TechStackItem | undefined, selection: TechStackSelection) => (
    <tr key={selection.id}>
      <th scope="row" className={CELL + ' w-56 text-left font-semibold text-text-strong'}>
        {item?.name ?? <span className="font-mono text-text-muted">{selection.no}</span>}
        <Marks item={item} selection={selection} />
      </th>
      <td className={CELL}>
        <button
          type="button"
          className="text-left font-semibold text-text-link underline"
          onClick={() => actions.peek(selection)}
        >
          {selection.sel_state === '해당 없음' ? '해당 없음' : selection.name}
        </button>
        <span className="ml-2 text-text-muted">
          {selection.sel_state === '해당 없음' ? selection.na_reason : selection.description}
        </span>
      </td>
      <td className={CELL + ' w-32'}>{selection.tech_ver}</td>
      <td className={CELL + ' w-24'}>
        <SelectionButtons selection={selection} actions={actions} />
      </td>
    </tr>
  );

  const blank = (item: TechStackItem) => (
    <tr key={item.id} className={cn(item.required && 'bg-tone-warning-bg')}>
      <th scope="row" className={CELL + ' w-56 text-left font-semibold text-text-strong'}>
        {item.name}
        <Marks item={item} />
      </th>
      <td className={CELL} colSpan={2}>
        {item.required ? (
          <>
            <b className="text-tone-warning-fg">입력 필요</b>
            {item.followed_by ? (
              <span className="ml-2 text-text-muted">{item.followed_by}</span>
            ) : null}
          </>
        ) : (
          <span className="text-text-muted">미정</span>
        )}
      </td>
      <td className={CELL + ' w-24'}>
        {actions.add ? (
          <button
            type="button"
            aria-label={`${item.name} 적기`}
            className="text-text-link underline"
            onClick={() => actions.add?.(item.id)}
          >
            적기
          </button>
        ) : null}
      </td>
    </tr>
  );

  const section = (
    id: string,
    name: string,
    note: string,
    body: React.ReactNode,
    foot?: React.ReactNode,
  ) => (
    <section key={id} className="rounded-card border border-surface-border bg-surface-raised">
      <div className="flex flex-wrap items-baseline gap-x-3 border-b border-surface-border px-3 py-2">
        <h3 className="text-lg font-bold text-text-strong">{name}</h3>
        <span className="ml-auto text-md text-text-muted">{note}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-collapse text-md">
          <caption className="sr-only">표준 항목 — {name}</caption>
          <tbody>{body}</tbody>
        </table>
      </div>
      {foot}
    </section>
  );

  return (
    <div data-design-id="PG-DSN-05:t-cat" className="flex min-w-0 flex-col gap-4">
      {stack.groups
        .filter((group) => group.visible)
        .map((group) => {
          const shown = group.items.filter((item) => item.visible);
          const rows = shown.flatMap((item) => {
            const own = of(item.id);
            if (own.length) return own.map((selection) => row(item, selection));
            if (onlyUndecided) return [];
            return item.required || item.level === '권장' ? [blank(item)] : [];
          });
          const optional = onlyUndecided
            ? []
            : shown.filter(
                (item) => !item.required && item.level === '선택' && !of(item.id).length,
              );
          if (!rows.length && !optional.length) return null;
          const note = [
            group.missing ? `입력 필요 ${group.missing}` : '',
            group.version_missing ? `버전 필요 ${group.version_missing}` : '',
          ]
            .filter(Boolean)
            .join(' · ');
          return section(
            group.id,
            group.name,
            note,
            rows,
            optional.length ? (
              <p className="flex flex-wrap items-baseline gap-x-2 px-3 py-2 text-md text-text-muted">
                <span>선택 항목</span>
                {optional.map((item) =>
                  actions.add ? (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={`${item.name} 적기`}
                      className="text-text-link underline"
                      onClick={() => actions.add?.(item.id)}
                    >
                      {item.name}
                    </button>
                  ) : (
                    <span key={item.id}>{item.name}</span>
                  ),
                )}
              </p>
            ) : undefined,
          );
        })}
      {others.length
        ? section(
            'others',
            '그 밖의 기술 선택',
            '',
            others.map((selection) => row(undefined, selection)),
          )
        : null}
      {onlyUndecided && !stack.selections.some(kept) ? (
        <p role="status" className="text-text-muted">
          미정인 기술 선택이 없습니다 — 「전부」로 돌아가 모두 봅니다
        </p>
      ) : null}
    </div>
  );
}
