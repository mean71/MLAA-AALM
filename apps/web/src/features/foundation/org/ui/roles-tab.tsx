import { useQ } from '../../../../shared/api/queries.generated';

import { useRef, useState } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField } from '../../../../shared/ui/base/select-field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../../shared/ui/icon/icon';
import { useSession } from '../../auth';
import { roleOptions, scopeName } from '../model/accounts';
import {
  DEFAULT_GRANT_FILTER,
  effectiveCounts,
  grantBlockedReason,
  isRevoked,
  shownGrants,
  type AccountDetail,
  type GrantFilter,
  type GrantLine,
} from '../model/grants';
import { grantRole, revokeGrant } from '../api/grants';

function failureText(error: unknown, forbidden: string, failed: string): string {
  return error instanceof HttpError && problemShape(error) === 'action-blocked'
    ? forbidden
    : failed;
}

/** 적은 것을 버릴까요 — 적은 값이 있을 때 취소하면 한 번 묻는다 */
function DiscardAsk({ onDiscard, onKeep }: { onDiscard: () => void; onKeep: () => void }) {
  return (
    <div role="group" aria-label={t('common.discardAsk')} className="flex items-center gap-2">
      <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
      <Button variant="danger" onClick={onDiscard}>
        {t('common.discard')}
      </Button>
      <Button onClick={onKeep}>{t('common.keepEditing')}</Button>
    </div>
  );
}

/**
 * 역할 주기 · 편집 카드 — 새로 주기는 표 맨 위에, 편집은 그 줄 바로 아래에 펼친다.
 * 범위 종류는 역할에서 오고, 프로젝트 범위의 역할이면 프로젝트를 고른다.
 */
