import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  getProjectsProjectIdRecordsOptions,
  getProjectsProjectIdRecordsQueryKey,
} from '../../../shared/api/generated/@tanstack/react-query.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  criteriaCount,
  fieldValuesOf,
  readFieldValues,
  type RequirementRow,
} from '../model/requirements';
import { areaQueryKey, listAreas } from '../model/areas';
import { AreaEditor } from './area-editor';
import { RequirementEditor } from './requirement-editor';

const PAGE_SIZE = 25;
const PANEL = 'new-requirement';
const AREA_PANEL = 'new-area';

function columns(projectId: string): ReadonlyArray<Column<RequirementRow>> {
  return [
    {
      key: 'no',
      header: t('req.col.no'),
      cell: (row) => <span className="font-mono text-md whitespace-nowrap">{row.no}</span>,
    },
    {
      key: 'title',
      header: t('req.col.name'),
      cell: (row) => (
        <Link
          to={`/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(row.id)}`}
          className="rounded-sm font-semibold text-text-link underline"
        >
          {row.title}
        </Link>
      ),
    },
    {
      key: 'class',
      header: t('req.col.kind'),
      cell: (row) => readFieldValues(fieldValuesOf(row))['req.class'] ?? '',
    },
    { key: 'state', header: t('req.col.state'), cell: (row) => row.state },
    {
      key: 'version',
      header: t('req.col.version'),
      cell: (row) => <span className="font-mono">{row.version}</span>,
    },
    {
      key: 'criteria',
      header: t('req.col.criteria'),
      cell: (row) => <span className="font-mono">{criteriaCount(row)}</span>,
    },
  ];
}

/**
 * 요구사항 — 요구 한 줄에 하나. [요구 만들기]를 누르면 목록 옆에 편집 패널이 붙는다(목록을 덮지 않는다).
 * 쓰기 권한이 없으면 단추가 꺼져 있고 까닭이 보인다.
 */
export function RequirementsPage({
  projectId,
  canWrite,
}: {
  projectId: string;
  /** 요구 쓰기 권한 — 아직 모르면 null(단추를 켜 두고 서버가 판정) */
  canWrite: boolean | null;
}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const requirements = useQuery(
    getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: { kind: '요구', page, size: PAGE_SIZE },
    }),
  );
  const areas = useQuery({
    queryKey: areaQueryKey(projectId),
    queryFn: () => listAreas(projectId),
  });
  const [selectedArea, setSelectedArea] = useState('');
  const [areaSaved, setAreaSaved] = useState(false);
  const editing = search.get('panel') === PANEL;
  const addingArea = search.get('panel') === AREA_PANEL;

  const setPanel = (open: boolean) => {
    const next = new URLSearchParams(search);
    if (open) {
      next.set('panel', PANEL);
    } else {
      next.delete('panel');
    }
    setSearch(next, { replace: !open });
  };

  if (requirements.isError && !requirements.data) {
    if (requirements.error instanceof HttpError) {
      const shape = problemShape(requirements.error);
      if (shape === 'not-found' || shape === 'action-blocked') {
        return <NotFoundState onHome={() => navigate('/')} />;
      }
    }
    return (
      <ErrorState
        error={requirements.error}
        onRetry={() => void requirements.refetch()}
        retrying={requirements.isFetching}
      />
    );
  }

  const blocked = canWrite === false;
  return (
    <>
      <PageHead
        title={t('page.requirements.title')}
        actions={
          <>
            <Button
              onClick={() =>
                void navigate(
                  '/projects/' + encodeURIComponent(projectId) + '/documents/requirements',
                )
              }
            >
              {t('req.document')}
            </Button>
            {blocked ? (
              <span id="req-new-why" className="text-md text-text-muted">
                {t('req.new.blocked')}
              </span>
            ) : null}
            <Button
              variant="primary"
              aria-disabled={blocked || undefined}
              aria-describedby={blocked ? 'req-new-why' : undefined}
              className={blocked ? 'cursor-not-allowed opacity-60' : undefined}
              onClick={() => {
                if (!blocked) {
                  setPanel(true);
                }
              }}
            >
              {t('req.new')}
            </Button>
          </>
        }
      />
      {areaSaved ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          {t('area.saved')}
        </p>
      ) : null}
      <div className="flex flex-col items-start gap-4 desktop:flex-row">
        <section
          aria-label={t('area.toc')}
          className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-3 desktop:w-48"
        >
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-text-strong">{t('req.field.area')}</h2>
            <Button
              disabled={blocked}
              aria-describedby={blocked ? 'req-new-why' : undefined}
              onClick={() => {
                setAreaSaved(false);
                const next = new URLSearchParams(search);
                next.set('panel', AREA_PANEL);
                setSearch(next);
              }}
            >
              {t('area.add')}
            </Button>
          </div>
          {areas.isError ? (
            <ErrorState
              error={areas.error}
              onRetry={() => void areas.refetch()}
              retrying={areas.isFetching}
            />
          ) : null}
          {areas.data ? (
            areas.data.length ? (
              <ul className="flex flex-col gap-1">
                {areas.data.map((area) => (
                  <li key={area.id} className="break-words text-md text-text-default">
                    {area.title ?? area.no}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-md text-text-muted">{t('area.empty')}</p>
            )
          ) : !areas.isError ? (
            <p role="status">{t('common.loading')}</p>
          ) : null}
        </section>
        <div className="w-full min-w-0 flex-1">
          <DataTable
            label={t('req.table')}
            columns={columns(projectId)}
            rows={requirements.data?.items}
            rowKey={(row) => row.id}
            emptyText={t('req.empty')}
            paging={
              requirements.data
                ? { page, size: PAGE_SIZE, total: requirements.data.total, onPage: setPage }
                : undefined
            }
          />
        </div>
        {addingArea && !blocked ? (
          <AreaEditor
            projectId={projectId}
            onClose={() => setPanel(false)}
            onSaved={(id) => {
              setSelectedArea(id);
              setAreaSaved(true);
              setPanel(false);
              void queryClient.invalidateQueries({ queryKey: areaQueryKey(projectId) });
            }}
          />
        ) : null}
        {editing && !blocked ? (
          <RequirementEditor
            projectId={projectId}
            editing={null}
            initialAreaId={selectedArea}
            onClose={() => setPanel(false)}
            onSaved={(recordId) => {
              void queryClient.invalidateQueries({
                queryKey: getProjectsProjectIdRecordsQueryKey({
                  path: { project_id: projectId },
                }),
              });
              navigate(
                `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(recordId)}`,
              );
            }}
          />
        ) : null}
      </div>
    </>
  );
}
