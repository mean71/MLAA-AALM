import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import {
  REQUIREMENT_MOSCOW,
  REQUIREMENT_RELEASES,
  REQUIREMENT_STATES,
  WORK_STATUSES,
  useDashboardReload,
  useNextWorkSummary,
  useOpenWorkCounts,
  useRequirementCounts,
  useWbsProgress,
  useWorkStatusCounts,
  type Counted,
} from '../api/project-dashboard';

const PICTURES = [
  { id: 'work', label: '작업 상태' },
  { id: 'req', label: '요구' },
] as const;
type Picture = (typeof PICTURES)[number]['id'];

const SIZES = [25, 50, 100] as const;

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
  to: string;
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
      ) : sum === 0 ? (
        <p className="text-md text-text-muted">{emptyText}</p>
      ) : (
        <div
          role="img"
          aria-label={pieces.map((piece) => `${piece.label} ${piece.n}`).join(' · ')}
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
            <Link
              to={piece.to}
              className="flex items-center gap-2 rounded-full border border-surface-border px-3 py-1 text-md hover:bg-state-hover"
            >
              <span aria-hidden className={cn('size-2 rounded-full', piece.tone)} />
              {piece.label}
              <b className="text-text-strong">{piece.n ?? '…'}</b>
            </Link>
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

function OpenCard({
  label,
  n,
  to,
  hint,
}: {
  label: string;
  n: number | undefined;
  to: string;
  hint: string;
}) {
  return (
    <Link
      to={to}
      className="flex flex-col gap-1 rounded-card border border-surface-border bg-surface-raised p-4 hover:bg-state-hover"
    >
      <span className="text-md text-text-muted">{label}</span>
      <b className="text-3xl text-text-strong">{n ?? '…'}</b>
      <span className="text-sm text-text-muted">{hint}</span>
    </Link>
  );
}

/**
 * 프로젝트를 열면 처음 보이는 화면 — 요구 · 작업 · 열린 일이 어디까지 왔는지 한눈에.
 * 수는 모두 주인 화면의 목록 조회가 센 전체 수이고(볼 권한이 닿는 기록만), 수를 누르면 그 값으로 거른 주인 화면이 열린다.
 * 읽기만 한다. 고치는 곳은 요구사항 · 변경 관리 · WBS · 일정.
 */
export function ProjectDashboardPage({ projectId }: { projectId: string }) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const [picture, setPicture] = useState<Picture>('work');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(25);

  const open = useOpenWorkCounts(projectId);
  const work = useWorkStatusCounts(projectId, picture === 'work');
  const reqs = useRequirementCounts(projectId, picture === 'req');
  const wbs = useWbsProgress(projectId, page, size);
  const next = useNextWorkSummary(projectId);
  const reload = useDashboardReload(projectId);

  const updatedAt = Math.max(
    open.updatedAt,
    work.updatedAt,
    reqs.updatedAt,
    wbs.dataUpdatedAt,
    next.dataUpdatedAt,
  );
  const failed = open.failed || (picture === 'work' ? work.failed : reqs.failed) || wbs.isError;

  const workTotal = WORK_STATUSES.reduce((total, status) => total + (work.counts[status] ?? 0), 0);
  const nextItems = next.data?.items ?? [];

  const wbsColumns: ReadonlyArray<Column<NonNullable<typeof wbs.data>['items'][number]>> = [
    {
      key: 'name',
      header: 'WBS 요소',
      className: 'min-w-40',
      cell: (row) => (
        <Link
          to={`${base}/work/${encodeURIComponent(row.id)}`}
          className="rounded-sm text-text-link underline"
        >
          <span className="font-mono text-text-muted">{row.wbs_no}</span> {row.title}
        </Link>
      ),
    },
    {
      key: 'done',
      header: '완료된 하위 작업 수',
      className: 'whitespace-nowrap',
      cell: (row) => row.children_done ?? 0,
    },
    {
      key: 'left',
      header: '남은 하위 작업 수',
      className: 'whitespace-nowrap',
      cell: (row) => row.children_left ?? 0,
    },
  ];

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
          note="처리하면 줄어듭니다 — 주인 화면에서 처리합니다"
          className="desktop:col-span-12"
        >
          <div data-design-id="PG-PRJ-01:n-open" className="grid gap-3 tablet:grid-cols-2">
            <OpenCard
              label="열린 변경 요청"
              n={open.changes}
              to={`${base}/changes`}
              hint="변경 관리 › 변경 요청에서 승인 · 반려"
            />
            <OpenCard
              label="열린 재확인 대상"
              n={open.rechecks}
              to={`${base}/rechecks`}
              hint="변경 관리 › 재확인 대상에서 닫기"
            />
          </div>
        </Section>

        <Section
          id="prj-how"
          title="어디까지 왔나"
          note="막대는 볼 권한이 닿는 기록만 센 수입니다"
          className="desktop:col-span-12"
        >
          <div data-design-id="PG-PRJ-01:f-pic">
            <Tabs
              label="그림 보기"
              items={PICTURES.map(({ id, label }) => ({ id, label }))}
              value={picture}
              onChange={setPicture}
              variant="pills"
            >
              {picture === 'work' ? (
                <div data-design-id="PG-PRJ-01:d-work">
                  <Bar
                    label="작업 상태 분포 — 누르면 그 상태의 작업"
                    emptyText="작업 없음"
                    pieces={pieces(
                      WORK_STATUSES,
                      work.counts,
                      (status) => WORK_TONE[status] ?? 'bg-text-muted',
                      (status) => `${base}/work?status=${encodeURIComponent(status)}`,
                    )}
                  />
                  <p className="mt-2 text-sm text-text-muted">
                    {work.ready ? `작업 ${workTotal}건` : ''} · 상태는 고른 값과 계산한 값이 섞여
                    있습니다 — 고치는 곳은 WBS · 일정 › 작업 상세
                  </p>
                </div>
              ) : (
                <div data-design-id="PG-PRJ-01:d-req" className="flex flex-col gap-4">
                  <Bar
                    label="상태별 요구 수 — 누르면 그 상태의 요구"
                    emptyText="요구 없음"
                    pieces={pieces(
                      REQUIREMENT_STATES,
                      reqs.byState.counts,
                      (_, index) => REQ_TONE[index] ?? 'bg-text-muted',
                      (state) => `${base}/requirements?state=${encodeURIComponent(state)}`,
                    )}
                  />
                  <Bar
                    label="우선순위별 — 그 우선순위의 수용 기준이 든 요구"
                    emptyText="요구 없음"
                    pieces={pieces(
                      REQUIREMENT_MOSCOW,
                      reqs.byMoscow.counts,
                      (_, index) => REQ_TONE[index] ?? 'bg-text-muted',
                      (value) => `${base}/requirements?moscow=${encodeURIComponent(value)}`,
                    )}
                  />
                  <Bar
                    label="릴리스별 — 그 릴리스의 수용 기준이 든 요구"
                    emptyText="요구 없음"
                    pieces={pieces(
                      REQUIREMENT_RELEASES,
                      reqs.byRelease.counts,
                      (_, index) => REQ_TONE[index] ?? 'bg-text-muted',
                      (value) => `${base}/requirements?release=${encodeURIComponent(value)}`,
                    )}
                  />
                  <p className="text-sm text-text-muted">
                    우선순위 · 릴리스는 수용 기준 줄의 값이라 한 요구가 여러 값에 들 수 있습니다 —
                    고치는 곳은 요구사항 상세
                  </p>
                </div>
              )}
            </Tabs>
          </div>
        </Section>

        <Section
          id="prj-wbs"
          title="WBS 요소별 진척"
          designId="PG-PRJ-01:t-wbs"
          note="맨 위 작업마다 하위 작업이 끝난 수와 남은 수"
          className="desktop:col-span-7"
        >
          {wbs.isError && !wbs.data ? (
            <ErrorState
              error={wbs.error}
              onRetry={() => void wbs.refetch()}
              retrying={wbs.isFetching}
            />
          ) : (
            <DataTable
              label="WBS 요소별 진척"
              columns={wbsColumns}
              rows={wbs.data?.items}
              rowKey={(row) => row.id}
              emptyText="작업 없음"
              paging={
                wbs.data
                  ? {
                      page,
                      size,
                      total: wbs.data.total,
                      onPage: setPage,
                      sizes: SIZES,
                      onSize: (value) => {
                        setSize(value as (typeof SIZES)[number]);
                        setPage(1);
                      },
                    }
                  : undefined
              }
            />
          )}
          <p className="text-sm text-text-muted">
            <Link
              data-design-id="PG-PRJ-01:l-wbs"
              to={`${base}/work`}
              className="text-text-link underline"
            >
              WBS · 일정 전체 보기
            </Link>
          </p>
        </Section>

        <Section
          id="prj-next"
          title="다음 작업"
          designId="PG-PRJ-01:t-next"
          note="앞 작업이 모두 끝났고 사람의 답을 기다리지 않는 작업"
          className="desktop:col-span-5"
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
      </div>
    </>
  );
}
