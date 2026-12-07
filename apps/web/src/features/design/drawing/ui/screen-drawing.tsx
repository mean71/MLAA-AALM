import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../../../shared/ui/base/button';

import {
  PC_WIDTH,
  TOKEN_VERSION,
  UI_MAP,
  altText,
  computeDrawing,
  linesOfText,
  scaleOf,
  type DrawingModel,
  type DrawnArea,
  type DrawnItem,
} from '../model/drawing';

/** 12칸 폭 몫 — 테일윈드가 글자 그대로 찾도록 줄마다 적는다 */
const SPAN: Record<number, string> = {
  1: 'col-span-1',
  2: 'col-span-2',
  3: 'col-span-3',
  4: 'col-span-4',
  5: 'col-span-5',
  6: 'col-span-6',
  7: 'col-span-7',
  8: 'col-span-8',
  9: 'col-span-9',
  10: 'col-span-10',
  11: 'col-span-11',
  12: 'col-span-12',
};
const GRID: Record<number, string> = {
  2: 'grid grid-cols-2 gap-2',
  3: 'grid grid-cols-3 gap-2',
  4: 'grid grid-cols-4 gap-2',
};
const ALIGN: Record<string, string> = {
  왼쪽: 'justify-start',
  가운데: 'justify-center',
  오른쪽: 'justify-end',
  양끝: 'justify-between',
};
const SHAPE: Record<string, string> = {
  없음: '',
  머리: 'border-b border-surface-border pb-2',
  카드: 'rounded-md border border-surface-border bg-surface-raised p-3',
  띠: 'rounded-md border border-tone-info-border bg-tone-info-bg px-3 py-2',
  '위 띠': 'border-b border-surface-border bg-frame-bg px-3 py-2',
  '옆 판': 'rounded-md border border-surface-border bg-surface-sunken p-3',
};

function itemsLayout(layout: string, align: string): string {
  const grid = /^격자 (\d)칸$/.exec(layout);
  if (grid) return GRID[Number(grid[1])] ?? GRID[2];
  if (layout === '나란히') return `flex flex-wrap items-center gap-2 ${ALIGN[align] ?? ''}`;
  return 'flex flex-col gap-2';
}

export interface ScreenDrawingProps {
  model: DrawingModel;
  /** 구성요소 번호를 그림 위에 보일지 */
  showNumbers: boolean;
  /** 강조할 구성요소 번호(표의 줄에서 고름) */
  highlight: string | null;
  /** 그림 위 번호를 누름 — 표의 그 줄로 */
  onNumber: (no: string) => void;
  /** 보는 사람의 테마(밝음 · 어두움) — 그린 근거에 적는다 */
  theme: 'light' | 'dark';
}

/**
 * 자료에서 그린 화면 그림 — 그리기 모델 · 제품 기본 대응표 · 디자인 토큰에서 열 때마다 계산해 그린다(저장하지 않음).
 * PC 폭으로 그리고 놓일 자리의 폭에 맞춰 줄여 보인다. 그림은 이미지 하나로 읽히고(대체 글) 내용은 구성요소 표가 맡는다.
 */
