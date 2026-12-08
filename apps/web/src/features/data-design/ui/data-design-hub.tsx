import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

import { cn } from '../../../shared/lib/cn';
import { useColumnTotal, useModel, useRuleTotal, useTableTotal } from '../api/data-design';
import { nextStep, steps, tabPath, TABS, type Counts, type HubTab } from '../model/data-design';

/** 현황 · 다음 할 일이 함께 쓰는 수 — 조회 넷(테이블 · 관계 한 번, 테이블 목록 · 무결성 규칙 · 컬럼 기록의 전체 수 한 번씩) */
export function useDesignCounts(projectId: string): Counts | undefined {
  const model = useModel(projectId);
  const tables = useTableTotal(projectId);
  const rules = useRuleTotal(projectId);
  const columns = useColumnTotal(projectId);
  if (!model.data || tables.total === undefined || rules.total === undefined) return undefined;
  if (columns === undefined) return undefined;
  return {
    tables: model.data.tables.length,
    columns,
    relations: model.data.relations.length,
    rules: rules.total,
    tableGaps: tables.gaps ?? {},
    ruleGaps: rules.gaps ?? {},
    approved: model.data.tables.filter((table) => table.state === '승인').length,
  };
}

/**
 * 데이터 설계 메뉴의 틀 — 제목 · 다음 할 일 띠 · 탭(현황 · 문서 · 관계 모델 · 테이블 정의서 · 무결성). 탭 아래 같은 자리에 고른 탭의 화면이 놓이고
 * 띠와 탭은 남는다. 자료가 실리지 않은 탭(CRUD 매트릭스 · 전환 계획 · 용량 산정서 · 표준 · 코드 · 모델링 방침 · DDL)은 두지 않는다.
 */
export function DataDesignHub({
  projectId,
  tab,
  children,
}: {
  projectId: string;
  tab: HubTab;
  children: ReactNode;
}) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const counts = useDesignCounts(projectId);
  const list = counts ? steps(counts) : undefined;
  const next = list ? nextStep(list) : undefined;
  const done = list ? list.filter((step) => step.open === 0).length : undefined;
  return (
    <div data-screen-id="PG-DSN-27">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 data-design-id="PG-DSN-27:title" className="text-2xl font-bold text-text-strong">
          데이터 설계
        </h1>
        {counts ? (
          <span className="text-md text-text-muted">
            테이블 {counts.tables} · 컬럼 {counts.columns} · 관계 {counts.relations} · 무결성 규칙{' '}
            {counts.rules}
          </span>
        ) : null}
      </header>
      <section
        aria-label="다음 할 일"
        data-design-id="PG-DSN-27:d-next"
        className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-2"
      >
        <b className="text-md text-tone-warning-fg">다음 할 일</b>
        {!list ? (
          <span role="status" className="text-md text-text-muted">
            세는 중…
          </span>
        ) : next ? (
          <>
            <span className="font-semibold text-text-strong">{next.label}</span>
            <span className="min-w-0 text-md text-text-muted">{next.value}</span>
            <Link
              data-design-id="PG-DSN-27:b-next"
              to={tabPath(base, next.to.tab, next.to.params)}
              className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md font-semibold text-text-strong hover:bg-state-hover"
            >
              가기 ›
            </Link>
          </>
        ) : (
          <span className="text-text-strong">손댈 것이 없습니다</span>
        )}
        {list ? (
          <span className="ml-auto text-md text-text-muted">
            {done} / {list.length} 단계 완료
          </span>
        ) : null}
      </section>
      <nav
        aria-label="데이터 설계의 탭"
        data-design-id="PG-DSN-27:tabs"
        className="mb-5 overflow-x-auto border-b border-surface-border"
      >
        <ul className="flex">
          {TABS.map((item) => (
            <li key={item.id}>
              <NavLink
                // 스키마 비교 탭 — 테이블 정의서 · 관계 모델의 「스키마 비교」 링크 자리(따로 링크를 두지 않음)
                data-design-id={item.id === 'compare' ? 'PG-DSN-21:l-cmp' : undefined}
                to={tabPath(base, item.id)}
                aria-current={item.id === tab ? 'page' : undefined}
                className={cn(
                  'flex flex-col px-4 py-2 whitespace-nowrap',
                  item.id === tab
                    ? 'border-b-2 border-brand-primary text-text-strong'
                    : 'text-text-muted hover:text-text-strong',
                )}
              >
                <span
                  data-design-id={item.id === 'compare' ? 'PG-DSN-20:l-cmp' : undefined}
                  className={cn(item.id === tab && 'font-semibold')}
                >
                  {item.label}
                </span>
                <span className="text-sm text-text-subtle">{item.note}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
