import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import {
  AGE_BUCKETS,
  DECISION_STATUSES,
  REQUIREMENT_MOSCOW,
  REQUIREMENT_RELEASES,
  REQUIREMENT_STATES,
  WORK_STATUSES,
  useDashboardReload,
  useDecisionStatusCounts,
  useNextWorkSummary,
  useOpenWorkCounts,
  useRequirementCounts,
  useWbsProgress,
  useWorkStatusCounts,
  type Counted,
} from '../api/project-dashboard';

/** 작업 상태마다 막대의 색 — 문제(차단 · 기다림)는 눈에 띄게, 끝난 것은 차분하게 */
const WORK_TONE: Record<string, string> = {
  차단: 'bg-tone-danger-fg',
  '사람 답변 대기': 'bg-tone-warning-fg',
  '승인 필요': 'bg-tone-warning-fg',
  '재확인 필요': 'bg-tone-warning-fg',
  '진행 중': 'bg-tone-progress-fg',
  '다음 예정': 'bg-tone-info-fg',
  '준비 안 됨': 'bg-text-muted',
  완료: 'bg-tone-success-fg',
};
const DECISION_TONE: Record<string, string> = {
  제안: 'bg-tone-warning-fg',
  승인: 'bg-tone-success-fg',
  반려: 'bg-tone-danger-fg',
  폐기: 'bg-text-muted',
};
const AGE_TONE = [
  'bg-tone-success-fg',
  'bg-tone-info-fg',
  'bg-tone-warning-fg',
  'bg-tone-danger-fg',
];
const REQ_TONE = [
  'bg-tone-progress-fg',
  'bg-tone-success-fg',
  'bg-tone-warning-fg',
  'bg-text-muted',
];

/** 읽은 시각 — 같은 날이면 시각만 */
function clock(at: number): string {
  if (!at) return '';
  const date = new Date(at);
  const hm = date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return date.toDateString() === new Date().toDateString()
    ? hm
    : `${date.getMonth() + 1}월 ${date.getDate()}일 ${hm}`;
}

