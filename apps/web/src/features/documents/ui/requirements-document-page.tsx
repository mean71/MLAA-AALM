import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { getProjectsProjectIdDocumentsFormOptions } from '../../../shared/api/generated/@tanstack/react-query.gen';
import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';

type Section = DocumentView['sections'][number];
type Source = NonNullable<NonNullable<Section['rows']>[number]['sources']>[string][number];
const FORM = '요구사항 정의서';

function Sources({ sources }: { sources: readonly Source[] | undefined }) {
  return sources?.length ? (
    <ul aria-label={t('doc.sources')} className="mt-1 text-sm text-gray-600">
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
  const queryClient = useQueryClient();
  const [section, setSection] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const more = async () => {
    if (!section.next_cursor || busy) return;
    setBusy(true);
    setError(null);
    try {
      const page = await queryClient.fetchQuery(
        getProjectsProjectIdDocumentsFormOptions({
          path: { project_id: projectId, form: FORM },
          query: { section: section.id, cursor: section.next_cursor },
        }),
      );
      const next = page.sections.find((item) => item.id === section.id);
      if (!next || next.next_cursor === section.next_cursor) throw new Error(t('doc.more.failed'));
      setSection({
        ...section,
        rows: [...(section.rows ?? []), ...(next.rows ?? [])],
        next_cursor: next.next_cursor,
      });
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section id={'document-' + section.id} className="mb-8 scroll-mt-4" aria-busy={busy}>
      <h2 className="mb-3 border-b border-gray-300 pb-2 text-xl font-bold">{section.title}</h2>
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
                  <th
                    key={column.key}
                    scope="col"
                    className="border border-gray-300 bg-gray-100 px-3 py-2 text-left"
                  >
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
                      <td
                        key={column.key}
                        className="border border-gray-300 px-3 py-2 align-top whitespace-pre-wrap"
                      >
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
                  <td
                    colSpan={section.columns?.length || 1}
                    className="border border-gray-300 px-3 py-6"
                  >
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
        <p role="alert" className="mt-3 text-red-700">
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

/** 요구 기록을 서버가 계산한 문서로 읽는다. 문서 보기에는 저장 동작을 두지 않는다. */
export function RequirementsDocumentPage({ projectId }: { projectId: string }) {
  const document = useQuery(
    getProjectsProjectIdDocumentsFormOptions({ path: { project_id: projectId, form: FORM } }),
  );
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
  return (
    <>
      <Link
        to={'/projects/' + encodeURIComponent(projectId) + '/requirements'}
        className="text-md text-text-link underline"
      >
        {t('page.requirements.title')}
      </Link>
      <PageHead title={data.form_name} />
      <div className="flex flex-col items-start gap-4 desktop:flex-row">
        <nav aria-label={t('doc.toc')} className="w-full shrink-0 desktop:w-56">
          <h2 className="mb-2 text-lg font-bold text-text-strong">{t('doc.toc')}</h2>
          <ul className="space-y-2">
            {data.sections.map((section) => (
              <li key={section.id}>
                <a href={'#document-' + section.id} className="text-text-link underline">
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <article
          aria-label={data.form_name}
          className="w-full min-w-0 max-w-5xl border border-gray-300 bg-white p-5 text-black shadow-sm tablet:p-8"
          style={{ colorScheme: 'light' }}
        >
          <header className="mb-8 border-b-2 border-black pb-4">
            <h2 className="mb-3 text-2xl font-bold">{data.form_name}</h2>
            <p className="font-semibold">{t('doc.review')}</p>
            {data.review_copy ? <p>{t('doc.unapproved')}</p> : null}
            <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-1 text-md">
              <dt>{t('doc.project')}</dt>
              <dd>{data.project_name}</dd>
              <dt>{t('doc.generated')}</dt>
              <dd>{new Date(data.generated_at).toLocaleString('ko-KR')}</dd>
              {Object.entries(data.filters ?? {}).map(([name, value]) => (
                <div key={name} className="col-span-2 flex gap-2">
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </header>
          {data.sections.length ? (
            data.sections.map((section) => (
              <DocumentSection
                key={section.id + ':' + data.generated_at}
                initial={section}
                projectId={projectId}
              />
            ))
          ) : (
            <p>{t('doc.unwritten')}</p>
          )}
        </article>
      </div>
    </>
  );
}
