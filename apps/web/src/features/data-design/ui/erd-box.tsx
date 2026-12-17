import type { GraphNode } from '../../../shared/ui/relation-graph';
import { cn } from '../../../shared/lib/cn';
import {
  columnSides,
  type ColumnRecord,
  type ColumnSides,
  type Level,
  type NameMode,
} from '../model/data-design';

/**
 * ERD 상자 — 표 모양. 머리(테이블 이름) 아래 칸 머리 한 줄과 컬럼 줄, 줄마다 가로 선.
 * - 데이터 모델 「둘 다」: 칸 다섯 — 키 표시 | 논리 이름 | 도메인 ‖ 물리 컬럼 | 타입. 머리는 왼쪽 논리 이름 · 오른쪽 물리 이름이 아래 칸의 논리 ‖ 물리 경계에서 갈린다
 * - 한쪽만: 칸 셋 — 키 표시 | 이름 | 도메인(논리) 또는 타입(물리)
 * - 칸 폭은 상자마다 가장 긴 글에 맞춘다(같은 상자 안에서 세로로 줄이 맞음). 없어도 되는 컬럼은 이름 뒤 「?」
 * 자세함: 이름만 = 머리만 · 키 = 키 컬럼 줄 · 전체 = 모든 컬럼 줄. 배치는 이 크기로 한 번 하고, 본문 안에는 단추를 두지 않는다
 */

/** 허브 문턱 — 참조받는 관계가 이 수 이상인 테이블의 관계는 선 대신 상자 꼬리표로 */
export const ERD_HUB = 10;

/** 상자의 컬럼 한 줄 — 좌우 칸에 「없어도 되는가」를 더함 */
export interface ErdRow extends ColumnSides {
  optional: boolean;
}

/** 상자 머리의 두 이름 — 물리 이름이 비면 빈 글 */
export interface ErdHead {
  logical: string;
  physical: string;
  /** 한쪽 모델에만 있는 테이블의 표지 */
  missing?: '물리에 없음' | '논리에 없음';
  /** 이 테이블이 걸린 설계 규칙 이름 — 머리 오른쪽 점(누르면 규칙 줄에서 강조) */
  rules?: readonly string[];
}

/** 규칙 걸림 점 — 머리 오른쪽 7px 점, 이름은 풀이 글로 */
function RuleDot({ rules }: { rules?: readonly string[] }) {
  if (!rules?.length) return null;
  return (
    <span
      className="ml-1 inline-block size-[7px] shrink-0 rounded-full bg-tone-danger-fg"
      title={`설계 규칙에 걸림 — ${rules.join(' · ')}`}
      data-erd-rule-dot=""
    />
  );
}

/** 상자의 칸 폭(둘 다 = 키 · 논리 이름 · 도메인 · 물리 컬럼 · 타입, 한쪽 = 키 · 이름 · 도메인 또는 타입)과 크기 */
export interface ErdLayout {
  cols: number[];
  w: number;
  h: number;
  rows: ErdRow[];
}

/** 머리 — 이름 줄 18 + 틈 2 + 둘째 줄 17 + 안 여백 8 + 위 띠 3 · 아래 테두리 1 (브라우저에서 잰 값) */
const HEAD = 49;
const COL_HEAD = 16;
const ROW = 18;
const PAD_Y = 3;
/** 상자 테두리 · 안 여백 */
const FRAME = 18;
const KEY = 24;
const WIDTH_MIN = 96;

/** 글 폭 어림(px) — 한글 · 한자는 글자 크기 한 칸, 나머지는 0.6칸 */
function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += (ch.codePointAt(0) ?? 0) > 0x2e80 ? size : size * 0.6;
  return w;
}
const fit = (w: number, cap: number, pad: number) => Math.min(cap, Math.ceil(w)) + pad;

/**
 * 테이블마다 상자 줄 — 키 수준은 키 표시가 있는 줄만(응답 차례 — 기본 키 먼저), 전체는 컬럼 순서.
 * 없어도 되는 것 = 필수 표시가 없고 기본 키가 아닌 컬럼
 */
export function erdRows(columns: readonly ColumnRecord[], level: Level): Map<string, ErdRow[]> {
  const ordered =
    level === '키'
      ? columns
      : [...columns].sort(
          (a, b) =>
            (a.field_values?.['col.order'] ?? Number.MAX_SAFE_INTEGER) -
            (b.field_values?.['col.order'] ?? Number.MAX_SAFE_INTEGER),
        );
  const result = new Map<string, ErdRow[]>();
  for (const column of ordered) {
    const table = column.field_values?.['col.table'];
    if (!table) continue;
    const raw = columnSides(column);
    // 키 칸은 두 글자 — 기본 키이면서 외래 키는 「PF」(칸 머리 제목에 풀이)
    const sides = { ...raw, key: raw.key === 'PK+FK' ? 'PF' : raw.key };
    if (level === '키' && !sides.key) continue;
    const optional = !column.field_values?.['col.notnull'] && !sides.key.startsWith('P');
    result.set(table, [...(result.get(table) ?? []), { ...sides, optional }]);
  }
  return result;
}

