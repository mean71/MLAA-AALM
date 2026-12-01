import { useDocumentSection, FORM, type Section } from '../api/document';
import { useQ } from '../../../shared/api/queries.generated';

import { Link } from 'react-router';

import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';

type Source = NonNullable<NonNullable<Section['rows']>[number]['sources']>[string][number];

/** 종이 위 표의 칸 — 문서는 화면 표가 아니라 종이 양식이라 얇은 선과 머리 바탕만 쓴다 */
// 종이는 화면 테마와 무관하게 늘 밝다 — 종이 전용 토큰만 쓴다
const PAPER_CELL = 'border border-paper-border px-3 py-2 text-left align-top';
const PAPER_HEAD = 'border border-paper-border bg-paper-header-bg px-3 py-2 text-left font-bold';

function Sources({ sources }: { sources: readonly Source[] | undefined }) {
  return sources?.length ? (
    <ul aria-label={t('doc.sources')} className="mt-1 text-sm text-paper-muted">
      {sources.map((source, index) => (
        <li key={index}>
          {t('doc.source', { no: source.no, version: source.version })}
          {' · '}
          {t(
            source.approved === undefined
              ? 'doc.source.unknown'
              : source.approved
                ? 'doc.source.approved'
                : 'doc.source.draft',
          )}
        </li>
      ))}
    </ul>
  ) : null;
}

