import { canDo, useOrgPermissions } from '../../../../shared/api/use-org-permissions';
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
import {
  grantChoices,
  pickedGrants,
  projectPickErrors,
  scopeName,
  type ProjectPick,
  type ProjectPickError,
} from '../model/accounts';
import {
  DEFAULT_GRANT_FILTER,
  effectiveCounts,
  grantBlockedReason,
  heldOrgRoles,
  isRevoked,
  shownGrants,
  type AccountDetail,
  type GrantFilter,
  type GrantLine,
} from '../model/grants';
import { grantRole, revokeGrant } from '../api/grants';
import { PermissionOptions } from './permission-options';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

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
 * 역할 주기 카드 — 표 맨 위에 편다. 역할을 여러 개 켠다: 바탕 · 조직 전체 역할 · 프로젝트 하나의 역할들.
 * 이미 받은 조직 범위 역할은 「받음」으로 켜진 채 꺼 둔다. 저장하면 켠 것마다 패스키로 다시 확인하고 할당한다(차례로).
 * 승인자 역할도 같은 카드에서 준다 — 승인 역할 주기 권한이 없으면 까닭과 함께 꺼 둔다.
 */
function GiveCard({
  account,
  startProject,
  onClose,
  onRefresh,
  onDone,
  onBusyChange,
}: {
  account: AccountDetail;
  startProject?: string;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  /** 할당이 하나라도 되면 계정을 다시 읽는다 */
  onRefresh: () => Promise<void>;
  /** 켠 것이 모두 되면 카드를 닫는다 */
  onDone: () => void;
}) {
  const roles = useQ('Q-0019-13', undefined);
  const projects = useQ('Q-0019-08', undefined);
  const choices = grantChoices(roles.data);
  const permissions = useOrgPermissions();
  // 승인자 역할은 승인 역할 주기 권한이 있을 때만 켠다(서버가 다시 판정)
  const approverOk = canDo(permissions, 'P-APPROVER-GRANT') === true;
  const held = heldOrgRoles(account);
  const firstRow: ProjectPick = {
    key: 'give',
    projectId: startProject ?? '',
    roleIds: [],
  };
  const [orgOn, setOrgOn] = useState<Set<string>>(() => new Set());
  const [rows, setRows] = useState<ProjectPick[]>([firstRow]);
  const [rowErrors, setRowErrors] = useState<Record<string, ProjectPickError>>({});
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKeys = useRef(new Map<string, string>());
  const row = rows[0] ?? firstRow;
  const dirty = orgOn.size > 0 || row.roleIds.length > 0 || row.projectId !== firstRow.projectId;
  useEditGuard(dirty);
  const title = t('org.grant.give');

  const onSave = async () => {
    // 프로젝트 줄은 역할을 고른 때만 본다 — 조직 칸만 켜고 저장할 수 있다
    const picked = row.roleIds.length > 0 ? [row] : [];
    const found = projectPickErrors(picked);
    setRowErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    const grants = pickedGrants(choices, orgOn, picked, held, false);
    if (grants.length === 0) {
      setFailure(t('org.grant.nothing'));
      return;
    }
    setBusy(true);
    onBusyChange(true);
    setFailure(null);
    let done = 0;
    try {
      for (const grant of grants) {
        const key = `${grant.role.id}:${grant.projectId ?? ''}`;
        const requestKey = requestKeys.current.get(key) ?? crypto.randomUUID();
        requestKeys.current.set(key, requestKey);
        try {
          await grantRole(account.id, grant.role, grant.projectId, requestKey);
        } catch (error) {
          if (error instanceof HttpError && error.status !== 0) {
            requestKeys.current.delete(key);
          }
          const reason = failureText(error, t('org.grant.forbidden'), t('org.grant.failed'));
          setFailure(
            done > 0
              ? `${t('org.grant.partial', { done, name: grant.role.name })} ${reason}`
              : reason,
          );
          if (done > 0) {
            await onRefresh();
          }
          return;
        }
        done += 1;
      }
      await onRefresh();
      onDone();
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
      <PermissionOptions
        choices={choices}
        projects={projects.data?.items ?? []}
        orgOn={orgOn}
        onOrgChange={setOrgOn}
        rows={rows}
        onRowsChange={(next) => {
          setRows(next);
          setRowErrors({});
        }}
        rowErrors={rowErrors}
        held={held}
        baseFixed={false}
        multiProject={false}
        approveBlocked={approverOk ? null : t('org.grant.approveBlocked')}
        disabled={busy}
        ids={{
          base: 'PG-ORG-02-T2:f-base',
          org: 'PG-ORG-02-T2:f-org',
          project: 'PG-ORG-02-T2:f-prj',
        }}
      />
      <div className="flex flex-wrap justify-end gap-2">
        {asking ? (
          <DiscardAsk onDiscard={onClose} onKeep={() => setAsking(false)} />
        ) : (
          <>
            <Button
              data-design-id="PG-ORG-02-T2:b-cancel"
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
              data-design-id="PG-ORG-02-T2:b-save"
              variant="primary"
              busy={busy}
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

/**
 * 프로젝트 역할 바꾸기 카드 — 프로젝트 범위 할당의 줄 바로 아래에 편다.
 * 프로젝트 역할 가운데 하나와 프로젝트를 바꾼다(옛 할당의 회수와 새 할당이 함께 기록된다).
 * 조직 범위 권한은 켬 · 끔뿐이라 이 카드가 없다 — 끄려면 [회수].
 */
function EditCard({
  account,
  replacing,
  onClose,
  onGranted,
  onBusyChange,
}: {
  account: AccountDetail;
  replacing: GrantLine;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onGranted: () => Promise<void>;
}) {
  const roles = useQ('Q-0019-13', undefined);
  const projects = useQ('Q-0019-08', undefined);
  const options = grantChoices(roles.data).project;
  const firstRole = replacing.role_id;
  const firstProject = replacing.scope_project_id ?? '';
  const [roleId, setRoleId] = useState(firstRole);
  const [projectId, setProjectId] = useState(firstProject);
  const [errors, setErrors] = useState<{ role?: string; scope?: string }>({});
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const role = options.find((option) => option.id === roleId);
  const dirty = roleId !== firstRole || projectId !== firstProject;
  useEditGuard(dirty);
  const title = t('org.grant.edit.title');

  const onSave = async () => {
    const next = {
      role: role ? undefined : t('org.issue.role.required'),
      scope: projectId === '' ? t('org.issue.scope.required') : undefined,
    };
    setErrors(next);
    if (!role || next.scope) {
      return;
    }
    setBusy(true);
    onBusyChange(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await grantRole(account.id, role, projectId, requestKey.current, replacing.id);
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
          data-design-id="PG-ORG-02-T2:f-scope"
          label={t('org.perm.project.pick')}
          disabled={busy}
          value={projectId}
          error={errors.scope}
          onChange={(event) => {
            setProjectId(event.target.value);
            setErrors({});
          }}
        >
          <option value="">{t('org.issue.scope.pick')}</option>
          {(projects.data?.items ?? []).map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          data-design-id="PG-ORG-02-T2:f-role"
          label={t('org.perm.project.role')}
          disabled={busy}
          value={roleId}
          error={errors.role}
          onChange={(event) => {
            setRoleId(event.target.value);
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
      </div>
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
    <div
      role="search"
      data-design-id="PG-ORG-02-T2:q"
      aria-label={t('org.grant.find')}
      className="flex flex-wrap items-end gap-3"
    >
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
      data-design-id="PG-ORG-02-T2:n-give"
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
  startProject,
  canGrant = null,
}: {
  account: AccountDetail;
  /** 내 유효 권한에 권한 부여가 있는가 — 없으면 주기 · 바꾸기 · 회수를 끄고 까닭을 보인다 */
  canGrant?: boolean | null | undefined;
  onChanged: () => Promise<void>;
  /** 사용자 관리의 줄 동작 「권한 켜기」로 왔으면 처음부터 빈 카드를 편다 */
  startGiving?: boolean;
  /** 방금 만든 프로젝트에서 왔으면 카드의 프로젝트 줄에 그 프로젝트를 골라 둔다 */
  startProject?: string;
}) {
  const session = useSession();
  const projects = useQ('Q-0019-08', undefined);
  const blocked = grantBlockedReason(account, session.me?.id, canGrant);
  // 내 권한을 읽는 동안은 까닭 없이 꺼 둔다 — 누른 뒤 거부되는 단추를 먼저 보이지 않는다
  const waiting = canGrant === undefined;
  const [giving, setGiving] = useState(startGiving && blocked === null);
  const [replacing, setReplacing] = useState<GrantLine | undefined>();
  const [filter, setFilter] = useState<GrantFilter>(DEFAULT_GRANT_FILTER);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const requestKey = useRef<string | null>(null);

  const roles = useQ('Q-0019-13', undefined);
  const projectRoles = new Set(grantChoices(roles.data).project.map((option) => option.id));
  // 바꾸기는 프로젝트 역할만 — 조직 범위 권한과 승인은 켬 · 끔(회수)뿐
  const editable = (grant: GrantLine) =>
    grant.scope_kind === '프로젝트' && projectRoles.has(grant.role_id);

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
      header: t('org.grant.col.permission'),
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
            {editable(grant) ? (
              <Button
                disabled={busy || waiting || blocked !== null}
                aria-describedby={blocked ? 'grant-blocked' : undefined}
                aria-label={t('org.grant.edit.of', { role: grant.role_name ?? '' })}
                onClick={() => {
                  setGiving(false);
                  setAsking(null);
                  setReplacing(grant);
                }}
              >
                {t('org.grant.edit')}
              </Button>
            ) : null}
            <Button
              disabled={busy || waiting || blocked !== null}
              aria-describedby={blocked ? 'grant-blocked' : undefined}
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
            data-design-id="PG-ORG-02-T2:b-grant"
            variant="primary"
            disabled={blocked !== null || waiting || giving || busy}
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
        <GiveCard
          account={account}
          {...(startProject ? { startProject } : {})}
          onBusyChange={setBusy}
          onClose={() => setGiving(false)}
          onRefresh={onChanged}
          onDone={() => {
            setGiving(false);
            setNotice({ tone: 'ok', text: t('org.grant.done') });
          }}
        />
      ) : null}
      <div data-design-id="PG-ORG-02-T2:t-grant">
        <DataTable
          expandedRow={(grant) =>
            replacing?.id === grant.id ? (
              <EditCard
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
      </div>
      <EffectiveSummary account={account} />
    </section>
  );
}
