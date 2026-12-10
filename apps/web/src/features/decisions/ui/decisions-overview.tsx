import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useDecisionCounts, useDecisionMembers, useDecisions } from '../api/decisions';
import { useRequestsIn } from '../api/requests';
import { SHOWN_STATUSES, type DecisionRow } from '../model/decisions';

/** 상태마다 막대 · 칩의 색 — 토큰의 톤 */
const TONE: Record<string, string> = {
  제안: 'bg-tone-progress-fg',
  승인: 'bg-tone-success-fg',
  반려: 'bg-tone-warning-fg',
  폐기: 'bg-text-muted',
};

/**
 * 의사결정의 현황 — 결정 기록이 상태마다 어디에 쌓였는지(막대와 수)와 채택을 기다리는 결정. 수는 결정 목록 조회의 전체 수로 센다
 * (볼 권한이 닿는 기록만). 결정 요청은 열림 → 답함 → 결정됨의 수와, 답했지만 결정 기록으로 이어지지 않은 물음을 함께 보인다.
 */
export function DecisionsOverview({ projectId }: { projectId: string }) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const counts = useDecisionCounts(projectId);
  const members = useDecisionMembers(projectId);
  const [page, setPage] = useState(1);
  const waiting = useDecisions(projectId, {
    keyword: '',
    status: '제안',
    owner: '',
    all: false,
    sort: 'no',
    page,
    size: 25,
  });
  const open = useRequestsIn(projectId, '열림');
  const answered = useRequestsIn(projectId, '답함');
  const decided = useRequestsIn(projectId, '결정됨');
  const flow = [
    ['열림', open.data?.total],
    ['답함', answered.data?.total],
    ['결정됨', decided.data?.total],
  ] as const;
  const requestsTo = (status: string) =>
    `${base}/decision-requests?status=${encodeURIComponent(status)}`;
  const known = SHOWN_STATUSES.map((status) => [status, counts.byStatus[status]] as const);
  const sum = known.reduce((total, [, n]) => total + (n ?? 0), 0);
  const ready = known.every(([, n]) => n !== undefined);
  const statusTo = (status: string) =>
    `${base}/decisions?status=${encodeURIComponent(status)}&all=1`;

  return (
    <div className="grid gap-4 desktop:grid-cols-12">
      <section
        aria-labelledby="dec-flow"
        data-design-id="PG-DEC-00:d-flow"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-12"
      >
        <h2 id="dec-flow" className="mb-3 text-lg font-semibold">
          결정의 흐름
        </h2>
        <ol className="flex flex-col gap-2 tablet:flex-row tablet:items-center">
          {flow.map(([status, total], index) => (
            <li key={status} className="flex items-center gap-2">
              {index ? <span aria-hidden="true">→</span> : null}
              <Link
                to={requestsTo(status)}
                className="rounded-md border border-surface-border-strong px-3 py-1 hover:bg-state-hover"
              >
                {status} <b>{total ?? '…'}</b>
              </Link>
            </li>
          ))}
        </ol>
        <div data-design-id="PG-DEC-00:t-gap" className="mt-3">
          <h3 className="mb-1 text-md font-semibold">답했지만 결정 기록으로 이어지지 않은 물음</h3>
          {answered.data && !answered.data.items.length ? (
            <p className="text-md text-text-muted">없습니다</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {answered.data?.items.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <Link to={requestsTo('답함')} className="text-text-link underline">
                    {item.no} {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <section
        aria-labelledby="dec-waiting"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-7"
      >
        <h2 id="dec-waiting" className="mb-3 flex items-baseline gap-2 text-lg font-semibold">
          채택을 기다리는 결정 기록
          <span className="text-md font-regular text-text-muted">
            {counts.byStatus['제안'] ?? ''}
          </span>
        </h2>
        <div data-design-id="PG-DEC-00:t-prop">
          {waiting.isError && !waiting.data ? (
            <ErrorState
              error={waiting.error}
              title="현황을 불러오지 못했습니다"
              onRetry={() => void waiting.refetch()}
              retrying={waiting.isFetching}
            />
          ) : (
            <DataTable<DecisionRow>
              label="채택을 기다리는 결정 기록"
              rows={waiting.data?.items}
              rowKey={(row) => row.id}
              emptyText="채택을 기다리는 결정이 없습니다"
              paging={{
                page,
                size: 25,
                total: waiting.data?.total ?? 0,
                onPage: setPage,
              }}
              columns={[
                {
                  key: 'no',
                  header: '결정 번호',
                  className: 'whitespace-nowrap',
                  cell: (row) => (
                    <Link
                      to={base + '/decisions/' + encodeURIComponent(row.id)}
                      className="font-mono text-text-link underline"
                    >
                      {row.no}
                    </Link>
                  ),
                },
                { key: 'title', header: '제목', className: 'min-w-40', cell: (row) => row.title },
                {
                  key: 'owner',
                  header: '담당',
                  className: 'whitespace-nowrap',
                  cell: (row) => {
                    const id = row.field_values['dec.owner'];
                    return typeof id === 'string' && id
                      ? (members.names.get(id) ?? '프로젝트 구성원이 아닌 사람')
                      : '미정';
                  },
                },
                { key: 'version', header: '버전', cell: (row) => `버전 ${row.version}` },
              ]}
            />
          )}
        </div>
      </section>
      <section
        aria-labelledby="dec-states"
        data-design-id="PG-DEC-00:d-rec"
        className="self-start rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-5"
      >
        <h2 id="dec-states" className="mb-3 text-lg font-semibold">
          결정 기록의 상태
        </h2>
        {!ready ? (
          <p role="status" className="text-md text-text-muted">
            세는 중…
          </p>
        ) : sum === 0 ? (
          <p className="text-md text-text-muted">
            아직 없음 — 결정 기록 탭의 [결정 기록 쓰기]로 적습니다
          </p>
        ) : (
          <>
            <div
              role="img"
              aria-label={known.map(([status, n]) => `${status} ${n}`).join(' · ')}
              className="mb-3 flex h-3 w-full overflow-hidden rounded-full bg-surface-sunken"
            >
              {known.map(([status, n]) =>
                n ? (
                  <span
                    key={status}
                    className={TONE[status]}
                    style={{ width: `${(100 * n) / sum}%` }}
                  />
                ) : null,
              )}
            </div>
            <ul className="mb-2 flex flex-wrap gap-2">
              {known.map(([status, n]) => (
                <li key={status}>
                  <Link
                    to={statusTo(status)}
                    className="flex items-center gap-2 rounded-full border border-surface-border px-3 py-1 text-md hover:bg-state-hover"
                  >
                    <span aria-hidden className={'size-2 rounded-full ' + TONE[status]} />
                    {status}
                    <b className="text-text-strong">{n}</b>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-md text-text-muted">
              승인 가운데 —{' '}
              {(['일부 대체', '전부 대체'] as const).map((value, index) => (
                <span key={value}>
                  {index ? ' · ' : ''}
                  <Link to={statusTo(value)} className="text-text-link underline">
                    {value} {counts.bySupersede[value] ?? ''}
                  </Link>
                </span>
              ))}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