export function ScreenDrawing({
  model,
  showNumbers,
  highlight,
  onNumber,
  theme,
}: ScreenDrawingProps) {
  const drawing = useMemo(() => computeDrawing(model), [model]);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<number>(PC_WIDTH);
  const [height, setHeight] = useState(0);
  const [fit, setFit] = useState(true);
  useLayoutEffect(() => {
    const measure = () => {
      if (frame.current) setAvailable(frame.current.clientWidth || PC_WIDTH);
      if (canvas.current) setHeight(canvas.current.scrollHeight);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    if (frame.current) observer.observe(frame.current);
    if (canvas.current) observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  const scale = fit ? scaleOf(available) : 100;
  // 표에서 고른 구성요소를 그림에서도 보이게 — 그 자리로 옮긴다
  useEffect(() => {
    if (!highlight || !canvas.current) return;
    const target = canvas.current.querySelector<HTMLElement>(
      `[data-drawing-no="${CSS.escape(highlight)}"]`,
    );
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [highlight]);
  const { counts } = drawing;
  const alt = altText(model, drawing, scale);
  const basis = [
    `화면 설계 v${model.basis.design_version}`,
    `대응표 판 ${UI_MAP.version}`,
    `토큰 판 ${TOKEN_VERSION}`,
    theme === 'dark' ? '어두운 테마' : '밝은 테마',
  ].join(' · ');
  const number = (no: string, own: boolean) =>
    showNumbers && own ? (
      <span
        aria-hidden="true"
        className={`absolute -left-2 -top-2 z-10 flex h-5 min-w-5 cursor-pointer items-center justify-center rounded-full px-1 text-xs font-bold ${
          highlight === no
            ? 'bg-brand-primary text-brand-on-primary'
            : 'bg-tone-danger-fg text-text-inverse'
        }`}
        onClick={() => onNumber(no)}
      >
        {no}
      </span>
    ) : null;

  const renderItem = (drawn: DrawnItem) => (
    <div
      key={`${drawn.item.source_screen_id}:${drawn.item.no}`}
      data-drawing-no={drawn.own ? drawn.item.no : undefined}
      className={`relative min-w-0 ${drawn.own ? '' : 'opacity-70'} ${
        highlight === drawn.item.no && drawn.own ? 'rounded-sm ring-2 ring-focus-ring' : ''
      }`}
      title={drawn.item.name}
    >
      {number(drawn.item.no, drawn.own)}
      <Assembly drawn={drawn} />
    </div>
  );
  const renderArea = (area: DrawnArea): ReactNode => (
    <section
      key={`${area.area.source_screen_id}:${area.area.no}`}
      className={`relative min-w-0 ${SHAPE[area.shape] ?? ''} ${area.own ? '' : 'opacity-90'}`}
    >
      {number(area.area.no, area.own)}
      {area.shape === '카드' ? (
        <p className="mb-2 text-sm font-semibold text-text-strong">{area.area.name}</p>
      ) : null}
      <div className={itemsLayout(area.layout, area.align)}>
        {area.children.map((child) =>
          'item' in child ? renderItem(child.item) : renderArea(child.area),
        )}
      </div>
    </section>
  );
  const { places, loose } = drawing;
  const sideFirst = places.옆.some((a) => a.area.layout?.side === '왼쪽');
  return (
    <div data-design-id="PG-DSN-12-T1:mock">
      <p
        data-design-id="PG-DSN-12-T1:pic-basis"
        className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted"
      >
        <span className="font-semibold text-text-strong">
          PC {PC_WIDTH}px · {scale >= 100 ? '실제 크기' : `${scale}%로 줄여 봄`}
        </span>
        <span role="group" aria-label="그림 크기" className="inline-flex gap-1">
          <Button
            variant={fit ? 'primary' : 'secondary'}
            aria-pressed={fit}
            onClick={() => setFit(true)}
          >
            폭에 맞춤
          </Button>
          <Button
            variant={fit ? 'secondary' : 'primary'}
            aria-pressed={!fit}
            onClick={() => setFit(false)}
          >
            실제 크기
          </Button>
        </span>
        <span>뼈대로 그린 것 {counts.skeleton}</span>
        <span className={counts.cannot ? 'font-semibold text-tone-danger-fg' : ''}>
          그릴 수 없는 구성요소 {counts.cannot}
        </span>
        <span>{basis}</span>
      </p>
      <div
        ref={frame}
        role="img"
        aria-label={alt}
        className={`w-full rounded-md border border-surface-border bg-surface-bg ${
          fit ? 'overflow-hidden' : 'overflow-x-auto'
        }`}
        style={{ height: height ? Math.ceil((height * scale) / 100) + (fit ? 0 : 16) : undefined }}
      >
        <div
          ref={canvas}
          className="grid origin-top-left gap-3 bg-surface-bg p-4 text-md text-text-default"
          style={{ width: PC_WIDTH, transform: `scale(${scale / 100})` }}
        >
          {places.위.map(renderArea)}
          {loose.length ? (
            <div className="flex flex-wrap items-center gap-2">{loose.map(renderItem)}</div>
          ) : null}
          {places.본문.length || places.옆.length ? (
            <div className="grid grid-cols-12 items-start gap-3">
              {(sideFirst ? [...places.옆, ...places.본문] : [...places.본문, ...places.옆]).map(
                (area) => (
                  <div
                    key={`${area.area.source_screen_id}:${area.area.no}`}
                    className={SPAN[area.width]}
                  >
                    {renderArea(area)}
                  </div>
                ),
              )}
            </div>
          ) : null}
          {places.아래.map(renderArea)}
          {!model.areas.length && !model.items.length ? (
            <p className="text-text-muted">구성요소가 아직 없습니다</p>
          ) : null}
        </div>
      </div>
      {drawing.cannot.length ? (
        <div
          data-design-id="PG-DSN-12-T1:pic-cant"
          className="mt-2 rounded-md border border-dashed border-tone-danger-border bg-tone-danger-bg px-3 py-2 text-sm text-tone-danger-fg"
        >
          <p className="font-semibold">그릴 수 없는 구성요소 {drawing.cannot.length}</p>
          <ul className="mt-1 grid gap-1">
            {drawing.cannot.map((row) => (
              <li key={row.no}>
                <button
                  type="button"
                  className="text-left underline"
                  onClick={() => onNumber(row.no)}
                >
                  {row.no} {row.name}
                </button>{' '}
                — {row.reason} · 고치는 곳: {row.fix}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {drawing.skeleton.length ? (
        <details className="mt-2 rounded-md border border-dashed border-surface-border px-3 py-2 text-sm text-text-muted">
          <summary className="cursor-pointer font-semibold text-text-strong">
            뼈대로 그린 구성요소 {drawing.skeleton.length}
          </summary>
          <ul className="mt-1 grid gap-1">
            {drawing.skeleton.map((row) => (
              <li key={row.no}>
                <button
                  type="button"
                  className="text-left underline"
                  onClick={() => onNumber(row.no)}
                >
                  {row.no} {row.name}
                </button>{' '}
                — {row.reason} · 고치는 곳: {row.fix}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function Skeleton({ wide = false }: { wide?: boolean }) {
  return (
    <i
      aria-hidden="true"
      className={`inline-block h-2 rounded-full bg-surface-border ${wide ? 'w-24' : 'w-12'}`}
    />
  );
}

/** 짜임 — 대응표 줄의 조립 이름대로 작은 모양을 그린다. 뼈대 줄 · 그릴 수 없음은 따로 */
function Assembly({ drawn }: { drawn: DrawnItem }) {
  const { item, match } = drawn;
  const value = item.example || item.default || '';
  if (match.kind === 'cannot') {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-dashed border-tone-danger-border px-2 py-1 text-sm text-tone-danger-fg">
        {item.name} — 그릴 수 없음
      </span>
    );
  }
  if (match.kind === 'skeleton') {
    return (
      <span className="inline-flex items-center gap-2 rounded-sm border border-dashed border-surface-border px-2 py-1 text-sm text-text-muted">
        <span>{item.name}</span>
        <Skeleton />
      </span>
    );
  }
  const options = linesOfText(item.options);
  const columns = linesOfText(item.columns);
  switch (match.row.assembly) {
    case '단추':
      return (
        <span className="inline-flex items-center rounded-md border border-surface-border bg-surface-raised px-3 py-1 text-sm text-text-default">
          {match.expr === '값' ? value || item.name : item.name}
        </span>
      );
    case '제목':
      return <span className="text-2xl font-bold text-text-strong">{value || item.name}</span>;
    case '배지':
      return (
        <span className="inline-flex rounded-full border border-tone-neutral-border bg-tone-neutral-bg px-2 text-xs text-tone-neutral-fg">
          {value || item.name}
        </span>
      );
    case '글':
    case '지금 위치':
      return <span className="text-sm text-text-link underline">{value || item.name}</span>;
    case '값':
      return <span className="text-sm text-text-default">{value || <Skeleton wide />}</span>;
    case '이름과 값':
    case '표지와 글':
      return (
        <span className="inline-flex items-baseline gap-2 text-sm">
          <span className="text-text-muted">{item.name}</span>
          <span className="text-text-default">{value || <Skeleton />}</span>
        </span>
      );
    case '칸':
      return (
        <span className="grid gap-1 text-sm">
          <span className="text-text-muted">
            {item.name}
            {item.required === false ? ' 선택' : ''}
          </span>
          <span className="flex h-8 items-center justify-between rounded-md border border-surface-border bg-surface-raised px-2 text-text-muted">
            <span>{value || options[0] || ''}</span>
            {item.ui_type === '드롭다운' ? <span aria-hidden="true">▾</span> : null}
          </span>
        </span>
      );
    case '체크':
      return (
        <span className="inline-flex items-center gap-2 text-sm">
          <span
            aria-hidden="true"
            className="h-4 w-4 rounded-sm border border-surface-border-strong"
          />
          {item.name}
        </span>
      );
    case '탭 줄':
    case '작은 탭':
    case '고르는 묶음':
      return (
        <span className="inline-flex gap-1 border-b border-surface-border text-sm">
          {(options.length ? options : [item.name]).map((option, i) => (
            <span
              key={option}
              className={`px-2 py-1 ${i === 0 ? 'border-b-2 border-brand-primary font-semibold text-text-strong' : 'text-text-muted'}`}
            >
              {option}
            </span>
          ))}
        </span>
      );
    case '거르는 줄':
      return (
        <span className="flex w-full items-center gap-2 rounded-md border border-surface-border bg-surface-raised px-2 py-1 text-sm text-text-muted">
          <span>{item.name}</span>
          <Skeleton wide />
        </span>
      );
    case '표':
      return (
        <span className="block w-full overflow-hidden rounded-md border border-table-border text-sm">
          <span className="flex gap-3 bg-table-header-bg px-2 py-1 font-semibold text-text-strong">
            {(columns.length ? columns : [item.name]).map((column) => (
              <span key={column} className="min-w-0 flex-1 truncate">
                {column}
              </span>
            ))}
          </span>
          {[0, 1, 2].map((row) => (
            <span key={row} className="flex gap-3 border-t border-table-border px-2 py-2">
              {(columns.length ? columns : [item.name]).map((column) => (
                <span key={column} className="min-w-0 flex-1">
                  <Skeleton />
                </span>
              ))}
            </span>
          ))}
        </span>
      );
    case '이미지':
      return (
        <span
          aria-hidden="true"
          className="inline-block h-8 w-8 rounded-full border border-surface-border bg-surface-sunken"
        />
      );
    case '안내':
      return (
        <span className="block rounded-md border border-tone-info-border bg-tone-info-bg px-3 py-2 text-sm text-tone-info-fg">
          {value || item.name}
        </span>
      );
    case '메뉴 나무':
      return (
        <span className="grid gap-2">
          <Skeleton wide />
          <Skeleton />
          <Skeleton wide />
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-2 text-sm text-text-muted">
          {item.name} <Skeleton />
        </span>
      );
  }
}