/** 긴 표는 해당 절의 커서로만 더 읽는다. 문서의 원천 버전을 지금 기록으로 바꾸지 않는다. */
function DocumentSection({ initial, projectId }: { initial: Section; projectId: string }) {
  const { section, busy, error, more } = useDocumentSection(initial, projectId);
  return (
    <section id={'document-' + section.id} className="mb-8 scroll-mt-4" aria-busy={busy}>
      <h2 className="mb-3 border-b border-paper-border pb-2 text-xl font-bold">{section.title}</h2>
      {section.not_applicable_reason ? <p>{section.not_applicable_reason}</p> : null}
      {section.kind === '글' ? (
        <>
          <p className="whitespace-pre-wrap">{section.text || t('doc.unwritten')}</p>
          <Sources sources={section.text_sources} />
        </>
      ) : section.kind === '표' ? (
        <div className="overflow-x-auto">
          <table aria-label={section.title} className="w-full border-collapse text-md">
            <thead>
              <tr>
                {(section.columns ?? []).map((column) => (
                  <th key={column.key} scope="col" className={PAPER_HEAD}>
                    {column.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(section.rows ?? []).length ? (
                section.rows?.map((row, index) => (
                  <tr key={index}>
                    {(section.columns ?? []).map((column) => (
                      <td key={column.key} className={PAPER_CELL + ' whitespace-pre-wrap'}>
                        {row.cells[column.key] ||
                          row.empty_reasons?.[column.key] ||
                          t('doc.emptyCell')}
                        <Sources sources={row.sources?.[column.key]} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={section.columns?.length || 1} className={PAPER_CELL + ' py-6'}>
                    {t('doc.unwritten')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{t('doc.figure.unavailable')}</p>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-tone-danger-fg">
          {t('doc.more.failed')}
        </p>
      ) : null}
      {section.next_cursor ? (
        <Button
          className="mt-3"
          busy={busy}
          busyLabel={t('common.loading')}
          onClick={() => void more()}
        >
          {t('doc.more')}
        </Button>
      ) : null}
    </section>
  );
}

/** 값이 없는 칸의 수 — 미정 · 미연결 · 해당 없음(검토함)으로 비어 있는 칸 */
function missingCells(data: DocumentView): number {
  return data.sections.reduce(
    (sum, section) =>
      sum +
      (section.rows ?? []).reduce(
        (inner, row) => inner + Object.keys(row.empty_reasons ?? {}).length,
        0,
      ),
    0,
  );
}

/** 종이의 첫 쪽 — 제 · 개정 이력과 두 줄짜리 머리 칸 */
function PaperHead({ data }: { data: DocumentView }) {
  const date = new Date(data.generated_at).toLocaleDateString('ko-KR');
  return (
    <header className="mb-8">
      <h2 className="mb-2 text-lg font-bold">{t('doc.rev.title')}</h2>
      <table
        aria-label={t('doc.rev.title')}
        data-design-id="PG-REQ-12:d-rev"
        className="mb-6 w-full border-collapse text-md"
      >
        <thead>
          <tr>
            {(
              [
                'doc.rev.date',
                'doc.rev.version',
                'doc.rev.author',
                'doc.rev.approver',
                'doc.rev.body',
              ] as const
            ).map((key) => (
              <th key={key} scope="col" className={PAPER_HEAD}>
                {t(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={5} className={PAPER_CELL}>
              {t('doc.rev.none')}
            </td>
          </tr>
        </tbody>
      </table>
      <table
        aria-label={t('doc.headbox')}
        data-design-id="PG-REQ-12:d-headbox"
        className="w-full border-collapse text-md"
      >
        <tbody>
          <tr>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.output')}
            </th>
            <td className={PAPER_CELL}>{data.form_name}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.system')}
            </th>
            <td className={PAPER_CELL}>{data.project_name}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.subsystem')}
            </th>
            <td className={PAPER_CELL}>{t('doc.scope.all')}</td>
          </tr>
          <tr>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.stage')}
            </th>
            <td className={PAPER_CELL}>{t('doc.emptyCell')}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.date')}
            </th>
            <td className={PAPER_CELL}>{date}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.version')}
            </th>
            <td className={PAPER_CELL}>{t('doc.review')}</td>
          </tr>
        </tbody>
      </table>
      {data.review_copy ? <p className="mt-2 text-md">{t('doc.unapproved')}</p> : null}
    </header>
  );
}

/** 승인란 — 작성 · 검토 · 승인. 확정본을 낼 때 찍히므로 검토본에서는 비어 있다 */
function SignBox() {
  return (
    <table
      aria-label={t('doc.sign')}
      data-design-id="PG-REQ-12:d-sign"
      className="mt-8 w-full border-collapse text-md"
    >
      <thead>
        <tr>
          {(['doc.sign.role', 'doc.sign.name', 'doc.sign.date', 'doc.sign.mark'] as const).map(
            (key) => (
              <th key={key} scope="col" className={PAPER_HEAD}>
                {t(key)}
              </th>
            ),
          )}
        </tr>
      </thead>
      <tbody>
        {(['doc.sign.write', 'doc.sign.review', 'doc.sign.approve'] as const).map((key) => (
          <tr key={key}>
            <th scope="row" className={PAPER_HEAD}>
              {t(key)}
            </th>
            <td className={PAPER_CELL} />
            <td className={PAPER_CELL} />
            <td className={PAPER_CELL} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 문서 보기 — 요구 기록을 서버가 계산한 요구사항 정의서로 읽는다. 저장 동작은 없다.
 * 왼쪽 칸: 머리(문서 상태) · 문서 도구 · 절 차례. 오른쪽: 종이(제 · 개정 이력 · 머리 칸 · 절 · 승인란). 종이 아래: 발행 준비.
 * 서버에 없는 구성 고르기 · 범위 · 확정본 · 인쇄 · 내보내기 · 발행은 두지 않는다.
 */
export function RequirementsDocumentPage({ projectId }: { projectId: string }) {
  const document = useQ('Q-0046-01', { path: { project_id: projectId, form: FORM } });
  if (document.isError && !document.data) {
    if (
      document.error instanceof HttpError &&
      ['not-found', 'action-blocked'].includes(problemShape(document.error))
    ) {
      return <NotFoundState onHome={() => window.location.assign('/')} />;
    }
    return (
      <ErrorState
        error={document.error}
        title={t('doc.failed')}
        onRetry={() => void document.refetch()}
        retrying={document.isFetching}
      />
    );
  }
  if (!document.data)
    return (
      <div role="status" aria-label={t('common.loading')}>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  const data = document.data;
  const missing = missingCells(data);
  const checks = data.publish_checks ?? [];
  return (
    <div data-screen-id="PG-REQ-12">
      <Link
        to={'/projects/' + encodeURIComponent(projectId) + '/requirements'}
        className="text-md text-text-link underline"
      >
        {t('page.requirements.title')}
      </Link>
      <div className="body-split mt-2">
        <div className="split-pair split-toc">
          <aside aria-label={t('doc.tools')} className="flex w-full shrink-0 flex-col gap-4">
            <header className="flex flex-col gap-2">
              <h1 data-design-id="PG-REQ-12:title" className="text-2xl font-bold text-text-strong">
                {data.form_name}
              </h1>
              <p data-design-id="PG-REQ-12:mark">
                <StatusBadge tone="warning">{t('doc.review')}</StatusBadge>
              </p>
            </header>
            <dl
              data-design-id="PG-REQ-12:d-ident"
              className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-md"
            >
              <dt className="text-text-muted">{t('doc.tool.form')}</dt>
              <dd className="text-text-strong">{data.form_name}</dd>
              <dt className="text-text-muted">{t('doc.tool.scope')}</dt>
              <dd className="text-text-strong">{t('doc.scope.all')}</dd>
              <dt className="text-text-muted">{t('doc.tool.version')}</dt>
              <dd className="text-text-strong">{t('doc.version.now')}</dd>
              <dt className="text-text-muted">{t('doc.generated')}</dt>
              <dd className="text-text-strong">
                {new Date(data.generated_at).toLocaleString('ko-KR')}
              </dd>
              {Object.entries(data.summary ?? {}).map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-text-muted">{name}</dt>
                  <dd className="font-mono text-text-strong">{value}</dd>
                </div>
              ))}
              {Object.entries(data.filters ?? {}).map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-text-muted">{name}</dt>
                  <dd className="text-text-strong">{value}</dd>
                </div>
              ))}
            </dl>
            <nav aria-label={t('doc.toc')} data-design-id="PG-REQ-12:d-toc">
              <h2 className="mb-2 text-lg font-bold text-text-strong">{t('doc.toc')}</h2>
              <ul className="space-y-2">
                {data.sections.map((section) => (
                  <li key={section.id}>
                    <a href={'#document-' + section.id} className="text-text-link underline">
                      {section.title}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="#document-ready" className="text-text-link underline">
                    {t('doc.ready')}
                  </a>
                </li>
              </ul>
            </nav>
          </aside>
          <div className="flex min-w-0 flex-col gap-4">
            <article
              aria-label={data.form_name}
              className="w-full max-w-5xl min-w-0 border border-paper-border bg-paper-bg p-5 text-paper-text shadow-sm tablet:p-8"
            >
              <PaperHead data={data} />
              {data.sections.length ? (
                <div data-design-id="PG-REQ-12:d-doc">
                  {data.sections.map((section) => (
                    <DocumentSection
                      key={section.id + ':' + data.generated_at}
                      initial={section}
                      projectId={projectId}
                    />
                  ))}
                </div>
              ) : (
                <p>{t('doc.unwritten')}</p>
              )}
              <SignBox />
            </article>
            <section
              id="document-ready"
              aria-label={t('doc.ready')}
              className="max-w-5xl scroll-mt-4 rounded-card border border-surface-border bg-surface-raised p-4"
            >
              <h2 className="mb-2 text-lg font-bold text-text-strong">{t('doc.ready')}</h2>
              <p className="mb-2 text-md" data-design-id="PG-REQ-12:n-miss">
                {t('doc.missing', { n: missing })}
              </p>
              {checks.length ? (
                <ul
                  aria-label={t('doc.need')}
                  data-design-id="PG-REQ-12:t-need"
                  className="flex flex-col gap-1 text-md"
                >
                  {checks.map((check, index) => (
                    <li key={index}>
                      {check.source
                        ? t('doc.source', { no: check.source.no, version: check.source.version }) +
                          ' · '
                        : ''}
                      {check.message ?? t('doc.emptyCell')}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-md text-text-muted" data-design-id="PG-REQ-12:t-need">
                  {t('doc.need.none')}
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