function Section({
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

interface Piece {
  key: string;
  label: string;
  n: number | undefined;
  tone: string;
  to?: string;
}

/** 막대 하나를 조각으로 나눠 그리고, 조각마다 이름 · 수를 글로 함께 보인다(색만으로 구분하지 않는다) */
function Bar({ label, pieces, emptyText }: { label: string; pieces: Piece[]; emptyText: string }) {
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

function pieces<Key extends string>(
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

function Kind({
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
        <span className="w-28 shrink-0 text-md text-text-body">{label}</span>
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

/**
 * 프로젝트를 열면 처음 보이는 화면 — 요구 · 작업 · 열린 일이 어디까지 왔는지 한눈에.
 * 수는 모두 주인 화면의 목록 조회가 센 전체 수이고(볼 권한이 닿는 기록만), 수를 누르면 그 값으로 거른 주인 화면이 열린다.
 * 읽기만 한다. 고치는 곳은 요구사항 · 의사결정 · 변경 관리 · WBS · 일정.
 */
export function ProjectDashboardPage({ projectId }: { projectId: string }) {
  const base = '/projects/' + encodeURIComponent(projectId);

  const open = useOpenWorkCounts(projectId);
  const work = useWorkStatusCounts(projectId, true);
  const reqs = useRequirementCounts(projectId, true);
  const decisions = useDecisionStatusCounts(projectId);
  const wbs = useWbsProgress(projectId, 1, 25);
  const next = useNextWorkSummary(projectId);
  const reload = useDashboardReload(projectId);

  const updatedAt = Math.max(
    open.updatedAt,
    work.updatedAt,
    reqs.updatedAt,
    decisions.updatedAt,
    wbs.dataUpdatedAt,
    next.dataUpdatedAt,
  );
  const failed =
    open.failed || work.failed || reqs.failed || decisions.failed || wbs.isError || next.isError;

  const sum = (counts: Record<string, number | undefined>) =>
    Object.values(counts).reduce<number>((total, n) => total + (n ?? 0), 0);
  const openTotal =
    open.changes === undefined || open.rechecks === undefined || open.proposed === undefined
      ? undefined
      : open.changes + open.rechecks + open.proposed;
  const kindMax = Math.max(open.changes ?? 0, open.rechecks ?? 0, open.proposed ?? 0);
  const nextItems = next.data?.items ?? [];
  const groups = wbs.data?.items ?? [];

  return (
    <>
      <PageHead
        titleDesignId="PG-PRJ-01:title"
        title="프로젝트 대시보드"
        note={
          updatedAt ? (
            <span data-design-id="PG-PRJ-01:asof" role="status">
              {clock(updatedAt)} 기준
            </span>
          ) : undefined
        }
        actions={
          <Button data-design-id="PG-PRJ-01:b-re" onClick={reload}>
            다시 불러오기
          </Button>
        }
      />
      {failed ? (
        <div className="mb-4">
          <ErrorState error={null} onRetry={reload} retrying={false} />
        </div>
      ) : null}
      <div className="grid gap-4 desktop:grid-cols-12">
        <Section
          id="prj-open"
          title="열린 일"
          designId="PG-PRJ-01:n-open"
          note="처리하면 줄어듭니다"
          className="desktop:col-span-4"
        >
          <p className="flex items-baseline gap-2">
            <b className="text-4xl text-text-strong">{openTotal ?? '…'}</b>
            <span className="text-md text-text-muted">건 · 주인 화면에서 처리합니다</span>
          </p>
          <div className="flex flex-col gap-1">
            <h3 className="text-md font-semibold text-text-strong">종류</h3>
            <ul className="flex flex-col">
              <Kind
                label="변경 요청"
                n={open.changes}
                to={`${base}/changes`}
                tone="bg-tone-progress-fg"
                max={kindMax}
              />
              <Kind
                label="결정 제안(승인 대기)"
                n={open.proposed}
                to={`${base}/decisions?status=${encodeURIComponent('제안')}`}
                tone="bg-tone-warning-fg"
                max={kindMax}
              />
              <Kind
                label="재확인 대상"
                n={open.rechecks}
                to={`${base}/rechecks`}
                tone="bg-tone-danger-fg"
                max={kindMax}
              />
            </ul>
          </div>
          <div data-design-id="PG-PRJ-01:d-age">
            <Bar
              label="묵은 기간 — 변경 요청 · 재확인 대상이 생긴 때부터"
              emptyText="열린 일 없음"
              pieces={AGE_BUCKETS.map((bucket, index) => ({
                key: bucket,
                label: bucket,
                n: open.ages?.[bucket],
                tone: AGE_TONE[index] ?? 'bg-text-muted',
              }))}
            />
            {open.partial ? (
              <p className="mt-1 text-sm text-text-muted">앞 100건으로 센 값입니다</p>
            ) : null}
          </div>
        </Section>

        <Section
          id="prj-req"
          title="요구"
          designId="PG-PRJ-01:d-req"
          note={reqs.byState.ready ? `${sum(reqs.byState.counts)}건` : undefined}
          className="desktop:col-span-4"
        >
          <Bar
            label="상태"
            emptyText="요구 없음"
            pieces={pieces(
              REQUIREMENT_STATES,
              reqs.byState.counts,
              (_, index) => REQ_TONE[index] ?? 'bg-text-muted',
              (state) => `${base}/requirements?state=${encodeURIComponent(state)}`,
            )}
          />
          <Bar
            label="우선순위 — 그 우선순위의 수용 기준이 든 요구"
            emptyText="요구 없음"
            pieces={pieces(
              REQUIREMENT_MOSCOW,
              reqs.byMoscow.counts,
              (_, index) => REQ_TONE[index] ?? 'bg-text-muted',
              (value) => `${base}/requirements?moscow=${encodeURIComponent(value)}`,
            )}
          />
          <Bar
            label="릴리스 — 그 릴리스의 수용 기준이 든 요구"
            emptyText="요구 없음"
            pieces={pieces(
              REQUIREMENT_RELEASES,
              reqs.byRelease.counts,
              (_, index) => REQ_TONE[index] ?? 'bg-text-muted',
              (value) => `${base}/requirements?release=${encodeURIComponent(value)}`,
            )}
          />
          <p className="text-sm text-text-muted">
            우선순위 · 릴리스는 수용 기준 줄의 값이라 한 요구가 여러 값에 들 수 있습니다 — 고치는
            곳은 요구사항 상세
          </p>
        </Section>

        <Section
          id="prj-work"
          title="작업"
          designId="PG-PRJ-01:d-work"
          note={work.ready ? `${sum(work.counts)}건` : undefined}
          className="desktop:col-span-4"
        >
          <Bar
            label="상태 — 누르면 그 상태의 작업"
            emptyText="작업 없음"
            pieces={pieces(
              WORK_STATUSES,
              work.counts,
              (status) => WORK_TONE[status] ?? 'bg-text-muted',
              (status) => `${base}/work?status=${encodeURIComponent(status)}`,
            )}
          />
          <div data-design-id="PG-PRJ-01:t-wbs" className="flex flex-col gap-2">
            <h3 className="text-md font-semibold text-text-strong">
              묶음별 끝남 / 전체 — 맨 위 작업마다 하위 작업
            </h3>
            {wbs.isError && !wbs.data ? (
              <ErrorState
                error={wbs.error}
                onRetry={() => void wbs.refetch()}
                retrying={wbs.isFetching}
              />
            ) : !wbs.data ? (
              <p role="status" className="text-md text-text-muted">
                읽는 중…
              </p>
            ) : groups.length === 0 ? (
              <p className="text-md text-text-muted">작업 없음</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {groups.slice(0, 8).map((row) => {
                  const done = row.children_done ?? 0;
                  const all = done + (row.children_left ?? 0);
                  return (
                    <li key={row.id} className="flex items-center gap-3">
                      <Link
                        to={`${base}/work/${encodeURIComponent(row.id)}`}
                        className="w-32 shrink-0 truncate rounded-sm text-md text-text-link underline"
                      >
                        <span className="font-mono text-text-muted">{row.wbs_no}</span> {row.title}
                      </Link>
                      <span
                        role="img"
                        aria-label={`${row.title} 끝남 ${done} / 전체 ${all}`}
                        className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken"
                      >
                        <span
                          className="block h-full rounded-full bg-tone-success-fg"
                          style={{ width: all > 0 ? `${(100 * done) / all}%` : '0%' }}
                        />
                      </span>
                      <b className="w-12 text-right text-text-strong">
                        {done}/{all}
                      </b>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="text-sm text-text-muted">
              {(wbs.data?.total ?? 0) > 8 ? `앞 8개 — 맨 위 작업 ${wbs.data?.total}개 · ` : ''}
              <Link
                data-design-id="PG-PRJ-01:l-wbs"
                to={`${base}/work`}
                className="text-text-link underline"
              >
                WBS · 일정 전체 보기
              </Link>
            </p>
          </div>
        </Section>

        <Section
          id="prj-next"
          title="다음 작업"
          designId="PG-PRJ-01:t-next"
          note="앞 작업이 모두 끝났고 사람의 답을 기다리지 않는 작업"
          className="desktop:col-span-7"
        >
          {next.isError && !next.data ? (
            <ErrorState
              error={next.error}
              onRetry={() => void next.refetch()}
              retrying={next.isFetching}
            />
          ) : !next.data ? (
            <p role="status" className="text-md text-text-muted">
              읽는 중…
            </p>
          ) : nextItems.length === 0 ? (
            <p className="text-md text-text-muted">지금 시작할 수 있는 작업이 없습니다</p>
          ) : (
            <ul className="flex flex-col divide-y divide-surface-divider">
              {nextItems.slice(0, 10).map((item) => (
                <li key={item.id} className="flex items-center gap-2 py-2">
                  <Link
                    to={`${base}/work/${encodeURIComponent(item.id)}`}
                    className="min-w-0 flex-1 text-text-link underline"
                  >
                    {item.name}
                  </Link>
                  {item.moscow ? (
                    <StatusBadge tone={item.moscow === '필수' ? 'progress' : 'neutral'}>
                      {item.moscow}
                    </StatusBadge>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {next.data && (next.data.total ?? 0) > 10 ? (
            <p className="text-sm text-text-muted">
              앞 10건 — 전체 {next.data.total}건은 WBS · 일정에서 봅니다
            </p>
          ) : null}
        </Section>

        <Section
          id="prj-dec"
          title="의사결정"
          designId="PG-PRJ-01:d-dec"
          note={decisions.ready ? `${sum(decisions.counts)}건` : undefined}
          className="desktop:col-span-5"
        >
          <Bar
            label="상태 — 누르면 그 상태의 결정"
            emptyText="결정 없음"
            pieces={pieces(
              DECISION_STATUSES,
              decisions.counts,
              (status) => DECISION_TONE[status] ?? 'bg-text-muted',
              (status) => `${base}/decisions?status=${encodeURIComponent(status)}`,
            )}
          />
          <p className="text-sm text-text-muted">
            제안은 승인을 기다리는 결정입니다 — 승인 · 반려는 의사결정에서 합니다
          </p>
        </Section>
      </div>
    </>
  );
}