function GrantCard({
  account,
  onClose,
  onGranted,
  replacing,
  onBusyChange,
}: {
  account: AccountDetail;
  replacing?: GrantLine;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onGranted: () => Promise<void>;
}) {
  const roles = useQ('Q-0019-13', undefined);
  const projects = useQ('Q-0019-08', undefined);
  const options = roleOptions(roles.data, true);
  const firstRole = replacing?.role_id ?? '';
  const firstProject = replacing?.scope_project_id ?? '';
  const [roleId, setRoleId] = useState(firstRole);
  const [projectId, setProjectId] = useState(firstProject);
  const [errors, setErrors] = useState<{ role?: string; scope?: string }>({});
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const role = options.find((option) => option.id === roleId);
  const dirty = roleId !== firstRole || projectId !== firstProject;
  const unsupported = role?.roleClass === '승인 전용';
  const needsProject = role?.scope === '프로젝트';
  const showsProject = role !== undefined && role.scope !== '조직';
  const title = replacing ? t('org.grant.edit.title') : t('org.grant.give');

  const onSave = async () => {
    const next = {
      role: role ? undefined : t('org.issue.role.required'),
      scope: needsProject && projectId === '' ? t('org.issue.scope.required') : undefined,
    };
    setErrors(next);
    if (!role || next.scope || unsupported) {
      return;
    }
    setBusy(true);
    onBusyChange(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await grantRole(account.id, role, projectId || null, requestKey.current, replacing?.id);
      await onGranted();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      setFailure(failureText(error, t('org.grant.forbidden'), t('org.grant.failed')));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  };

  return (
    <section
      aria-label={title}
      className="mb-3 flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h3 className="text-lg font-bold text-text-strong">{title}</h3>
      {failure ? (
        <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {failure}
        </p>
      ) : null}
      <div className="grid gap-3 tablet:grid-cols-2">
        <SelectField
          label={t('org.issue.role')}
          disabled={busy}
          value={roleId}
          error={errors.role}
          onChange={(event) => {
            setRoleId(event.target.value);
            setProjectId('');
            setErrors({});
          }}
        >
          <option value="">{t('org.issue.role.pick')}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </SelectField>
        {showsProject ? (
          <SelectField
            label={t('org.issue.scope')}
            disabled={busy}
            value={projectId}
            error={errors.scope}
            onChange={(event) => {
              setProjectId(event.target.value);
              setErrors({});
            }}
          >
            <option value="">
              {needsProject ? t('org.issue.scope.pick') : t('org.issue.scope.org')}
            </option>
            {(projects.data?.items ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </SelectField>
        ) : role ? (
          <div className="flex flex-col gap-1">
            <span className="text-md font-semibold text-text-strong">{t('org.issue.scope')}</span>
            <span className="flex h-10 items-center text-text-strong">
              {t('org.issue.scope.org')}
            </span>
          </div>
        ) : null}
      </div>
      {unsupported ? (
        <p role="status" id="grant-unavailable" className="text-md text-text-muted">
          승인 전용 역할은 아직 줄 수 없습니다 — 이 역할의 주기를 확인할 승인 행위를 선택하는 기능이
          준비되지 않았습니다.
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {asking ? (
          <DiscardAsk onDiscard={onClose} onKeep={() => setAsking(false)} />
        ) : (
          <>
            <Button
              disabled={busy}
              onClick={() => {
                if (dirty) {
                  setAsking(true);
                } else {
                  onClose();
                }
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              busy={busy}
              disabled={unsupported}
              aria-describedby={unsupported ? 'grant-unavailable' : undefined}
              busyLabel={t('org.issue.busy')}
              onClick={() => void onSave()}
            >
              {t('org.grant.save')}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

/** 할당 거르기 — 범위 종류 · 범위 · 상태. 이 계정의 할당은 한 번에 다 읽었으므로 화면에서 거른다 */
function GrantFind({
  filter,
  onChange,
  projects,
}: {
  filter: GrantFilter;
  onChange: (next: GrantFilter) => void;
  projects: ReadonlyArray<{ id: string; name: string }>;
}) {
  return (
    <div role="search" aria-label={t('org.grant.find')} className="flex flex-wrap items-end gap-3">
      <SelectField
        label={t('org.grant.filter.scopeKind')}
        value={filter.scopeKind}
        onChange={(event) =>
          onChange({
            ...filter,
            scopeKind: event.target.value as GrantFilter['scopeKind'],
            projectId: '',
          })
        }
      >
        <option value="">{t('org.grant.filter.all')}</option>
        <option value="조직">{t('org.grant.filter.org')}</option>
        <option value="프로젝트">{t('org.grant.filter.project')}</option>
      </SelectField>
      {filter.scopeKind === '프로젝트' ? (
        <SelectField
          label={t('org.grant.filter.scope')}
          value={filter.projectId}
          onChange={(event) => onChange({ ...filter, projectId: event.target.value })}
        >
          <option value="">{t('org.grant.filter.all')}</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </SelectField>
      ) : null}
      <SelectField
        label={t('org.grant.filter.state')}
        value={filter.state}
        onChange={(event) =>
          onChange({ ...filter, state: event.target.value as GrantFilter['state'] })
        }
      >
        <option value="유효">{t('org.grant.state.on')}</option>
        <option value="회수됨">{t('org.grant.state.revoked')}</option>
        <option value="">{t('org.grant.filter.all')}</option>
      </SelectField>
    </div>
  );
}

/** 유효 권한 — 이 계정이 할 수 있는 행위와 남에게 줄 수 있는 행위의 수(받은 유효한 할당에서 계산) */
function EffectiveSummary({ account }: { account: AccountDetail }) {
  const roles = useQ('Q-0019-13', undefined);
  const counted = roles.data ? effectiveCounts(account, roles.data.items) : null;
  // 할 수 있는 행위는 서버가 계산한 유효 권한에서 센다 — 남에게 줄 수 있는 행위는 역할의 지금 판에서
  const counts =
    counted && account.effective_actions
      ? {
          ...counted,
          can: new Set(account.effective_actions.map((action) => action.action_id)).size,
        }
      : counted;
  return (
    <section
      aria-label={t('org.grant.eff.title')}
      className="mt-4 flex flex-col gap-1 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h3 className="text-lg font-bold text-text-strong">{t('org.grant.eff.title')}</h3>
      {roles.isError ? (
        <p className="text-md text-text-muted">{t('org.grant.eff.unknown')}</p>
      ) : counts === null ? (
        <p role="status" className="text-md text-text-muted">
          {t('common.loading')}
        </p>
      ) : counts.can === 0 && counts.give === 0 ? (
        <p className="text-text-default">{t('org.grant.eff.none')}</p>
      ) : (
        <>
          <p className="text-text-strong">
            {t('org.grant.eff.summary', { can: counts.can, give: counts.give })}
          </p>
          <p className="text-md text-text-muted">{t('org.grant.eff.basis')}</p>
        </>
      )}
    </section>
  );
}

/** 역할 탭 — 이 계정이 어디서 무슨 역할을 받았는지 보고, 주고, 편집하고, 회수한다 */
export function RolesTab({
  account,
  onChanged,
  startGiving = false,
}: {
  account: AccountDetail;
  onChanged: () => Promise<void>;
  /** 사용자 관리의 줄 동작 「역할 주기」로 왔으면 처음부터 빈 카드를 편다 */
  startGiving?: boolean;
}) {
  const session = useSession();
  const projects = useQ('Q-0019-08', undefined);
  const blocked = grantBlockedReason(account, session.me?.id);
  const [giving, setGiving] = useState(startGiving && blocked === null);
  const [replacing, setReplacing] = useState<GrantLine | undefined>();
  const [filter, setFilter] = useState<GrantFilter>(DEFAULT_GRANT_FILTER);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const requestKey = useRef<string | null>(null);

  const scopeText = (grant: GrantLine) =>
    scopeName(grant, projects.data?.items, t('org.issue.scope.org'), t('org.grant.scope.project'));

  const onRevoke = async (grant: GrantLine) => {
    setBusy(true);
    setNotice(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await revokeGrant(grant.id, requestKey.current, grant.scope_project_id);
      requestKey.current = null;
      await onChanged();
      setAsking(null);
      setNotice({ tone: 'ok', text: t('org.grant.revoke.done') });
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        requestKey.current = null;
      }
      setNotice({
        tone: 'bad',
        text: failureText(error, t('org.grant.revoke.forbidden'), t('org.grant.revoke.failed')),
      });
    } finally {
      setBusy(false);
    }
  };

  const columns: ReadonlyArray<Column<GrantLine>> = [
    {
      key: 'role',
      header: t('org.issue.role'),
      cell: (grant) => (
        <span className="font-semibold text-text-strong">{grant.role_name ?? ''}</span>
      ),
    },
    { key: 'scope', header: t('org.issue.scope'), cell: scopeText },
    {
      key: 'state',
      header: t('org.grant.col.state'),
      cell: (grant) =>
        isRevoked(grant) ? (
          <StatusBadge tone="neutral">{t('org.grant.state.revoked')}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{t('org.grant.state.on')}</StatusBadge>
        ),
    },
    {
      key: 'same',
      header: t('org.grant.col.same'),
      cell: (grant) =>
        grant.same_person ? (
          <StatusBadge tone="warning">{t('org.grant.same')}</StatusBadge>
        ) : (
          <span className="text-text-muted">—</span>
        ),
    },
    {
      key: 'actions',
      header: t('org.grant.col.actions'),
      cell: (grant) =>
        isRevoked(grant) ? null : asking === grant.id ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-md text-text-strong">{t('org.grant.revoke.ask')}</span>
            <Button
              variant="danger"
              busy={busy}
              busyLabel={t('org.issue.busy')}
              onClick={() => void onRevoke(grant)}
            >
              {t('org.grant.revoke')}
            </Button>
            <Button disabled={busy} onClick={() => setAsking(null)}>
              {t('common.cancel')}
            </Button>
          </span>
        ) : (
          <span className="flex gap-2">
            <Button
              disabled={busy || blocked !== null}
              aria-label={t('org.grant.edit.of', { role: grant.role_name ?? '' })}
              onClick={() => {
                setGiving(false);
                setAsking(null);
                setReplacing(grant);
              }}
            >
              {t('org.grant.edit')}
            </Button>
            <Button
              disabled={busy || blocked !== null}
              aria-label={t('org.grant.revoke.of', { role: grant.role_name ?? '' })}
              onClick={() => {
                setNotice(null);
                setAsking(grant.id);
              }}
            >
              {t('org.grant.revoke')}
            </Button>
          </span>
        ),
    },
  ];

  return (
    <section aria-label={t('org.user.tab.roles')}>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <GrantFind filter={filter} onChange={setFilter} projects={projects.data?.items ?? []} />
        <div className="ml-auto flex items-center gap-3">
          {blocked ? (
            <span id="grant-blocked" className="text-md text-text-muted">
              {t(`org.grant.blocked.${blocked}`)}
            </span>
          ) : null}
          <Button
            variant="primary"
            disabled={blocked !== null || giving || busy}
            aria-describedby={blocked ? 'grant-blocked' : undefined}
            onClick={() => {
              setNotice(null);
              setReplacing(undefined);
              setAsking(null);
              setGiving(true);
            }}
          >
            {t('org.grant.give')}
          </Button>
        </div>
      </div>
      {notice ? (
        <p
          role={notice.tone === 'ok' ? 'status' : 'alert'}
          className={
            notice.tone === 'ok' ? 'mb-3 text-tone-success-fg' : 'mb-3 text-tone-danger-fg'
          }
        >
          {notice.text}
        </p>
      ) : null}
      {giving ? (
        <GrantCard
          account={account}
          onBusyChange={setBusy}
          onClose={() => setGiving(false)}
          onGranted={async () => {
            await onChanged();
            setGiving(false);
            setNotice({ tone: 'ok', text: t('org.grant.done') });
          }}
        />
      ) : null}
      <DataTable
        expandedRow={(grant) =>
          replacing?.id === grant.id ? (
            <GrantCard
              key={grant.id}
              account={account}
              replacing={grant}
              onBusyChange={setBusy}
              onClose={() => setReplacing(undefined)}
              onGranted={async () => {
                await onChanged();
                setReplacing(undefined);
                setNotice({ tone: 'ok', text: t('org.grant.done') });
              }}
            />
          ) : null
        }
        label={t('org.grant.table')}
        columns={columns}
        rows={shownGrants(account, filter)}
        rowKey={(grant) => grant.id}
        rowId={(grant) => 'role-grant-' + grant.id}
        emptyText={t('org.grant.empty')}
      />
      <EffectiveSummary account={account} />
    </section>
  );
}