/** 이 모델에서 보일 줄 — 그 모델에 없는 컬럼(「—」)은 뺀다(둘 다는 모두) */
export function visibleRows(rows: readonly ErdRow[], mode: NameMode): ErdRow[] {
  if (mode === '논리') return rows.filter((row) => row.logical !== '—');
  if (mode === '물리') return rows.filter((row) => row.physical !== '—');
  return [...rows];
}

/** 한쪽 모델에만 있음 띠 — 머리 바로 아래 한 줄 */
/** 띠 18 + 위 틈 2 */
const BAND = 20;

/** 상자 칸 폭 · 크기 — 높이 = 머리 49(이름 · 둘째 줄) + (한쪽에만 있으면 띠 18) + (줄이 있으면 칸 머리 16 + 줄 수 × 18 + 3) */
export function erdBoxLayout(
  node: GraphNode,
  head: ErdHead,
  rowsIn: readonly ErdRow[] | undefined,
  mode: NameMode,
  level: Level,
): ErdLayout {
  const rows = level === '키' || level === '전체' ? visibleRows(rowsIn ?? [], mode) : [];
  let cols: number[];
  if (mode === '둘다') {
    let c1 = 44;
    let c2 = 0;
    let c3 = 44;
    let c4 = 0;
    for (const r of rows) {
      c1 = Math.max(c1, textWidth(r.logical, 12) + (r.optional ? 10 : 0));
      c2 = Math.max(c2, textWidth(r.domain, 11));
      c3 = Math.max(c3, textWidth(r.physical, 12));
      c4 = Math.max(c4, textWidth(r.type, 11));
    }
    c1 = fit(c1, 230, 14);
    c2 = c2 ? fit(c2, 120, 16) : 0;
    c3 = fit(c3, 260, 18);
    c4 = c4 ? fit(c4, 150, 16) : 0;
    // 머리 좌우가 아래 칸 경계에 들도록 넓힘
    const left = textWidth(head.logical, 14) + 16;
    const right =
      textWidth(head.missing ? head.physical || '—' : head.physical || '물리 이름 미정', 13) +
      16 +
      (head.rules?.length ? 12 : 0);
    if (left > KEY + c1 + c2) c1 += Math.ceil(left - KEY - c1 - c2);
    if (right > c3 + c4) c3 += Math.ceil(right - c3 - c4);
    cols = [KEY, c1, c2, c3, c4];
  } else {
    let c1 = 44;
    let c2 = 0;
    for (const r of rows) {
      const name = mode === '물리' ? r.physical : r.logical;
      c1 = Math.max(c1, textWidth(name, 12) + (r.optional ? 10 : 0));
      c2 = Math.max(c2, textWidth(mode === '물리' ? r.type : r.domain, 11));
    }
    cols = [KEY, fit(c1, 230, 14), c2 ? fit(c2, 150, 16) : 0];
  }
  const badge = node.mark ? 48 : 0;
  const dot = head.rules?.length ? 12 : 0;
  const label = textWidth(node.label, 14) + (mode === '둘다' ? 0 : badge + dot) + 8;
  const sub = textWidth(`${node.key ?? ''} · ${node.sub ?? node.kind}`, 12) + 8;
  const table = rows.length ? cols.reduce((a, b) => a + b, 0) : 0;
  const w = Math.max(WIDTH_MIN, Math.ceil(Math.max(table, label, sub) + FRAME));
  const h =
    HEAD + (head.missing ? BAND : 0) + (rows.length ? COL_HEAD + rows.length * ROW + PAD_Y : 0);
  return { cols, w, h, rows };
}

/** 칸 폭을 CSS 격자로 — 0인 칸(도메인 · 타입이 모두 빈 상자)은 접는다 */
const template = (cols: readonly number[]) => cols.map((c) => `${c}px`).join(' ');

