import { Link } from 'react-router';

import type { HomeSummary } from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { OPEN_KINDS, kindPath, type OpenKind } from '../api/home-summary';
import { WORK_STATUSES } from '../api/project-dashboard';
import { Bar, Section, WORK_TONE, AGE_TONE } from './dashboard-parts';

const AGES = ['오늘', '1~3일', '4~7일', '7일 넘음'] as const;
const KIND_TONE: Record<OpenKind, string> = {
  '변경 요청': 'bg-tone-warning-fg',
  '결정 제안': 'bg-tone-info-fg',
  '재확인 대상': 'bg-tone-danger-fg',
};

/** 생긴 날 — 월 · 일 */
function day(at: string): string {
  const date = new Date(at);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

/** 프로젝트 한 줄의 작업 상태 띠 — 상태마다 이름 · 수를 글로 함께 읽힌다 */
export function WorkBand({ counts }: { counts: Record<string, number> }) {
  const sum = WORK_STATUSES.reduce((total, status) => total + (counts[status] ?? 0), 0);
  if (sum === 0) return <span className="text-text-muted">작업 없음</span>;
  return (
    <span
      role="img"
      data-design-id="PG-HOME-01:d-chart"
      aria-label={WORK_STATUSES.filter((status) => counts[status])
        .map((status) => `${status} ${counts[status]}`)
        .join(' · ')}
      className="flex h-3 w-40 overflow-hidden rounded-full bg-surface-sunken"
    >
      {WORK_STATUSES.map((status) =>
        counts[status] ? (
          <span
            key={status}
            className={WORK_TONE[status]}
            style={{ width: `${(100 * counts[status]) / sum}%` }}
          />
        ) : null,
      )}
    </span>
  );
}

/**
 * 홈의 요약 — 내가 처리할 일(건수 · 종류 · 묵은 기간), 프로젝트 × 종류 표, 먼저 볼 것.
 * 수는 모두 서버가 볼 수 있는 프로젝트로 묶어 센 값이고, 수를 누르면 그 일을 다루는 주인 화면이 열린다. 읽기만 한다.
 */
export function HomeSummaryPanels({ summary }: { summary: HomeSummary }) {
  const pending = summary.pending;
  const kinds = OPEN_KINDS.map((kind) => ({
    key: kind,
    label: kind,
    n: summary.totals.open[kind]?.mine ?? 0,
    tone: KIND_TONE[kind],
  }));
  const ages = AGES.map((age, index) => ({
    key: age,
    label: age,
    n: pending.ages[age] ?? 0,
    tone: AGE_TONE[index] ?? 'bg-text-muted',
  }));
  return (
    <div className="grid gap-3 desktop:grid-cols-2">
      <Section
        id="home-pending"
        title="내가 처리할 일"
        designId="PG-HOME-01:c-pend"
        note="내가 승인하거나 닫을 수 있는 열린 일"
      >
        <p className="text-md text-text-default">
          <b data-design-id="PG-HOME-01:n-todo" className="text-3xl text-text-strong">
            {pending.total}
          </b>
          건
        </p>
        {pending.total === 0 ? (
          <p className="text-md text-text-muted">지금 처리할 일이 없습니다.</p>
        ) : (
          <>
            <Bar label="종류" pieces={kinds} emptyText="처리할 일 없음" />
            <Bar label="생긴 지 얼마나 됐나" pieces={ages} emptyText="처리할 일 없음" />
          </>
        )}
      </Section>
      <Section
        id="home-first"
        title="먼저 볼 것"
        designId="PG-HOME-01:t-todo"
        note="오래 기다린 순서"
      >
        {pending.items.length === 0 ? (
          <p className="text-md text-text-muted">먼저 볼 일이 없습니다.</p>
        ) : (
          <ul className="flex flex-col">
            {pending.items.map((item) => (
              <li key={`${item.kind}-${item.ref_id}`}>
                <Link
                  to={kindPath(item.project_id, item.kind)}
                  className="flex flex-wrap items-baseline gap-x-3 rounded-md py-1 hover:bg-state-hover"
                >
                  <span className="w-24 shrink-0 text-md text-text-muted">{item.kind}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-text-link underline">
                    {item.title}
                  </span>
                  <span className="text-md text-text-muted">
                    {item.project_name} · {day(item.at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section
        id="home-grid"
        title="열린 일 모아 보기"
        designId="PG-HOME-01:g-kind"
        note="전체 · 괄호는 내가 처리할 수 있는 수"
        className="desktop:col-span-2"
      >
        {summary.items.length === 0 ? (
          <p className="text-md text-text-muted">열린 일을 셀 프로젝트가 없습니다.</p>
        ) : (
          <table className="w-full text-md">
            <caption className="sr-only">프로젝트마다 열린 일</caption>
            <thead>
              <tr className="text-left text-text-muted">
                <th scope="col" className="py-1 pr-3 font-medium">
                  프로젝트
                </th>
                {OPEN_KINDS.map((kind) => (
                  <th key={kind} scope="col" className="py-1 pr-3 text-right font-medium">
                    {kind}
                  </th>
                ))}
                <th scope="col" className="py-1 pr-3 text-right font-medium">
                  합
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.items.map((project) => (
                <tr key={project.project_id} className="border-t border-surface-border">
                  <th scope="row" className="py-1 pr-3 text-left font-semibold">
                    {project.name}
                  </th>
                  {OPEN_KINDS.map((kind) => {
                    const count = project.open[kind] ?? { total: 0, mine: 0 };
                    return (
                      <td key={kind} className="py-1 pr-3 text-right">
                        {count.total === 0 ? (
                          <span className="text-text-muted">0</span>
                        ) : (
                          <Link
                            to={kindPath(project.project_id, kind)}
                            className={cn(
                              'rounded-sm underline',
                              count.mine > 0 && 'font-semibold',
                            )}
                          >
                            {count.total}
                            {count.mine > 0 ? ` (${count.mine})` : ''}
                          </Link>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-1 pr-3 text-right font-semibold">
                    {OPEN_KINDS.reduce((sum, kind) => sum + (project.open[kind]?.total ?? 0), 0)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-surface-border text-text-strong">
                <th scope="row" className="py-1 pr-3 text-left font-semibold">
                  {summary.total > summary.items.length ? '전체' : '합'}
                </th>
                {OPEN_KINDS.map((kind) => (
                  <td key={kind} className="py-1 pr-3 text-right font-semibold">
                    {summary.totals.open[kind]?.total ?? 0}
                  </td>
                ))}
                <td className="py-1 pr-3 text-right font-semibold">
                  {OPEN_KINDS.reduce(
                    (sum, kind) => sum + (summary.totals.open[kind]?.total ?? 0),
                    0,
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </Section>
    </div>
  );
}
