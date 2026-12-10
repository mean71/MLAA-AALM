import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

import { cn } from '../../../shared/lib/cn';
import { useDecisionCounts } from '../api/decisions';
import { useRequestForm, useRequestsIn } from '../api/requests';

export type HubTab = 'overview' | 'documents' | 'requests' | 'records';

/**
 * 의사결정 메뉴의 틀 — 제목 · 다음 할 일 띠 · 탭(현황 · 문서 · 결정 요청 · 결정 기록). 탭 아래 같은 자리에 고른 탭의 화면이 놓이고 띠와 탭은 남는다.
 * 다음 할 일은 답할 물음이 먼저, 그다음 채택을 기다리는 결정이다.
 */
export function DecisionsHub({
  projectId,
  tab,
  children,
}: {
  projectId: string;
  tab: HubTab;
  children: ReactNode;
}) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const counts = useDecisionCounts(projectId);
  const waiting = counts.byStatus['제안'];
  const open = useRequestsIn(projectId, '열림').data?.total;
  const form = useRequestForm(projectId);
  const answerable = form.data?.groups.reduce((sum, group) => sum + group.items.length, 0) ?? 0;
  const tabs: ReadonlyArray<{
    id: HubTab;
    label: string;
    to: string;
    count?: number;
    countName?: string;
  }> = [
    { id: 'overview', label: '현황', to: base + '/decisions?tab=overview' },
    { id: 'documents', label: '문서', to: base + '/documents/decisions' },
    {
      id: 'requests',
      label: '결정 요청',
      to: base + '/decision-requests',
      count: open || undefined,
      countName: '열린 요청',
    },
    {
      id: 'records',
      label: '결정 기록(ADR)',
      to: base + '/decisions',
      count: waiting || undefined,
      countName: '채택 대기',
    },
  ];
  return (
    <div data-screen-id="PG-DEC-00">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 data-design-id="PG-DEC-00:title" className="text-2xl font-bold text-text-strong">
          의사결정
        </h1>
        {waiting !== undefined ? (
          <span className="text-md text-text-muted">
            {open !== undefined ? `열린 요청 ${open} · ` : ''}채택 대기 {waiting}
          </span>
        ) : null}
      </header>
      <section
        aria-label="다음 할 일"
        data-design-id="PG-DEC-00:d-next"
        className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-2"
      >
        <b className="text-md text-tone-warning-fg">다음 할 일</b>
        {answerable > 0 ? (
          <>
            <span className="font-semibold text-text-strong">답을 기다리는 물음에 답하기</span>
            <span className="text-md text-text-muted">답할 물음 {answerable}건</span>
            <Link
              data-design-id="PG-DEC-00:b-batch"
              to={base + '/decision-requests/batch-answer'}
              className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md font-semibold text-text-strong hover:bg-state-hover"
            >
              모두 답하기 ›
            </Link>
          </>
        ) : waiting === undefined ? (
          <span className="text-md text-text-muted">세는 중…</span>
        ) : waiting > 0 ? (
          <>
            <span className="font-semibold text-text-strong">채택을 기다리는 결정 보기</span>
            <span className="text-md text-text-muted">채택 대기 {waiting}건</span>
            <Link
              data-design-id="PG-DEC-00:b-next"
              to={base + '/decisions?status=' + encodeURIComponent('제안')}
              className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md font-semibold text-text-strong hover:bg-state-hover"
            >
              가기 ›
            </Link>
          </>
        ) : (
          <span className="text-text-strong">
            손댈 것이 없습니다 — 채택을 기다리는 결정이 없습니다
          </span>
        )}
      </section>
      <nav
        aria-label="의사결정의 탭"
        data-design-id="PG-DEC-00:tabs"
        className="mb-5 overflow-x-auto border-b border-surface-border"
      >
        <ul className="flex">
          {tabs.map((item) => (
            <li key={item.id}>
              <NavLink
                to={item.to}
                aria-current={item.id === tab ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 px-3 py-2 whitespace-nowrap',
                  item.id === tab
                    ? 'border-b-2 border-brand-primary font-semibold text-text-strong'
                    : 'text-text-muted hover:text-text-strong',
                )}
              >
                {item.label}
                {item.count ? (
                  <span
                    aria-label={`${item.countName} ${item.count}`}
                    className="rounded-full bg-state-selected px-2 text-sm font-semibold text-text-strong"
                  >
                    {item.count}
                  </span>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