/** 상자 머리 — 둘 다면 왼쪽 논리 · 오른쪽 물리(아래 칸 경계에서 갈림), 아니면 이름과 「미정」 표지 */
export function ErdBoxHead({
  node,
  head,
  layout,
  mode,
}: {
  node: GraphNode;
  head: ErdHead;
  layout: ErdLayout;
  mode: NameMode;
}) {
  if (mode !== '둘다') {
    return (
      <span className="flex w-full items-center gap-1">
        <b className="truncate text-md text-text-strong">{node.label}</b>
        {node.mark ? (
          <span className="ml-auto shrink-0 rounded-sm border border-tone-warning-border bg-tone-warning-bg px-1 text-xs text-tone-warning-fg">
            미정
          </span>
        ) : null}
        <RuleDot {...(head.rules ? { rules: head.rules } : {})} />
      </span>
    );
  }
  const [key, c1, c2] = layout.cols;
  return (
    <span
      className="grid w-full items-center"
      style={{
        gridTemplateColumns: `${key + c1 + c2}px minmax(0,1fr)${head.rules?.length ? ' 12px' : ''}`,
      }}
    >
      <b className="truncate text-md text-text-strong">{head.logical}</b>
      {head.missing === '물리에 없음' ? (
        <span className="truncate border-l border-surface-divider pl-1 text-sm text-text-muted">
          —
        </span>
      ) : head.physical ? (
        <b className="truncate border-l border-surface-divider pl-1 font-mono text-sm text-text-strong">
          {head.physical}
        </b>
      ) : (
        <span className="truncate border-l border-dashed border-tone-warning-border pl-1 text-sm text-tone-warning-fg">
          물리 이름 미정
        </span>
      )}
      <RuleDot {...(head.rules ? { rules: head.rules } : {})} />
    </span>
  );
}

/** 상자 본문 — 둘째 줄(번호 · 종류), 칸 머리 한 줄, 컬럼 줄(줄마다 가로 선) */
export function ErdBoxBody({
  node,
  layout,
  mode,
  detail,
  missing,
}: {
  node: GraphNode;
  layout: ErdLayout;
  mode: NameMode;
  detail: 'box' | 'label' | 'full';
  /** 한쪽 모델에만 있음 — 머리 바로 아래 주황 띠 */
  missing?: '물리에 없음' | '논리에 없음' | undefined;
}) {
  if (detail !== 'full') return null;
  const both = mode === '둘다';
  const heads = both
    ? ['', '속성', '도메인', '컬럼', '타입']
    : ['', mode === '물리' ? '컬럼' : '속성', mode === '물리' ? '타입' : '도메인'];
  const cells = (row: ErdRow): string[] =>
    both
      ? [row.key, row.logical, row.domain, row.physical, row.type]
      : mode === '물리'
        ? [row.key, row.physical, row.type]
        : [row.key, row.logical, row.domain];
  /** 이름 칸 — 둘 다 = 논리 이름 · 물리 컬럼, 한쪽 = 이름 */
  const nameCell = (i: number) => i === 1 || (both && i === 3);
  /** 글자가 고정폭인 칸 — 물리 컬럼 · 타입(도메인은 우리말 이름이라 고정폭이 아님) */
  const mono = (i: number) => (both ? i >= 3 : mode === '물리');
  const grid = { gridTemplateColumns: template(layout.cols) };
  return (
    <>
      <small className="w-full truncate text-sm text-text-muted">
        {node.key ? `${node.key} · ` : ''}
        {node.sub ?? node.kind}
      </small>
      {missing ? (
        <span
          data-erd-missing=""
          className="-mx-2 h-[18px] w-[calc(100%+1rem)] border-y border-tone-review-border bg-tone-review-bg px-2 text-xs leading-4 font-bold text-tone-review-fg"
        >
          {missing}
        </span>
      ) : null}
      {layout.rows.length ? (
        <span className="-mx-2 flex w-[calc(100%+1rem)] flex-col border-t border-surface-divider text-xs">
          <span
            className="grid h-4 items-center px-2 leading-4 text-text-muted"
            style={grid}
            title="키: PK 기본 키 · FK 외래 키 · PF 기본 키이면서 외래 키 · 「?」 없어도 됨"
          >
            {heads.map((text, i) => (
              <span
                key={i}
                className={cn(
                  'truncate',
                  both && i === 3 && 'border-l border-surface-divider pl-1',
                )}
              >
                {text}
              </span>
            ))}
          </span>
          {layout.rows.map((row, index) => (
            <span
              key={index}
              data-erd-row=""
              className="grid h-[18px] items-center border-t border-surface-divider px-2 leading-[18px] text-text-default"
              style={grid}
            >
              {cells(row).map((text, i) => {
                const missing = text === '—';
                return (
                  <span
                    key={i}
                    className={cn(
                      'truncate',
                      i === 0 && 'font-mono font-bold',
                      i === 0 &&
                        (row.key.startsWith('P')
                          ? 'text-tone-review-fg'
                          : row.key === 'FK'
                            ? 'text-tone-progress-fg'
                            : 'text-text-subtle'),
                      mono(i) && 'font-mono',
                      (i === 2 || i === 4) && 'text-text-muted',
                      both && i === 3 && 'border-l border-surface-divider pl-1',
                      missing && 'text-text-muted',
                      row.key.startsWith('P') && nameCell(i) && 'font-semibold text-text-strong',
                    )}
                  >
                    {text}
                    {row.optional && nameCell(i) && !missing ? (
                      <span className="text-text-muted" title="없어도 됨">
                        {' ?'}
                      </span>
                    ) : null}
                  </span>
                );
              })}
            </span>
          ))}
        </span>
      ) : null}
    </>
  );
}
