import { useState } from 'react';
import { Link } from 'react-router';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { useQ } from '../../../../shared/api/queries.generated';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField } from '../../../../shared/ui/base/field';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { MeFrame } from './me-frame';
import { useSession } from '../model/session';
import { renameSelf, useRenameSelfRefresh } from '../api/rename-self';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

/** 한 번에 싣는 프로젝트 수 — 프로젝트 바꾸기와 같은 크기 */
const SIZE = 50;

interface ProjectRow {
  id?: string;
  name?: string;
  archived?: boolean;
}

/**
 * 내 계정 › 프로필 — 지금 쓰는 계정의 이름 · 이메일 · 조직과 내가 볼 수 있는 프로젝트를 읽는다.
 * 표시 이름은 [이름 고치기]로 그 자리에서 고친다(저장 · 취소, 본 구성원 버전을 함께 보냄). 이메일 바꾸기 · 탈퇴는 서버 연산이 계약에 아직 없어 두지 않는다.
 */
export function ProfilePage() {
  const { me } = useSession();
  const refreshMe = useRenameSelfRefresh();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(null);
  const [saved, setSaved] = useState(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const editing = draft !== null;
  useEditGuard(draft !== null && draft !== (me?.member_name ?? ''));

  const close = () => {
    setDraft(null);
    setFieldError(null);
    setFailure(null);
  };
  const save = async () => {
    const name = (draft ?? '').trim();
    if (name === '') return setFieldError(t('me.prof.name.empty'));
    if (name.length > 200) return setFieldError(t('me.prof.name.long'));
    if (!me) return;
    setBusy(true);
    setFieldError(null);
    setFailure(null);
    try {
      await renameSelf(name, me.mem_ver ?? 1, requestKey);
      setRequestKey(crypto.randomUUID());
      setDraft(null);
      setSaved(true);
      await refreshMe();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) setRequestKey(crypto.randomUUID());
      const stale = error instanceof HttpError && error.status === 409;
      if (error instanceof HttpError && error.status === 422 && error.detail) {
        setFieldError(error.detail);
      } else {
        setFailure({
          message: stale
            ? t('me.prof.stale')
            : error instanceof HttpError && problemShape(error) === 'form-error' && error.detail
              ? error.detail
              : t('me.prof.failed'),
          stale,
        });
      }
    } finally {
      setBusy(false);
    }
  };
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
          {saved && !editing ? (
            <p role="status" className="text-md text-tone-success-fg">
              {t('me.prof.saved')}
            </p>
          ) : null}
          {failure ? (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 text-md text-tone-danger-fg"
            >
              <span>{failure.message}</span>
              {failure.stale ? (
                <Button
                  onClick={() => {
                    close();
                    void refreshMe();
                  }}
                >
                  {t('me.prof.reload')}
                </Button>
              ) : null}
            </div>
          ) : null}
          {me ? (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-lg">
              {/* 고치는 동안에는 입력 칸이 이름표를 가지므로 왼쪽 이름표는 자리만 둔다 */}
              <dt className={editing ? 'invisible' : 'text-text-muted'}>{t('me.prof.name')}</dt>
              <dd className="font-semibold text-text-strong">
                {editing ? (
                  <form
                    className="flex max-w-120 flex-col gap-2 font-regular"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save();
                    }}
                  >
                    <span data-design-id="PG-ME-01-T1:f-name">
                      <TextField
                        label={t('me.prof.name')}
                        value={draft}
                        maxLength={200}
                        autoFocus
                        autoComplete="name"
                        error={fieldError ?? undefined}
                        onChange={(event) => {
                          setDraft(event.target.value);
                          setFieldError(null);
                        }}
                      />
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        variant="primary"
                        busy={busy}
                        busyLabel={t('me.prof.saving')}
                        data-design-id="PG-ME-01-T1:b-save"
                      >
                        {t('me.prof.save')}
                      </Button>
                      <Button
                        type="button"
                        onClick={close}
                        disabled={busy}
                        data-design-id="PG-ME-01-T1:b-cancel"
                      >
                        {t('common.cancel')}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <span className="flex flex-wrap items-center gap-3">
                    {me.member_name}
                    <Button
                      variant="text"
                      data-design-id="PG-ME-01-T1:b-edit"
                      onClick={() => {
                        setSaved(false);
                        setDraft(me.member_name ?? '');
                      }}
                    >
                      {t('me.prof.edit')}
                    </Button>
                  </span>
                )}
              </dd>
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
