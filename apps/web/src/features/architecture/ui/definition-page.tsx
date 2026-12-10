import { useCanWriteArchitecture } from '../api/write';
import { SectionWritePanel } from './section-write';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useArchitectureDocument } from '../api/architecture';
import { SECTIONS, targetPath, VIEWS, type ViewId } from '../model/architecture';
import { ArchitectureFigure } from './architecture-figure';
import { Segmented } from './segmented';

type Section = DocumentView['sections'][number];

const CELL =
  'border-b border-surface-divider px-3 py-2 align-top break-keep [overflow-wrap:anywhere]';
const HEAD =
  'border-b border-surface-border bg-table-header-bg px-3 py-2 text-left font-semibold whitespace-nowrap';

/** 절의 그림 — 3 맥락 · 5 컨테이너 · 7 배포 */
const FIGURES: Readonly<Record<number, ViewId>> = { 3: 'context', 5: 'container', 7: 'deployment' };

/** 절의 채움 · 미정 — 글 절은 글이 있으면 채움 1, 표 절은 줄 수와 빈 칸 수 */
function fill(section: Section): { filled: number; missing: number; na: boolean } {
  const na = Boolean(section.not_applicable_reason);
  if (section.kind === '글') {
    const has = Boolean(section.text?.trim());
    return { filled: has ? 1 : 0, missing: has || na ? 0 : 1, na };
  }
  const rows = section.rows ?? [];
  const empty = rows.reduce((n, row) => n + Object.keys(row.empty_reasons ?? {}).length, 0);
  return { filled: rows.length, missing: rows.length || na ? empty : 1, na };
}

function FillBadge({ section }: { section: Section }) {
  const f = fill(section);
  if (f.filled) return <StatusBadge tone="success">채움 {f.filled}</StatusBadge>;
  if (f.na) return <StatusBadge tone="neutral">해당 없음</StatusBadge>;
  return <StatusBadge tone="warning">미정</StatusBadge>;
}

function hit(section: Section, keyword: string): number {
  const q = keyword.trim().toLowerCase();
  if (!q) return 0;
  if (section.kind === '글') return section.text?.toLowerCase().includes(q) ? 1 : 0;
  return (section.rows ?? []).filter((row) =>
    Object.values(row.cells).some((v) => v.toLowerCase().includes(q)),
  ).length;
}

/**
 * 아키텍처 정의서 — 절 열둘의 차례로 읽는다. 왼쪽 목차에서 절을 고르면 그 절이 무엇으로 채워지는지 · 원천 기록 · 글 · 그림 · 기록 표가 보인다.
 * 「개요」는 절마다 채움 · 미정을 한 표로. 절은 늘 열둘이고 채운 기록이 없는 절은 「미정」이다(문서 보기와 같은 응답을 읽는다).
 */
