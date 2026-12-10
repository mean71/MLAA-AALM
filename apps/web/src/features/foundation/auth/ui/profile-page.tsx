import { Link } from 'react-router';
import { useQ } from '../../../../shared/api/queries.generated';
import { t } from '../../../../shared/i18n/t';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { MeFrame } from './me-frame';
import { useSession } from '../model/session';

/** 한 번에 싣는 프로젝트 수 — 프로젝트 바꾸기와 같은 크기 */
const SIZE = 50;

interface ProjectRow {
  id?: string;
  name?: string;
  archived?: boolean;
}

/**
 * 내 계정 › 프로필 — 지금 쓰는 계정의 이름 · 이메일 · 조직과 내가 볼 수 있는 프로젝트를 읽는다.
 * 표시 이름 고치기 · 이메일 바꾸기 · 탈퇴는 서버 연산이 계약에 아직 없어 두지 않는다(눌러도 되지 않는 단추를 만들지 않는다).
 */
export function ProfilePage() {
  const { me } = useSession();
  const projects = useQ('Q-0019-08', { query: { page: 1, size: SIZE } });
  const items = projects.data?.items as ProjectRow[] | undefined;
  const columns: Column<ProjectRow>[] = [
    {
      key: 'name',
      header: t('me.prof.col.name'),
      cell: (row) => (
        <Link
          to={`/projects/${encodeURIComponent(row.id ?? '')}`}
          className="font-semibold text-text-link underline"
        >
          {row.name}
        </Link>
      ),
    },
    {
      key: 'state',
      header: t('me.prof.col.state'),
      cell: (row) => (row.archived ? t('settings.state.archived') : t('me.prof.state.active')),
    },
  ];
  return (
    <MeFrame tab="profile">
      <div className="flex flex-col gap-8">
        <section aria-labelledby="me-info" className="flex flex-col gap-3">
          <h2 id="me-info" className="text-xl font-bold text-text-strong">
            {t('me.prof.info')}
          </h2>
          {me ? (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-lg">
              <dt className="text-text-muted">{t('me.prof.name')}</dt>
              <dd className="font-semibold text-text-strong">{me.member_name}</dd>
              <dt className="text-text-muted">{t('me.prof.mail')}</dt>
              <dd data-design-id="PG-ME-01-T1:d-mail" className="break-all text-text-default">
                {me.email ?? t('me.prof.none')}
              </dd>
              <dt className="text-text-muted">{t('me.prof.org')}</dt>
              <dd className="text-text-default">{me.org_name}</dd>
            </dl>
          ) : (
            <Skeleton className="h-16 w-full" />
          )}
        </section>
        <section aria-labelledby="me-prj" className="flex flex-col gap-3">
          <h2 id="me-prj" className="text-xl font-bold text-text-strong">
            {t('me.prof.projects')}
          </h2>
          {projects.isError ? (
            <ErrorState
              error={projects.error}
              title={t('me.prof.error')}
              onRetry={() => void projects.refetch()}
              retrying={projects.isFetching}
            />
          ) : (
            <div data-design-id="PG-ME-01-T1:t-prj">
              <DataTable
                label={t('me.prof.projects')}
                columns={columns}
                rows={items}
                rowKey={(row) => row.id ?? ''}
                emptyText={t('me.prof.projects.empty')}
              />
            </div>
          )}
        </section>
      </div>
    </MeFrame>
  );
}
