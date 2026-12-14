import { useState } from 'react';
import { Link } from 'react-router';

import type { InterfaceLinkItem } from '../../../../shared/api/generated/types.gen';
import { cn } from '../../../../shared/lib/cn';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { useInterfaceLinks } from '../api/interfaces';
import { stateTone } from '../model/interfaces';
import { Pager } from './parts';

export const TH =
  'border-b border-table-border bg-table-header-bg px-3 py-1.5 text-left text-sm font-bold whitespace-nowrap text-text-muted';
export const TD = 'border-b border-surface-divider px-3 py-1.5 align-top text-md text-text-default';

/** 상대 기록으로 가는 길 — 요구 · 결정은 그 상세로, 조회 정의 · API는 인터페이스 설계의 그 줄로 */
export function recordPath(projectId: string, kind: string, id: string, no: string): string | null {
  const base = '/projects/' + encodeURIComponent(projectId);
  if (kind === '요구') return base + '/requirements/' + encodeURIComponent(id);
  if (kind === '결정') return base + '/decisions/' + encodeURIComponent(id);
  if (kind === '조회 정의')
    return base + '/design/interfaces?view=ops&q=' + encodeURIComponent(no) + '&open=' + id;
  if (kind === 'API')
    return base + '/design/interfaces?q=' + encodeURIComponent(no) + '&open=' + id;
  return null;
}

/** 표 하나의 글 — 쓰는 화면마다 주어(이 API · 이 연계)가 다르다 */
export interface LinkTableText {
  /** 표 위 제목 */
  heading: string;
  /** 이어진 기록이 없을 때 */
  empty: string;
  /** 줄의 방향 — 이 기록이 가리킴 · 이 기록을 가리킴 */
  out: string;
  in: string;
}

/**
 * 이어진 기록의 위쪽 · 아래쪽 표 하나 — 읽기만(잇고 끊는 곳은 원천 기록의 추적 링크 탭).
 * 표를 그릴 때 그 기록 것만 한 쪽(50줄)씩 읽는다.
 */
export function LinkTable({
  projectId,
  recordId,
  side,
  text,
  designId,
}: {
  projectId: string;
  recordId: string;
  side: 'up' | 'down';
  text: LinkTableText;
  designId: string;
}) {
  const [page, setPage] = useState(1);
  const links = useInterfaceLinks(recordId, side, page);
  const label = side === 'up' ? '위쪽 표' : '아래쪽 표';
  if (links.isError && !links.data)
    return (
      <ErrorState
        error={links.error}
        onRetry={() => void links.refetch()}
        retrying={links.isFetching}
      />
    );
  if (!links.data) return <Skeleton className="h-16 w-full" />;
  const rows: readonly InterfaceLinkItem[] = links.data.items;
  return (
    <section aria-label={label} data-design-id={designId}>
      <h4 className="mb-2 text-md font-bold text-text-strong">
        {text.heading} <span className="font-mono text-text-muted">{links.data.total}</span>
      </h4>
      {rows.length === 0 ? (
        <p
          className={cn(
            'text-md',
            side === 'up' ? 'font-semibold text-tone-warning-fg' : 'text-text-muted',
          )}
        >
          {text.empty}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
          <table aria-label={label} className="w-full border-collapse">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  종류
                </th>
                <th scope="col" className={TH}>
                  번호 · 제목
                </th>
                <th scope="col" className={TH}>
                  링크
                </th>
                <th scope="col" className={TH}>
                  상태
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const to = recordPath(projectId, row.kind, row.id, row.no);
                const name = row.no + ' ' + (row.title ?? '');
                return (
                  <tr key={row.link_id}>
                    <td className={cn(TD, 'whitespace-nowrap')}>{row.kind}</td>
                    <td className={TD}>
                      {to ? (
                        <Link to={to} className="text-text-link underline">
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </td>
                    <td className={cn(TD, 'whitespace-nowrap text-text-muted')}>
                      {row.link_kind} · {row.direction === 'out' ? text.out : text.in}
                    </td>
                    <td className={TD}>
                      <StatusBadge tone={stateTone(row.state)}>{row.state}</StatusBadge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {links.data.total > 50 ? (
        <Pager total={links.data.total} page={page} size={50} onPage={setPage} />
      ) : null}
    </section>
  );
}

/** 이어진 기록 수 — 위쪽 n · 아래쪽 m(표와 같은 첫 쪽을 읽어 수만 쓴다). 위쪽이 0이면 경고 색 */
export function LinkCount({ recordId, designId }: { recordId: string; designId: string }) {
  const up = useInterfaceLinks(recordId, 'up', 1);
  const down = useInterfaceLinks(recordId, 'down', 1);
  if (!up.data || !down.data) return null;
  return (
    <p
      data-design-id={designId}
      className={cn(
        'text-md',
        up.data.total === 0 ? 'font-semibold text-tone-warning-fg' : 'text-text-muted',
      )}
    >
      위쪽 {up.data.total} · 아래쪽 {down.data.total}
    </p>
  );
}