export function ArchitectureDefinitionPage({ projectId }: { projectId: string }) {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'figures' ? 'figures' : 'document';
  const chosen = Number(params.get('sec') ?? '0');
  const [keyword, setKeyword] = useState('');
  const query = useArchitectureDocument(projectId);
  const data = query.data;
  const base = '/projects/' + encodeURIComponent(projectId) + '/architecture';
  const set = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const summary = data?.summary ?? {};
  const head = (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 data-design-id="PG-DSN-01:title" className="text-xl font-bold text-text-strong">
        아키텍처 정의서
      </h2>
      <span className="text-md text-text-muted">
        {data
          ? `${data.project_name} · 채운 절 ${summary['채운 절'] ?? 0} · 미정 절 ${summary['미정 절'] ?? 0} · 해당 없음 ${summary['해당 없음 절'] ?? 0}`
          : '…'}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <Segmented
          label="보기"
          designId="PG-DSN-01:view"
          items={[
            { id: 'document', label: '문서' },
            { id: 'figures', label: '그림 모아 보기' },
          ]}
          value={view}
          onChange={(next) => set('view', next === 'document' ? null : next)}
        />
        <label className="flex items-center gap-2 text-md text-text-muted">
          문서 안에서 찾기
          <input
            data-design-id="PG-DSN-01:kw"
            type="search"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            className="input w-44 rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
          />
        </label>
        <Link
          data-design-id="PG-DSN-01:l-doc"
          to={base + '?tab=document'}
          className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md font-semibold text-text-strong hover:bg-state-hover"
        >
          문서로 보기 ›
        </Link>
      </div>
    </div>
  );
  if (query.isError && !data) {
    return (
      <div data-screen-id="PG-DSN-01">
        {head}
        <ErrorState
          error={query.error}
          title="아키텍처 정의서를 불러오지 못했습니다"
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </div>
    );
  }
  if (!data) {
    return (
      <div data-screen-id="PG-DSN-01">
        {head}
        <div
          role="status"
          aria-label="불러오는 중"
          className="grid gap-4 desktop:grid-cols-[15rem_1fr]"
        >
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    );
  }
  if (view === 'figures') {
    return (
      <div data-screen-id="PG-DSN-01">
        {head}
        <div className="flex flex-col gap-6">
          {VIEWS.map((v) => (
            <section key={v.id} aria-labelledby={'fig-' + v.id} className="flex flex-col gap-2">
              <h3
                id={'fig-' + v.id}
                className="flex items-baseline gap-3 text-lg font-bold text-text-strong"
              >
                {v.label} 뷰
                <Link
                  to={base + '/views/' + v.id}
                  className="text-md font-normal text-text-link underline"
                >
                  뷰에서 열기 ›
                </Link>
              </h3>
              <ArchitectureFigure projectId={projectId} view={v.id} />
            </section>
          ))}
        </div>
      </div>
    );
  }
  const sections = data.sections;
  const current = sections.find((s) => s.id === 's' + chosen) ?? null;
  const meta = (no: number) => SECTIONS.find((s) => s.no === no);

  return (
    <div data-screen-id="PG-DSN-01">
      {head}
      <div className="grid items-start gap-4 desktop:grid-cols-[17rem_minmax(0,1fr)]">
        <nav
          aria-label="정의서 목차 — 절 12개"
          data-design-id="PG-DSN-01:toc"
          className="rounded-card border border-surface-border bg-surface-raised p-2"
        >
          <ul className="flex flex-col">
            <li>
              <button
                type="button"
                aria-current={!current ? 'true' : undefined}
                onClick={() => set('sec', null)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left',
                  !current
                    ? 'bg-state-selected font-semibold text-text-strong'
                    : 'hover:bg-state-hover',
                )}
              >
                개요
              </button>
            </li>
            {sections.map((section, index) => {
              const on = current?.id === section.id;
              const count = hit(section, keyword);
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    aria-current={on ? 'true' : undefined}
                    onClick={() => set('sec', String(index + 1))}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left',
                      on
                        ? 'bg-state-selected font-semibold text-text-strong'
                        : 'hover:bg-state-hover',
                    )}
                  >
                    <span className="min-w-0 flex-1 break-keep">{section.title}</span>
                    {count ? (
                      <span className="text-sm text-tone-warning-fg">찾음 {count}</span>
                    ) : null}
                    <FillBadge section={section} />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="px-3 pt-2 text-sm text-text-muted">{sections.length}절</p>
        </nav>
        {!current ? (
          <section aria-labelledby="arch-overview" className="min-w-0">
            <h3 id="arch-overview" className="mb-2 text-lg font-bold text-text-strong">
              개요 표
            </h3>
            <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
              <table data-design-id="PG-DSN-01:t-ov" className="w-full border-collapse text-md">
                <thead>
                  <tr>
                    <th scope="col" className={HEAD}>
                      절
                    </th>
                    <th scope="col" className={HEAD}>
                      무엇으로 채워지나
                    </th>
                    <th scope="col" className={HEAD + ' w-20'}>
                      채움
                    </th>
                    <th scope="col" className={HEAD + ' w-20'}>
                      미정
                    </th>
                    <th scope="col" className={HEAD + ' w-28'}>
                      열기
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((section, index) => {
                    const f = fill(section);
                    const m = meta(index + 1);
                    const to = m ? targetPath(projectId, m.target) : null;
                    return (
                      <tr key={section.id}>
                        <td className={CELL + ' whitespace-nowrap font-semibold'}>
                          <button
                            type="button"
                            onClick={() => set('sec', String(index + 1))}
                            className="text-left text-text-link underline"
                          >
                            {section.title}
                          </button>
                        </td>
                        <td className={CELL}>{m?.source}</td>
                        <td className={CELL}>
                          {f.filled ? (
                            <StatusBadge tone="success">채움 {f.filled}</StatusBadge>
                          ) : f.na ? (
                            <StatusBadge tone="neutral">해당 없음</StatusBadge>
                          ) : (
                            <StatusBadge tone="warning">미정</StatusBadge>
                          )}
                        </td>
                        <td className={CELL + ' font-mono'}>{f.missing}</td>
                        <td className={CELL}>
                          {to ? (
                            <Link to={to} className="text-text-link underline">
                              원천 열기 ›
                            </Link>
                          ) : (
                            <span className="text-text-muted">글 — 이 절</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <SectionBody
            key={chosen}
            projectId={projectId}
            section={current}
            no={chosen}
            keyword={keyword}
          />
        )}
      </div>
    </div>
  );
}

function SectionBody({
  projectId,
  section,
  no,
  keyword,
}: {
  projectId: string;
  section: Section;
  no: number;
  keyword: string;
}) {
  const meta = SECTIONS.find((s) => s.no === no);
  const to = meta ? targetPath(projectId, meta.target) : null;
  const canWrite = useCanWriteArchitecture(projectId);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const q = keyword.trim().toLowerCase();
  const rows = (section.rows ?? []).filter(
    (row) => !q || Object.values(row.cells).some((v) => v.toLowerCase().includes(q)),
  );
  const figure = FIGURES[no];
  return (
    <article aria-labelledby="arch-section" className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <h3
          id="arch-section"
          data-design-id="PG-DSN-01:s-title"
          className="text-lg font-bold text-text-strong"
        >
          {section.title}
        </h3>
        <FillBadge section={section} />
        {canWrite && section.kind === '글' ? (
          <button
            type="button"
            data-design-id="PG-DSN-01:b-text"
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
            className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md hover:bg-state-hover"
          >
            {section.text?.trim() || section.not_applicable_reason
              ? '이 절 글 고치기'
              : '이 절 쓰기'}
          </button>
        ) : null}
        {to ? (
          <Link
            data-design-id="PG-DSN-01:b-go"
            to={to}
            className="ml-auto rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md font-semibold text-text-strong hover:bg-state-hover"
          >
            원천 기록으로 ›
          </Link>
        ) : null}
      </header>
      <dl
        data-design-id="PG-DSN-01:s-src"
        className="grid grid-cols-[max-content_1fr] gap-x-3 text-md"
      >
        <dt className="text-text-muted">이 절이 채워지는 곳</dt>
        <dd className="text-text-default">{meta?.source}</dd>
      </dl>
      {saved ? (
        <p role="status" className="text-tone-success-fg">
          저장했습니다
        </p>
      ) : null}
      {editing ? (
        <SectionWritePanel
          key={no}
          projectId={projectId}
          no={no}
          sectionTitle={section.title}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setSaved(true);
          }}
        />
      ) : null}
      {section.kind === '글' || section.not_applicable_reason ? (
        <div
          data-design-id="PG-DSN-01:s-text"
          className="rounded-card border border-surface-border bg-surface-raised p-4 whitespace-pre-wrap"
        >
          {section.not_applicable_reason ??
            (section.text?.trim() ? section.text : '미정 — 이 절의 글이 아직 없습니다')}
        </div>
      ) : null}
      {figure ? (
        <section aria-label="절의 그림" data-design-id="PG-DSN-01:s-pic">
          <ArchitectureFigure projectId={projectId} view={figure} />
        </section>
      ) : null}
      {section.kind === '표' ? (
        <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
          <table data-design-id="PG-DSN-01:s-rec" className="w-full border-collapse text-md">
            <caption className="sr-only">{section.title} — 기록 표</caption>
            <thead>
              <tr>
                {(section.columns ?? []).map((column) => (
                  <th key={column.key} scope="col" className={HEAD}>
                    {column.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((row, index) => (
                  <tr key={index}>
                    {(section.columns ?? []).map((column) => (
                      <td
                        key={column.key}
                        className={cn(CELL, column.key === 'no' && 'font-mono whitespace-nowrap')}
                      >
                        {row.cells[column.key] || (
                          <span className="text-text-muted">
                            {row.empty_reasons?.[column.key] ?? '—'}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={section.columns?.length || 1}
                    className={CELL + ' py-4 text-text-muted'}
                  >
                    {q ? '찾는 글이 든 줄이 없습니다' : '이 절을 채우는 기록이 없습니다'}
                    {to && !q ? (
                      <>
                        {' — '}
                        <Link to={to} className="text-text-link underline">
                          원천 화면으로
                        </Link>
                      </>
                    ) : null}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
}
