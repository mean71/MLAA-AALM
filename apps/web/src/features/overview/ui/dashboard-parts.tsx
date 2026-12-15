import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { cn } from '../../../shared/lib/cn';
import type { Counted } from '../api/project-dashboard';

/** 작업 상태마다 막대의 색 — 문제(차단 · 기다림)는 눈에 띄게, 끝난 것은 차분하게 */
export const WORK_TONE: Record<string, string> = {
  차단: 'bg-tone-danger-fg',
  '사람 답변 대기': 'bg-tone-warning-fg',
  '승인 필요': 'bg-tone-warning-fg',
  '재확인 필요': 'bg-tone-warning-fg',
  '진행 중': 'bg-tone-progress-fg',
  '다음 예정': 'bg-tone-info-fg',
  '준비 안 됨': 'bg-text-muted',
  완료: 'bg-tone-success-fg',
};
export const DECISION_TONE: Record<string, string> = {
  제안: 'bg-tone-warning-fg',
  승인: 'bg-tone-success-fg',
  반려: 'bg-tone-danger-fg',
  폐기: 'bg-text-muted',
};
export const AGE_TONE = [
  'bg-tone-success-fg',
  'bg-tone-info-fg',
  'bg-tone-warning-fg',
  'bg-tone-danger-fg',
];
export const REQ_TONE = [
  'bg-tone-progress-fg',
  'bg-tone-success-fg',
  'bg-tone-warning-fg',
  'bg-text-muted',
];

export function Section({
  id,
  title,
  designId,
  note,
  children,
  className,
}: {
  id: string;
  title: string;
  designId?: string;
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      data-design-id={designId}
      className={cn(
        'flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4',
        className,
      )}
    >
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id={id} className="text-lg font-semibold text-text-strong">
          {title}
        </h2>
        {note ? <span className="text-md text-text-muted">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

export interface Piece {
  key: string;
  label: string;
  n: number | undefined;
  tone: string;
  to?: string;
}

/** 막대 하나를 조각으로 나눠 그리고, 조각마다 이름 · 수를 글로 함께 보인다(색만으로 구분하지 않는다) */
export function Bar({
  label,
  pieces,
  emptyText,
}: {
  label: string;
  pieces: Piece[];
  emptyText: string;
}) {
  const ready = pieces.every((piece) => piece.n !== undefined);
  const sum = pieces.reduce((total, piece) => total + (piece.n ?? 0), 0);
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-md font-semibold text-text-strong">{label}</h3>
      {!ready ? (
        <p role="status" className="text-md text-text-muted">
          세는 중…
        </p>
      ) : (
        <div
          role="img"
          aria-label={
            sum === 0
              ? `${emptyText} — ${pieces.map((piece) => `${piece.label} 0`).join(' · ')}`
              : pieces.map((piece) => `${piece.label} ${piece.n}`).join(' · ')
          }
          className="flex h-3 w-full overflow-hidden rounded-full bg-surface-sunken"
        >
          {pieces.map((piece) =>
            piece.n ? (
              <span
                key={piece.key}
                className={piece.tone}
                style={{ width: `${(100 * piece.n) / sum}%` }}
              />
            ) : null,
          )}
        </div>
      )}
      <ul className="flex flex-wrap gap-2">
        {pieces.map((piece) => (
          <li key={piece.key}>
            {piece.to ? (
              <Link
                to={piece.to}
                className="flex items-center gap-2 rounded-full border border-surface-border px-3 py-1 text-md hover:bg-state-hover"
              >
                <span aria-hidden className={cn('size-2 rounded-full', piece.tone)} />
                {piece.label}
                <b className="text-text-strong">{piece.n ?? '…'}</b>
              </Link>
            ) : (
              <span className="flex items-center gap-2 rounded-full border border-surface-border px-3 py-1 text-md">
                <span aria-hidden className={cn('size-2 rounded-full', piece.tone)} />
                {piece.label}
                <b className="text-text-strong">{piece.n ?? '…'}</b>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function pieces<Key extends string>(
  keys: readonly Key[],
  counts: Counted<Key>,
  tone: (key: Key, index: number) => string,
  to: (key: Key) => string,
  label: (key: Key) => string = (key) => key,
): Piece[] {
  return keys.map((key, index) => ({
    key,
    label: label(key),
    n: counts[key],
    tone: tone(key, index),
    to: to(key),
  }));
}

export function Kind({
  label,
  n,
  to,
  tone,
  max,
}: {
  label: string;
  n: number | undefined;
  to: string;
  tone: string;
  max: number;
}) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 rounded-md py-1 hover:bg-state-hover">
        <span className="w-28 shrink-0 text-md text-text-default">{label}</span>
        <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken">
          <span
            className={cn('block h-full rounded-full', tone)}
            style={{ width: max > 0 && n ? `${(100 * n) / max}%` : '0%' }}
          />
        </span>
        <b className="w-8 text-right text-text-strong">{n ?? '…'}</b>
      </Link>
    </li>
  );
}
