import type { GraphNode } from '../../../shared/ui/relation-graph';
import { cn } from '../../../shared/lib/cn';
import type { ColumnSides, Level, NameMode } from '../model/data-design';

/**
 * ERD 상자의 크기와 본문 — 머리(이름 · 둘째 줄) 아래 컬럼 줄. 배치는 이 크기로 한 번 하고(같은 자료 = 같은 배치), 본문 안에는 단추를 두지 않는다.
 * 표시 수준: 이름만 = 머리만 · 키 = 키 컬럼 줄 · 전체 = 모든 컬럼 줄. 데이터 모델 「둘 다」면 줄마다 다섯 칸(키 · 논리 이름 · 도메인 ‖ 물리 컬럼 · 데이터 타입)
 */

/** 허브 문턱 — 참조받는 관계가 이 수 이상인 테이블의 관계는 선 대신 상자 꼬리표로 */
export const ERD_HUB = 10;

const HEAD = 40;
const ROW = 18;
const PAD_Y = 8;
const WIDTH_MIN = 96;
const WIDTH_MAX = 240;
const WIDTH_MAX_BOTH = 360;

/** 글 폭 어림(px) — 한글 · 한자는 글자 크기 한 칸, 나머지는 0.6칸 */
function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += (ch.codePointAt(0) ?? 0) > 0x2e80 ? size : size * 0.6;
  return w;
}

/** 이 모델에서 보일 줄 — 그 모델에 없는 컬럼(「—」)은 뺀다 */
export function visibleRows(rows: readonly ColumnSides[], mode: NameMode): ColumnSides[] {
  if (mode === '논리') return rows.filter((row) => row.logical !== '—');
  if (mode === '물리') return rows.filter((row) => row.physical !== '—');
  return [...rows];
}

/** 상자 크기 — 이름 · 둘째 줄 · 줄 글의 폭(상한 240, 「둘 다」 360), 높이 = 머리 + 줄 수 × 18 (+ 물리 이름 미정 표지 한 줄) */
export function erdBoxSize(
  node: GraphNode,
  rows: readonly ColumnSides[] | undefined,
  mode: NameMode,
  level: Level,
): { w: number; h: number } {
  const shown = level === '키' || level === '전체' ? visibleRows(rows ?? [], mode) : [];
  const both = mode === '둘다';
  const head = Math.max(
    textWidth(node.label, 14) + (node.mark ? 64 : 0),
    textWidth(node.sub ?? node.kind, 12),
  );
  const row = shown.reduce((most, r) => {
    const w = both
      ? 32 +
        textWidth(r.logical, 12) +
        textWidth(r.domain, 12) +
        textWidth(r.physical, 12) +
        textWidth(r.type, 12) +
        48
      : 32 + textWidth(mode === '물리' ? r.physical : r.logical, 12);
    return Math.max(most, w);
  }, 0);
  const max = both ? WIDTH_MAX_BOTH : WIDTH_MAX;
  const w = Math.min(max, Math.max(WIDTH_MIN, Math.ceil((Math.max(head, row) + 20) / 8) * 8));
  const h = HEAD + shown.length * ROW + (node.mark ? ROW : 0) + (shown.length ? PAD_Y : 0);
  return { w, h };
}

/** 상자 본문 — 둘째 줄(슈퍼타입 · 종류), 물리 이름 미정 표지, 컬럼 줄 */
export function ErdBoxBody({
  node,
  rows,
  mode,
  level,
  detail,
}: {
  node: GraphNode;
  rows: readonly ColumnSides[] | undefined;
  mode: NameMode;
  level: Level;
  detail: 'box' | 'label' | 'full';
}) {
  if (detail !== 'full') return null;
  const shown = level === '키' || level === '전체' ? visibleRows(rows ?? [], mode) : [];
  const both = mode === '둘다';
  return (
    <>
      <small className="w-full truncate text-sm text-text-muted">{node.sub ?? node.kind}</small>
      {node.mark ? (
        <small className="w-full truncate border-t border-dashed border-tone-warning-border text-xs leading-[18px] text-tone-warning-fg">
          {node.mark}
        </small>
      ) : null}
      {shown.length ? (
        <span
          className={cn(
            'grid w-full border-t border-surface-divider text-xs leading-[18px] text-text-default',
            both
              ? 'grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)]'
              : 'grid-cols-[2rem_minmax(0,1fr)]',
          )}
        >
          {shown.map((row, index) => (
            <span key={index} className="contents">
              <span className="truncate font-semibold text-text-muted">{row.key}</span>
              {both ? (
                <>
                  <span className="truncate">{row.logical}</span>
                  <span className="truncate text-text-muted">{row.domain}</span>
                  <span className="truncate border-l border-surface-divider pl-1">
                    {row.physical}
                  </span>
                  <span className="truncate text-text-muted">{row.type}</span>
                </>
              ) : (
                <span className="truncate">{mode === '물리' ? row.physical : row.logical}</span>
              )}
            </span>
          ))}
        </span>
      ) : null}
    </>
  );
}
