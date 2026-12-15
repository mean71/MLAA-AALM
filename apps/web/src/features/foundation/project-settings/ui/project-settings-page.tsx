import type { ReactNode } from 'react';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { useState } from 'react';

import {
  changeProject,
  useProject,
  useProjectSettingsRefresh,
  type ProjectChange,
} from '../api/settings';
import { validProjectName } from '../model/project';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField } from '../../../../shared/ui/base/field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

const TYPES = ['공공', '제품 회사'] as const;
type ProjectType = (typeof TYPES)[number];
type Pending = 'name' | 'type' | 'archive' | 'restore';

export type SettingsTab = 'general' | 'agents';

/**
 * 프로젝트 설정 › 일반 — 이름 바꾸기 · 유형 정하기 · 보관 · 복원.
 * 보관은 창 없이 그 자리에서 한 번 확인하고, 복원은 되돌릴 수 있는 일이라 묻지 않는다.
 * 프로젝트 설정 권한이 없으면 읽기만 한다. 다른 사람이 먼저 고쳤으면 적은 값은 남기고 새로 불러오게 한다.
 */
export function ProjectSettingsPage({
  projectId,
  canSet,
  tab = 'general',
  onTab,
  agents,
}: {
  projectId: string;
  canSet: boolean;
  tab?: SettingsTab;
  onTab?: (tab: SettingsTab) => void;
  /** 에이전트 연결 탭의 내용 — 없으면 탭이 없다 */
  agents?: (projectName: string) => ReactNode;
}) {
  const project = useProject(projectId);
  const refresh = useProjectSettingsRefresh(projectId);
  const [name, setName] = useState<string | null>(null);
  const [type, setType] = useState<ProjectType | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<Pending | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ on: Pending; message: string; stale: boolean } | null>(
    null,
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  useEditGuard(
    (name !== null && name !== project.data?.name) ||
      (type !== null && type !== project.data?.type),
  );

  if (project.isError) {
    return (
      <ErrorState
        error={project.error}
        onRetry={() => void project.refetch()}
        retrying={project.isFetching}
      />
    );
  }
  const data = project.data;
  if (!data) return <p role="status">{t('common.loading')}</p>;
  const archived = data.archived === true;
  const editable = canSet && !archived;
  const shownName = name ?? data.name;
  const shownType = type ?? (data.type as ProjectType | undefined) ?? null;

  const run = async (on: Pending, change: ProjectChange, message: string) => {
    setBusy(on);
    setFailure(null);
    setDone(null);
    try {
      await changeProject(projectId, data.version ?? 1, change, requestKey);
      setRequestKey(crypto.randomUUID());
      setConfirming(false);
      if (on === 'name') setName(null);
      if (on === 'type') setType(null);
      setDone(message);
      await refresh();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) setRequestKey(crypto.randomUUID());
      const stale = error instanceof HttpError && error.status === 409;
      let text = t('settings.failed');
      if (stale) text = t('settings.stale');
      else if (error instanceof HttpError && problemShape(error) === 'form-error' && error.detail)
        text = error.detail;
      if (on === 'name' && error instanceof HttpError && error.status === 422 && !stale) {
        setNameError(error.detail ?? t('settings.name.taken'));
      }
      setFailure({ on, message: text, stale });
    } finally {
      setBusy(null);
    }
  };

  const failureFor = (on: Pending) =>
    failure?.on === on ? (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-md text-tone-danger-fg">
        <span>{failure.message}</span>
        {failure.stale ? (
          <Button
            onClick={() => {
              setFailure(null);
              void project.refetch();
            }}
          >
            {t('settings.reload')}
          </Button>
        ) : null}
      </div>
    ) : null;

  return (
    <div data-screen-id="PG-SET-01">
      <PageHead titleDesignId="PG-SET-01:title" title={t('page.projectSettings.title')} />
      <div data-design-id="PG-SET-01:tabs">
        <Tabs
          label={t('settings.tabs')}
          items={[
            { id: 'general', label: t('settings.tab.general') },
            { id: 'agents', label: t('settings.tab.agents'), hidden: !agents },
          ]}
          value={tab}
          onChange={(next) => onTab?.(next)}
        >
          {tab === 'agents' && agents ? (
            agents(data.name)
          ) : (
            <>
              {done ? (
                <p role="status" className="mb-3 text-tone-success-fg">
                  {done}
                </p>
              ) : null}
              {!canSet ? (
                <p className="mb-3 text-md text-text-muted">{t('settings.readonly')}</p>
              ) : null}
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="flex flex-col gap-4 lg:col-span-7">
                  <section
                    aria-label={t('settings.name')}
                    className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
                  >
                    <dl
                      data-design-id="PG-SET-01-T1:d-prj"
                      className="flex flex-wrap gap-x-6 gap-y-1"
                    >
                      <div>
                        <dt className="text-md text-text-muted">{t('settings.project')}</dt>
                        <dd className="font-semibold text-text-strong">{data.name}</dd>
                      </div>
                      <div>
                        <dt className="text-md text-text-muted">{t('settings.state')}</dt>
                        <dd>
                          <StatusBadge tone={archived ? 'warning' : 'success'}>
                            {archived ? t('settings.state.archived') : t('settings.state.active')}
                          </StatusBadge>
                        </dd>
                      </div>
                    </dl>
                    <form
                      noValidate
                      className="flex flex-col gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (!validProjectName(shownName)) {
                          setNameError(t('settings.name.empty'));
                          return;
                        }
                        setNameError(null);
                        void run('name', { name: shownName.trim() }, t('settings.name.saved'));
                      }}
                    >
                      <div data-design-id="PG-SET-01-T1:f-name">
                        <TextField
                          label={t('settings.name')}
                          hint={t('settings.name.hint')}
                          maxLength={200}
                          value={shownName}
                          readOnly={!editable}
                          error={nameError ?? undefined}
                          onChange={(event) => {
                            setName(event.target.value);
                            setNameError(null);
                          }}
                        />
                      </div>
                      {editable ? (
                        <div>
                          <Button
                            type="submit"
                            data-design-id="PG-SET-01-T1:b-save"
                            variant="primary"
                            busy={busy === 'name'}
                            disabled={busy !== null || shownName.trim() === data.name}
                          >
                            {t('settings.name.save')}
                          </Button>
                        </div>
                      ) : null}
                      {failureFor('name')}
                    </form>
                  </section>
                  <section
                    aria-label={t('settings.type')}
                    className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
                  >
                    <fieldset data-design-id="PG-SET-01-T1:f-ptype" className="flex flex-col gap-2">
                      <legend className="text-md font-semibold text-text-strong">
                        {t('settings.type')}
                      </legend>
                      <div role="radiogroup" aria-label={t('settings.type')} className="flex gap-4">
                        {TYPES.map((value) => (
                          <label
                            key={value}
                            className="flex items-center gap-2 text-lg text-text-default"
                          >
                            <input
                              type="radio"
                              name="project-type"
                              className="size-4"
                              disabled={!editable}
                              checked={shownType === value}
                              onChange={() => setType(value)}
                            />
                            {value}
                          </label>
                        ))}
                      </div>
                      <p className="text-md text-text-muted">
                        {shownType ? t('settings.type.hint') : t('settings.type.none')}
                      </p>
                    </fieldset>
                    {editable ? (
                      <div>
                        <Button
                          data-design-id="PG-SET-01-T1:b-tsave"
                          busy={busy === 'type'}
                          disabled={busy !== null || !type || type === data.type}
                          onClick={() => {
                            if (!type) {
                              setFailure({
                                on: 'type',
                                message: t('settings.type.pick'),
                                stale: false,
                              });
                              return;
                            }
                            void run('type', { type }, t('settings.type.saved'));
                          }}
                        >
                          {t('settings.type.save')}
                        </Button>
                      </div>
                    ) : null}
                    {failureFor('type')}
                  </section>
                  {archived && canSet ? (
                    <p className="text-md text-text-muted">{t('settings.locked')}</p>
                  ) : null}
                </div>
                <section
                  aria-label={t('settings.archive.title')}
                  className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4 lg:col-span-5"
                >
                  <h2 className="text-lg font-bold text-text-strong">
                    {t('settings.archive.title')}
                  </h2>
                  <p data-design-id="PG-SET-01-T1:d-arch" className="text-md text-text-muted">
                    {t('settings.archive.about')}
                  </p>
                  {canSet && !archived && !confirming ? (
                    <div>
                      <Button
                        data-design-id="PG-SET-01-T1:b-arch"
                        variant="danger"
                        disabled={busy !== null}
                        onClick={() => {
                          setDone(null);
                          setConfirming(true);
                        }}
                      >
                        {t('settings.archive')}
                      </Button>
                    </div>
                  ) : null}
                  {canSet && !archived && confirming ? (
                    <div
                      role="group"
                      aria-label={t('settings.archive')}
                      className="flex flex-col gap-2 rounded-lg border border-tone-warning-border bg-tone-warning-bg p-3"
                    >
                      <p className="text-md text-text-strong">{t('settings.archive.confirm')}</p>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button disabled={busy !== null} onClick={() => setConfirming(false)}>
                          {t('common.cancel')}
                        </Button>
                        <Button
                          variant="danger"
                          busy={busy === 'archive'}
                          disabled={busy !== null}
                          onClick={() =>
                            void run('archive', { archived: true }, t('settings.archived'))
                          }
                        >
                          {t('settings.archive.do')}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                  {canSet && archived ? (
                    <div>
                      <Button
                        data-design-id="PG-SET-01-T1:b-rest"
                        variant="primary"
                        busy={busy === 'restore'}
                        disabled={busy !== null}
                        onClick={() =>
                          void run('restore', { archived: false }, t('settings.unarchived'))
                        }
                      >
                        {t('settings.unarchive')}
                      </Button>
                    </div>
                  ) : null}
                  {failureFor('archive')}
                  {failureFor('restore')}
                </section>
              </div>
            </>
          )}
        </Tabs>
      </div>
    </div>
  );
}
