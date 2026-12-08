import { useEffect, useRef } from 'react';

import { cn } from '../../../../shared/lib/cn';
import { Button } from '../../../../shared/ui/base/button';
import type { ConflictRow } from '../model/record-draft';

const TH =
  'border-b border-table-border bg-table-header-bg px-2 py-1.5 text-left text-sm font-bold text-text-muted';
const TD = 'border-b border-surface-divider px-2 py-1.5 align-top text-md whitespace-pre-wrap';

/**
 * 저장 충돌 — 내가 연 판 뒤에 다른 저장이 있었다. 칸마다 「내가 연 판 · 지금 판 · 내가 적은 것」을 나란히 보이고
 * 둘이 같은 칸을 다르게 바꾼 곳은 표지한다. [다시 읽기]는 내 것을 버리고 지금 판으로, [내 것 다시 적용]은
 * 지금 판 위에 내가 바꾼 칸만 얹는다(저장은 그 뒤 사람이 누른다). 나타나면 초점이 이 묶음의 제목으로 간다.
 */
export function RecordConflict({
  rows,
  baseVersion,
  theirsVersion,
  onReload,
  onReapply,
}: {
  rows: readonly ConflictRow[];
  baseVersion: number;
  theirsVersion: number;
  onReload: () => void;
  onReapply: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const clashes = rows.filter((row) => row.clash).length;
  const mine = rows.filter((row) => row.mineChanged).length;
  return (
    <section
      aria-labelledby="record-conflict-head"
      className="mb-3 flex flex-col gap-2 rounded-lg border border-tone-warning-border bg-tone-warning-bg p-3"
    >
      <h3
        id="record-conflict-head"
        ref={heading}
        tabIndex={-1}
        className="text-lg font-bold text-text-strong outline-none"
      >
        그 사이 다른 저장이 있었습니다
      </h3>
      <p className="text-md text-text-default">
        버전 {baseVersion}을 열어 고치는 동안 버전 {theirsVersion}이 저장됐습니다. 내 것은 아직
        저장되지 않았습니다
        {clashes ? ` — 같은 칸을 둘 다 고친 곳 ${clashes}` : ''}.
      </p>
      <div className="overflow-x-auto rounded-md border border-surface-border bg-surface-raised">
        <table aria-label="달라진 칸" className="w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className={TH}>
                칸
              </th>
              <th scope="col" className={TH}>
                내가 연 판(버전 {baseVersion})
              </th>
              <th scope="col" className={TH}>
                지금 판(버전 {theirsVersion})
              </th>
              <th scope="col" className={TH}>
                내가 적은 것
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className={cn(row.clash && 'bg-tone-danger-bg')}>
                <th scope="row" className={cn(TD, 'text-left font-semibold text-text-strong')}>
                  {row.label}
                  {row.clash ? (
                    <span className="block text-sm font-regular text-tone-danger-fg">
                      둘 다 고침
                    </span>
                  ) : null}
                </th>
                <td className={cn(TD, 'text-text-muted')}>{row.base || '—'}</td>
                <td className={cn(TD, row.theirsChanged && 'font-semibold text-text-strong')}>
                  {row.theirs || '—'}
                  {row.theirsChanged ? <span className="sr-only"> (그 사이 바뀜)</span> : null}
                </td>
                <td className={cn(TD, row.mineChanged && 'font-semibold text-text-strong')}>
                  {row.mine || '—'}
                  {row.mineChanged ? <span className="sr-only"> (내가 바꿈)</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onReload}>다시 읽기 — 내 것 버림</Button>
        <Button variant="primary" disabled={!mine} onClick={onReapply}>
          내 것 다시 적용{clashes ? ' — 겹친 칸은 내 값으로' : ''}
        </Button>
      </div>
    </section>
  );
}
