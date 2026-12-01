import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import type { ActionItem } from '../../../../shared/api/generated/types.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { useQ } from '../../../../shared/api/queries.generated';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, TextField } from '../../../../shared/ui/base/field';
import { SelectField } from '../../../../shared/ui/base/select-field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { Icon } from '../../../../shared/ui/icon/icon';
import { useSession } from '../../auth';
import {
  archiveRole,
  previewRole,
  saveRole,
  useActionCatalog,
  useRoleList,
  type RoleDraft,
  type RolePreview,
} from '../api/roles';
import { useRoleRefresh } from '../api/refresh';
import {
  blockedReason,
  copyName,
  dependents,
  diff,
  groupsFor,
  nameTaken,
  roleScope,
  toggle,
  visibleRoles,
  type Column,
  type RoleRow,
  type ScopeKind,
} from '../model/roles';
import { keepsRequestKey, serverReason } from './server-reason';

const FILTERS = ['all', 'product', 'org', 'scope-org', 'scope-project', 'approver'] as const;
type Filter = (typeof FILTERS)[number];

interface Editing {
  roleId: string | null;
  baseVersion: number | null;
  name: string;
  roleClass: '일반' | '승인 전용';
  scopeKind: ScopeKind;
  allowed: Set<string>;
  grantable: Set<string>;
  /** 따름으로 함께 켜진 칸(표지) */
  also: Set<string>;
}

/** 끄면 함께 꺼지는 칸을 묻는 동안의 값 */
interface PendingOff {
  column: Column;
  actionId: string;
  count: number;
}

function draftOf(editing: Editing): RoleDraft {
  return {
    roleId: editing.roleId,
    baseVersion: editing.baseVersion,
    name: editing.name,
    roleClass: editing.roleClass,
    scopeKind: editing.scopeKind,
    allowed: [...editing.allowed],
    grantable: [...editing.grantable],
  };
}

function allowedOf(role: RoleRow): Set<string> {
  return new Set(role.actions.map((action) => action.action_id));
}

/**
 * 권한 설정 — 왼쪽 역할 목록, 고르면 오른쪽에 그 역할의 세부 권한(할 수 있음 · 남에게 줄 수 있음)을 한 표로.
 * [편집]으로 같은 자리가 편집 모드가 되고, 칸을 누를 때는 서버를 부르지 않는다(따름 · 바뀐 수는 화면 안 계산).
 * [저장 전 확인]에서 영향을 한 번 계산해 그 자리에 펼치고, [패스키로 저장]으로 새 버전을 만든다.
 */
export function RoleSettings({
  canWrite,
  canApprover,
}: {
  /** 역할 만들기 · 고치기 권한 */
  canWrite: boolean;
  /** 승인 역할 주기 권한 — 승인 역할을 만들고 고칠 때 함께 필요 */
  canApprover: boolean;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const roles = useRoleList(showArchived);
  const catalog = useActionCatalog();
  const refresh = useRoleRefresh();
  const navigate = useNavigate();
  const session = useSession();
  const accounts = useQ('Q-0019-03', { query: { page: 1, size: 100 } });
  const [view, setView] = useState<'roles' | 'compare'>('roles');
  const [find, setFind] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [preview, setPreview] = useState<RolePreview | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<'check' | 'save' | 'archive' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<'discard' | 'archive' | 'restore' | null>(null);
  const [pendingOff, setPendingOff] = useState<PendingOff | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [giveTo, setGiveTo] = useState('');
  const requestKey = useRef<string | null>(null);

  const all = useMemo(() => visibleRoles(roles.data?.items), [roles.data]);
  const actions = useMemo(() => catalog.data?.items ?? [], [catalog.data]);
  const byId = useMemo(() => new Map(actions.map((action) => [action.id, action])), [actions]);
  const listed = all.filter((role) => {
    if (find.trim() && !role.name.toLowerCase().includes(find.trim().toLowerCase())) {
      return false;
    }
    switch (filter) {
      case 'product':
        return role.product_role;
      case 'org':
        return !role.product_role;
      case 'scope-org':
        return roleScope(role) === '조직';
      case 'scope-project':
        return roleScope(role) === '프로젝트';
      case 'approver':
        return role.role_class === '승인 전용';
      default:
        return true;
    }
  });
  const role = all.find((item) => item.id === selected) ?? null;
  const productCount = all.filter((item) => item.product_role).length;

  if (roles.isError || catalog.isError) {
    return (
      <ErrorState
        error={roles.error ?? catalog.error}
        title={t('org.roles.error')}
        onRetry={() => {
          void roles.refetch();
          void catalog.refetch();
        }}
        retrying={roles.isFetching || catalog.isFetching}
      />
    );
  }

  const reload = async () => {
    await refresh();
  };

  const startEdit = (source: RoleRow | null, copy: boolean) => {
    const scope = source ? (roleScope(source) ?? '프로젝트') : '프로젝트';
    setEditing({
      roleId: source && !copy ? source.id : null,
      baseVersion: source && !copy ? source.version : null,
      name: source
        ? copy
          ? copyName(
              source.name,
              all.map((item) => item.name),
            )
          : source.name
        : '',
      roleClass: source?.role_class === '승인 전용' ? '승인 전용' : '일반',
      scopeKind: scope,
      allowed: source ? allowedOf(source) : new Set(),
      grantable: source ? new Set(source.grantable_actions ?? []) : new Set(),
      also: new Set(),
    });
    setPreview(null);
    setStale(false);
    setFailure(null);
    setNotice(null);
    setAsking(null);
    requestKey.current = null;
  };

  const closeEdit = () => {
    setEditing(null);
    setPreview(null);
    setStale(false);
    setAsking(null);
    setPendingOff(null);
    setFailure(null);
  };

  const dirty = (() => {
    if (!editing) {
      return false;
    }
    if (!role || editing.roleId === null) {
      return true;
    }
    const a = diff(allowedOf(role), editing.allowed);
    const g = diff(new Set(role.grantable_actions ?? []), editing.grantable);
    return (
      a.added.length + a.removed.length + g.added.length + g.removed.length > 0 ||
      editing.name !== role.name
    );
  })();

  // 칸이 바뀌면 펼친 확인은 닫는다 — 다시 확인해야 저장한다
  const changed = (next: Editing) => {
    setEditing(next);
    if (preview) {
      setPreview(null);
      setStale(true);
    }
  };

  const setCell = (column: Column, actionId: string, on: boolean) => {
    if (!editing) {
      return;
    }
    const current = column === 'allowed' ? editing.allowed : editing.grantable;
    if (!on) {
      const follow = dependents(actions, current, actionId);
      if (
        follow.length > 0 &&
        !(pendingOff?.actionId === actionId && pendingOff.column === column)
      ) {
        setPendingOff({ column, actionId, count: follow.length });
        return;
      }
    }
    setPendingOff(null);
    const { next, also } = toggle(actions, current, actionId, on);
    const alsoOn = new Set(editing.also);
    for (const id of also) {
      if (on) {
        alsoOn.add(`${column}:${id}`);
      } else {
        alsoOn.delete(`${column}:${id}`);
      }
    }
    alsoOn.delete(`${column}:${actionId}`);
    changed({ ...editing, [column]: next, also: alsoOn });
  };

  const onCheck = async () => {
    if (!editing) {
      return;
    }
    if (!editing.name.trim()) {
      setFailure(t('org.roles.name.required'));
      return;
    }
    if (nameTaken(editing.name, all, editing.roleId)) {
      setFailure(t('org.roles.name.taken'));
      return;
    }
    if (editing.allowed.size === 0) {
      setFailure(t('org.roles.allowed.empty'));
      return;
    }
    setBusy('check');
    setFailure(null);
    try {
      setPreview(await previewRole(draftOf(editing)));
      setStale(false);
    } catch (error) {
      setFailure(serverReason(error, t('org.roles.check.failed')));
    } finally {
      setBusy(null);
    }
  };

  const onSave = async () => {
    if (!editing || !preview) {
      return;
    }
    setBusy('save');
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const fingerprint =
        preview.summary && preview.summary.grant_count > 0
          ? (preview.impact_fingerprint ?? null)
          : null;
      const id = await saveRole(draftOf(editing), fingerprint, requestKey.current);
      requestKey.current = null;
      await reload();
      setSelected(id);
      closeEdit();
      setNotice(t('org.roles.saved'));
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      if (error instanceof HttpError && error.status === 409) {
        setPreview(null);
        setStale(true);
        setFailure(t('org.roles.save.changed'));
      } else {
        setFailure(serverReason(error, t('org.roles.save.failed')));
      }
    } finally {
      setBusy(null);
    }
  };

  const onArchive = async (restore: boolean) => {
    if (!role) {
      return;
    }
    setBusy('archive');
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await archiveRole(role.id, role.version, restore, requestKey.current);
      requestKey.current = null;
      setAsking(null);
      await reload();
      setNotice(t(restore ? 'org.roles.restored' : 'org.roles.archived'));
      if (!restore) {
        setShowArchived(true);
      }
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      setFailure(serverReason(error, t('org.roles.save.failed')));
    } finally {
      setBusy(null);
    }
  };

  const readOnly = !editing;
  const roleClassNow =
    editing?.roleClass ?? (role?.role_class === '승인 전용' ? '승인 전용' : '일반');
  const scopeNow: ScopeKind | null = editing?.scopeKind ?? (role ? roleScope(role) : null);
  const allowedNow = editing?.allowed ?? (role ? allowedOf(role) : new Set<string>());
  const grantableNow = editing?.grantable ?? new Set(role?.grantable_actions ?? []);
  const groups = scopeNow ? groupsFor(actions, scopeNow, 'any') : [];
  const canEditRole = (target: RoleRow) =>
    canWrite &&
    !target.product_role &&
    !target.archived_at &&
    (target.role_class !== '승인 전용' || canApprover);
  const editReason = (target: RoleRow) =>
    target.product_role
      ? t('org.roles.edit.product')
      : target.archived_at
        ? t('org.roles.edit.archived')
        : !canWrite
          ? t('org.roles.edit.noRight')
          : target.role_class === '승인 전용' && !canApprover
            ? t('org.roles.edit.noApprover')
            : null;
  const givers = (accounts.data?.items ?? []).filter(
    (account) => account.kind === '작업' && account.linked && account.id !== (session.me?.id ?? ''),
  );
  const changes =
    editing && role && editing.roleId
      ? {
          allowed: diff(allowedOf(role), editing.allowed),
          grantable: diff(new Set(role.grantable_actions ?? []), editing.grantable),
        }
      : null;

  const perms = (
    <div data-design-id="PG-ORG-01-T1:f-perm" className="flex flex-col gap-3">
      <div
        role="row"
        className="grid grid-cols-[minmax(0,1fr)_5rem_7rem] gap-2 border-b border-surface-border pb-2 text-md font-semibold text-text-strong"
      >
        <span>{t('org.roles.col.action')}</span>
        <span className="text-center break-keep">{t('org.roles.col.allowed')}</span>
        <span className="text-center break-keep">{t('org.roles.col.grantable')}</span>
      </div>
      {groups.length === 0 ? (
        <p className="text-md text-text-muted">{t('org.roles.perm.none')}</p>
      ) : null}
      {groups.map((group) => {
        const open = !collapsed.has(group.name);
        const allowedHere = group.actions.filter((action) =>
          action.scope_kinds.includes(scopeNow ?? '프로젝트'),
        );
        const onCount = allowedHere.filter((action) => allowedNow.has(action.id)).length;
        return (
          <section key={group.name} aria-label={group.name} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={open}
                className="flex items-center gap-1 text-lg font-semibold text-text-strong"
                onClick={() => {
                  const next = new Set(collapsed);
                  if (open) {
                    next.add(group.name);
                  } else {
                    next.delete(group.name);
                  }
                  setCollapsed(next);
                }}
              >
                <Icon name={open ? 'chevronDown' : 'chevronRight'} size="sm" />
                {group.name}
              </button>
              <span className="text-md text-text-muted">
                {allowedHere.length > 0
                  ? t('org.roles.group.count', { on: onCount, all: allowedHere.length })
                  : t('org.roles.group.giveOnly')}
              </span>
            </div>
            {open
              ? group.actions.map((action) => (
                  <PermRow
                    key={action.id}
                    action={action}
                    scope={scopeNow ?? '프로젝트'}
                    roleClass={roleClassNow}
                    allowed={allowedNow.has(action.id)}
                    grantable={grantableNow.has(action.id)}
                    readOnly={readOnly || busy !== null}
                    alsoAllowed={editing?.also.has(`allowed:${action.id}`) ?? false}
                    alsoGrantable={editing?.also.has(`grantable:${action.id}`) ?? false}
                    pending={pendingOff?.actionId === action.id ? pendingOff : null}
                    onCell={setCell}
                    onKeep={() => setPendingOff(null)}
                  />
                ))
              : null}
          </section>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 data-design-id="PG-ORG-01-T1:title" className="text-xl font-bold text-text-strong">
          {t('org.roles.title')}
          <span className="ml-2 text-md font-normal text-text-muted">
            {t('org.roles.summary', {
              roles: all.length,
              product: productCount,
              org: all.length - productCount,
              actions: actions.length,
            })}
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t('org.roles.view')}
            data-design-id="PG-ORG-01-T1:view"
            className="flex gap-1"
          >
            {(['roles', 'compare'] as const).map((item) => (
              <Button
                key={item}
                variant={view === item ? 'primary' : 'secondary'}
                aria-pressed={view === item}
                onClick={() => setView(item)}
              >
                {t(item === 'roles' ? 'org.roles.view.roles' : 'org.roles.view.compare')}
              </Button>
            ))}
          </div>
          <Button
            data-design-id="PG-ORG-01-T1:b-new"
            variant="primary"
            disabled={!canWrite || busy !== null}
            title={canWrite ? undefined : t('org.roles.edit.noRight')}
            onClick={() => {
              setView('roles');
              setSelected(null);
              startEdit(null, false);
            }}
          >
            {t('org.roles.new')}
          </Button>
        </div>
      </div>
      {notice ? (
        <p role="status" className="text-tone-success-fg">
          {notice}
        </p>
      ) : null}
      {view === 'compare' ? (
        <Compare
          roles={all.filter((item) => !item.archived_at)}
          actions={actions}
          onPick={(id) => {
            setSelected(id);
            setView('roles');
            closeEdit();
          }}
        />
      ) : (
        <div className="grid gap-4 tablet:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <section aria-label={t('org.roles.list')} className="flex min-w-0 flex-col gap-3">
            <div data-design-id="PG-ORG-01-T1:q" className="flex flex-col gap-2">
              <TextField
                label={t('org.roles.find')}
                type="search"
                maxLength={200}
                value={find}
                onChange={(event) => setFind(event.target.value)}
              />
              <SelectField
                label={t('org.roles.filter')}
                value={filter}
                onChange={(event) =>
                  setFilter(FILTERS.find((item) => item === event.target.value) ?? 'all')
                }
              >
                {FILTERS.map((item) => (
                  <option key={item} value={item}>
                    {t(`org.roles.filter.${item}`)}
                  </option>
                ))}
              </SelectField>
              <Checkbox
                label={t('org.roles.showArchived')}
                checked={showArchived}
                onChange={(event) => setShowArchived(event.target.checked)}
              />
            </div>
            <ul
              data-design-id="PG-ORG-01-T1:t-role"
              aria-label={t('org.roles.list')}
              className="flex flex-col gap-1"
            >
              {roles.isPending ? (
                <li className="text-md text-text-muted">{t('common.loading')}</li>
              ) : null}
              {!roles.isPending && listed.length === 0 ? (
                <li className="text-md text-text-muted">{t('org.roles.empty')}</li>
              ) : null}
              {listed.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={item.id === selected}
                    disabled={busy !== null || editing !== null}
                    className="flex w-full flex-col items-start gap-0.5 rounded-md border border-surface-border px-3 py-2 text-left hover:bg-state-hover aria-pressed:border-brand-primary aria-pressed:bg-state-selected disabled:cursor-not-allowed"
                    onClick={() => {
                      setSelected(item.id);
                      setNotice(null);
                      setFailure(null);
                    }}
                  >
                    <span className="break-words font-semibold text-text-strong">{item.name}</span>
                    <span className="text-md text-text-muted">
                      {[
                        roleScope(item) ?? '',
                        item.role_class === '승인 전용' ? t('org.roles.approverTag') : '',
                        item.product_role ? t('org.roles.product') : t('org.roles.orgMade'),
                        t('org.roles.holders', { count: item.account_count ?? 0 }),
                        item.archived_at ? t('org.roles.archivedTag') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label={t('org.roles.detail')} className="flex min-w-0 flex-col gap-4">
            {failure ? (
              <p role="alert" className="flex items-start gap-2 text-tone-danger-fg">
                <Icon name="alert" size="sm" />
                <span>{failure}</span>
              </p>
            ) : null}
            {!role && !editing ? (
              <p className="text-md text-text-muted">{t('org.roles.pick')}</p>
            ) : null}
            {role && !editing ? (
              <RoleHead
                role={role}
                editReason={editReason(role)}
                canEdit={canEditRole(role)}
                canWrite={canWrite}
                busy={busy}
                asking={asking}
                onEdit={() => startEdit(role, false)}
                onCopy={() => startEdit(role, true)}
                onAsk={setAsking}
                onArchive={(restore) => void onArchive(restore)}
                givers={givers}
                giveTo={giveTo}
                onGiveTo={setGiveTo}
                onGive={() => void navigate(`/org/users/${giveTo}?tab=roles&give=1`)}
              />
            ) : null}
            {editing ? (
              <div className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4">
                <h3 className="text-lg font-bold text-text-strong">
                  {editing.roleId
                    ? t('org.roles.editing', { name: role?.name ?? '' })
                    : t('org.roles.creating')}
                </h3>
                <div data-design-id="PG-ORG-01-T1:f-name">
                  <TextField
                    label={t('org.roles.name')}
                    maxLength={200}
                    value={editing.name}
                    disabled={busy !== null}
                    onChange={(event) => changed({ ...editing, name: event.target.value })}
                  />
                </div>
                {editing.roleId === null ? (
                  <div className="grid gap-3 tablet:grid-cols-2">
                    <fieldset data-design-id="PG-ORG-01-T1:f-skind" className="flex flex-col gap-1">
                      <legend className="mb-1 text-md font-semibold text-text-strong">
                        {t('org.roles.scope')}
                      </legend>
                      {(['조직', '프로젝트'] as const).map((scope) => (
                        <label key={scope} className="flex items-start gap-2 text-lg">
                          <input
                            type="radio"
                            name="role-scope"
                            className="mt-1"
                            checked={editing.scopeKind === scope}
                            onChange={() =>
                              changed({
                                ...editing,
                                scopeKind: scope,
                                allowed: new Set(),
                                grantable: new Set(),
                                also: new Set(),
                              })
                            }
                          />
                          <span>
                            {scope}
                            <span className="block text-md text-text-muted">
                              {t(
                                scope === '조직'
                                  ? 'org.roles.scope.org'
                                  : 'org.roles.scope.project',
                              )}
                            </span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                    <fieldset data-design-id="PG-ORG-01-T1:f-kind" className="flex flex-col gap-1">
                      <legend className="mb-1 text-md font-semibold text-text-strong">
                        {t('org.roles.kind')}
                      </legend>
                      {(['일반', '승인 전용'] as const).map((kind) => (
                        <label key={kind} className="flex items-start gap-2 text-lg">
                          <input
                            type="radio"
                            name="role-kind"
                            className="mt-1"
                            checked={editing.roleClass === kind}
                            disabled={kind === '승인 전용' && !canApprover}
                            onChange={() =>
                              changed({
                                ...editing,
                                roleClass: kind,
                                allowed: new Set(),
                                grantable: new Set(),
                                also: new Set(),
                              })
                            }
                          />
                          <span>
                            {t(kind === '일반' ? 'org.roles.kind.no' : 'org.roles.kind.yes')}
                            <span className="block text-md text-text-muted">
                              {kind === '승인 전용' && !canApprover
                                ? t('org.roles.edit.noApprover')
                                : t(
                                    kind === '일반'
                                      ? 'org.roles.kind.no.hint'
                                      : 'org.roles.kind.yes.hint',
                                  )}
                            </span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  </div>
                ) : (
                  <p className="text-md text-text-muted">
                    {t('org.roles.fixed', {
                      scope: editing.scopeKind,
                      kind: t(
                        editing.roleClass === '승인 전용'
                          ? 'org.roles.kind.yes'
                          : 'org.roles.kind.no',
                      ),
                    })}
                  </p>
                )}
                {changes ? (
                  <p data-design-id="PG-ORG-01-T1:n-diff" className="text-md text-text-strong">
                    {t('org.roles.diff', {
                      addA: changes.allowed.added.length,
                      delA: changes.allowed.removed.length,
                      addG: changes.grantable.added.length,
                      delG: changes.grantable.removed.length,
                    })}
                  </p>
                ) : null}
                {editing.also.size > 0 ? (
                  <p data-design-id="PG-ORG-01-T1:n-dep" className="text-md text-text-muted">
                    {t('org.roles.also', { count: editing.also.size })}
                  </p>
                ) : null}
                {stale ? (
                  <p role="status" className="text-md text-tone-warning-fg">
                    {t('org.roles.recheck')}
                  </p>
                ) : null}
              </div>
            ) : null}
            {role || editing ? perms : null}
            {editing ? (
              <div className="flex flex-wrap justify-end gap-2">
                {asking === 'discard' ? (
                  <div
                    role="group"
                    aria-label={t('common.discardAsk')}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
                    <Button variant="danger" onClick={closeEdit}>
                      {t('common.discard')}
                    </Button>
                    <Button onClick={() => setAsking(null)}>{t('common.keepEditing')}</Button>
                  </div>
                ) : (
                  <>
                    <Button
                      data-design-id="PG-ORG-01-T1:b-cancel"
                      disabled={busy !== null}
                      onClick={() => (dirty ? setAsking('discard') : closeEdit())}
                    >
                      {t('common.cancel')}
                    </Button>
                    <Button
                      data-design-id="PG-ORG-01-T1:b-check"
                      variant="primary"
                      disabled={!dirty || busy !== null}
                      busy={busy === 'check'}
                      busyLabel={t('common.loading')}
                      onClick={() => void onCheck()}
                    >
                      {t('org.roles.check')}
                    </Button>
                  </>
                )}
              </div>
            ) : null}
            {editing && preview ? (
              <Confirm
                preview={preview}
                byId={byId}
                busy={busy === 'save'}
                onSave={() => void onSave()}
              />
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}

function PermRow({
  action,
  scope,
  roleClass,
  allowed,
  grantable,
  readOnly,
  alsoAllowed,
  alsoGrantable,
  pending,
  onCell,
  onKeep,
}: {
  action: ActionItem;
  scope: ScopeKind;
  roleClass: '일반' | '승인 전용';
  allowed: boolean;
  grantable: boolean;
  readOnly: boolean;
  alsoAllowed: boolean;
  alsoGrantable: boolean;
  pending: PendingOff | null;
  onCell: (column: Column, actionId: string, on: boolean) => void;
  onKeep: () => void;
}) {
  // 할 수 있음은 그 범위 종류에 담길 수 있는 것만 — 남에게 줄 수 있음만 되는 줄(조직 역할의 프로젝트 행위)
  const allowedFits = action.scope_kinds.includes(scope);
  const cell = (column: Column, on: boolean, also: boolean) => {
    const blocked = blockedReason(action, column, roleClass);
    const outOfScope = column === 'allowed' && !allowedFits;
    const reason = blocked
      ? t(
          blocked === 'approval-only'
            ? 'org.roles.cell.approvalOnly'
            : 'org.roles.cell.approvalGive',
        )
      : outOfScope
        ? t('org.roles.cell.scope', { scope })
        : undefined;
    return (
      <div className="flex flex-col items-center gap-0.5">
        <input
          type="checkbox"
          className="checkbox size-4"
          aria-label={t(
            column === 'allowed' ? 'org.roles.cell.allowed' : 'org.roles.cell.grantable',
            {
              name: action.name,
            },
          )}
          title={reason}
          checked={on}
          disabled={readOnly || blocked !== null || outOfScope}
          onChange={(event) => onCell(column, action.id, event.target.checked)}
        />
        {also ? <span className="text-sm text-text-muted">{t('org.roles.cell.also')}</span> : null}
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-1 border-b border-surface-border py-2">
      <div className="grid grid-cols-[minmax(0,1fr)_5rem_7rem] items-start gap-2">
        <div className="min-w-0">
          <span className="break-words font-semibold text-text-default">{action.name}</span>
          {action.condition ? (
            <StatusBadge tone="warning">{t('org.roles.conditional')}</StatusBadge>
          ) : null}
          {action.summary ? (
            <span className="block truncate text-md text-text-muted" title={action.summary}>
              {action.summary}
            </span>
          ) : null}
          {action.condition ? (
            <details className="text-md text-text-muted">
              <summary>{t('org.roles.condition')}</summary>
              {action.condition}
            </details>
          ) : null}
        </div>
        {cell('allowed', allowed, alsoAllowed)}
        {cell('grantable', grantable, alsoGrantable)}
      </div>
      {pending ? (
        <div role="group" className="flex flex-wrap items-center gap-2 text-md">
          <span className="text-text-strong">
            {t('org.roles.offAsk', { count: pending.count })}
          </span>
          <Button variant="danger" onClick={() => onCell(pending.column, pending.actionId, false)}>
            {t('org.roles.offAsk.yes')}
          </Button>
          <Button onClick={onKeep}>{t('common.keepEditing')}</Button>
        </div>
      ) : null}
    </div>
  );
}

function RoleHead({
  role,
  editReason,
  canEdit,
  canWrite,
  busy,
  asking,
  onEdit,
  onCopy,
  onAsk,
  onArchive,
  givers,
  giveTo,
  onGiveTo,
  onGive,
}: {
  role: RoleRow;
  editReason: string | null;
  canEdit: boolean;
  canWrite: boolean;
  busy: string | null;
  asking: 'discard' | 'archive' | 'restore' | null;
  onEdit: () => void;
  onCopy: () => void;
  onAsk: (ask: 'archive' | 'restore' | null) => void;
  onArchive: (restore: boolean) => void;
  givers: ReadonlyArray<{ id: string; display: string; member_name?: string }>;
  giveTo: string;
  onGiveTo: (id: string) => void;
  onGive: () => void;
}) {
  const holders = role.grant_count ?? 0;
  const archived = Boolean(role.archived_at);
  return (
    <div className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4">
      <div data-design-id="PG-ORG-01-T1:d-role" className="flex flex-col gap-1">
        <h3 className="break-words text-lg font-bold text-text-strong">{role.name}</h3>
        <p className="text-md text-text-muted">
          {[
            roleScope(role) ?? '',
            role.role_class === '승인 전용' ? t('org.roles.approverTag') : '',
            t('org.roles.version', { version: role.version }),
            t('org.roles.holders', { count: role.account_count ?? 0 }),
            role.product_role ? t('org.roles.product') : t('org.roles.orgMade'),
            role.version_by_name ? t('org.roles.by', { name: role.version_by_name }) : '',
            archived ? t('org.roles.archivedTag') : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      {asking === 'archive' || asking === 'restore' ? (
        <div role="group" className="flex flex-wrap items-center gap-2">
          <span className="text-md text-text-strong">
            {t(asking === 'archive' ? 'org.roles.archive.ask' : 'org.roles.restore.ask')}
          </span>
          <Button
            variant={asking === 'archive' ? 'danger' : 'primary'}
            busy={busy === 'archive'}
            busyLabel={t('common.loading')}
            onClick={() => onArchive(asking === 'restore')}
          >
            {t(asking === 'archive' ? 'org.roles.archive' : 'org.roles.restore')}
          </Button>
          <Button onClick={() => onAsk(null)}>{t('common.cancel')}</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {!role.product_role ? (
            <Button
              data-design-id="PG-ORG-01-T1:b-edit"
              variant="primary"
              disabled={!canEdit || busy !== null}
              title={editReason ?? undefined}
              onClick={onEdit}
            >
              {t('org.roles.edit')}
            </Button>
          ) : null}
          <Button
            data-design-id="PG-ORG-01-T1:b-copy"
            disabled={
              !canWrite ||
              busy !== null ||
              (role.role_class === '승인 전용' && !canEdit && !role.product_role)
            }
            onClick={onCopy}
          >
            {t('org.roles.copy')}
          </Button>
          {!role.product_role && !archived ? (
            <Button
              data-design-id="PG-ORG-01-T1:b-arch"
              disabled={!canWrite || holders > 0 || busy !== null}
              title={holders > 0 ? t('org.roles.archive.held', { count: holders }) : undefined}
              onClick={() => onAsk('archive')}
            >
              {t('org.roles.archive')}
            </Button>
          ) : null}
          {archived ? (
            <Button
              data-design-id="PG-ORG-01-T1:b-restore"
              disabled={!canWrite || busy !== null}
              onClick={() => onAsk('restore')}
            >
              {t('org.roles.restore')}
            </Button>
          ) : null}
        </div>
      )}
      {editReason && !role.product_role ? (
        <p className="text-md text-text-muted">{editReason}</p>
      ) : null}
      {role.product_role ? (
        <p className="text-md text-text-muted">{t('org.roles.edit.product')}</p>
      ) : null}
      {!role.product_role && holders > 0 ? (
        <p className="text-md text-text-muted">{t('org.roles.archive.held', { count: holders })}</p>
      ) : null}
      {!archived && role.role_class !== '주인' ? (
        <div className="flex flex-wrap items-end gap-2">
          <div data-design-id="PG-ORG-01-T1:f-acct">
            <SelectField
              label={t('org.roles.giveTo')}
              value={giveTo}
              onChange={(event) => onGiveTo(event.target.value)}
            >
              <option value="">{t('org.roles.giveTo.pick')}</option>
              {givers.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.member_name ?? account.display}
                </option>
              ))}
            </SelectField>
          </div>
          <Button data-design-id="PG-ORG-01-T1:b-give" disabled={!giveTo} onClick={onGive}>
            {t('org.roles.give')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Confirm({
  preview,
  byId,
  busy,
  onSave,
}: {
  preview: RolePreview;
  byId: ReadonlyMap<string, ActionItem>;
  busy: boolean;
  onSave: () => void;
}) {
  const name = (id: string) => byId.get(id)?.name ?? id;
  const summary = preview.summary;
  const overflow = summary?.overflow_count ?? 0;
  const items = preview.items ?? [];
  return (
    <section
      aria-label={t('org.roles.confirm')}
      className="flex flex-col gap-3 rounded-card border border-brand-primary bg-surface-raised p-4"
    >
      <h3 className="text-lg font-bold text-text-strong">{t('org.roles.confirm')}</h3>
      {preview.self_widen && preview.self_widen !== '없음' ? (
        <p data-design-id="PG-ORG-01-T1:n-self" className="font-semibold text-tone-warning-fg">
          {t('org.roles.self')}
        </p>
      ) : null}
      <p data-design-id="PG-ORG-01-T1:n-impact" className="text-md text-text-strong">
        {summary && summary.grant_count > 0
          ? t('org.roles.impact', {
              holders: summary.account_count,
              gain: summary.gaining_accounts,
              lose: summary.losing_accounts,
              over: overflow,
            })
          : t('org.roles.impact.none')}
        {preview.org_wide_content ? ` ${t('org.roles.impact.orgWide')}` : ''}
      </p>
      {(preview.sensitive_widen ?? []).length > 0 ? (
        <p data-design-id="PG-ORG-01-T1:n-sens" className="text-md text-text-strong">
          {t('org.roles.sensitive', {
            names: (preview.sensitive_widen ?? []).map(name).join(', '),
          })}
        </p>
      ) : null}
      {overflow > 0 ? (
        <div data-design-id="PG-ORG-01-T1:t-over" className="flex flex-col gap-1">
          <p role="alert" className="text-tone-danger-fg">
            {t('org.roles.overflow', { count: overflow })}
          </p>
          <ul className="flex flex-col gap-1 text-md">
            {(preview.overflow_items ?? []).map((item) => (
              <li key={item.grant_id} className="break-words">
                {item.account_display} · {item.project_name ?? item.scope_kind} — {item.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {items.length > 0 ? (
        <details data-design-id="PG-ORG-01-T1:t-impact">
          <summary className="cursor-pointer text-md font-semibold text-text-strong">
            {t('org.roles.people', { count: preview.total ?? items.length })}
          </summary>
          <ul className="mt-2 flex flex-col gap-2 text-md">
            {items.map((item) => (
              <li key={`${item.account_id}:${item.project_id ?? ''}`} className="break-words">
                <span className="font-semibold text-text-strong">{item.account_display}</span>
                {' · '}
                {item.project_name ?? item.scope_kind}
                {item.gained.length > 0 ? (
                  <span className="block text-tone-success-fg">
                    {t('org.roles.gain', { names: item.gained.map(name).join(', ') })}
                  </span>
                ) : null}
                {item.lost.length > 0 ? (
                  <span className="block text-tone-danger-fg">
                    {t('org.roles.lose', { names: item.lost.map(name).join(', ') })}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <div className="flex justify-end">
        <Button
          data-design-id="PG-ORG-01-T1:b-save"
          variant="primary"
          disabled={overflow > 0}
          busy={busy}
          busyLabel={t('common.loading')}
          onClick={onSave}
        >
          {t('org.roles.save')}
        </Button>
      </div>
    </section>
  );
}

function Compare({
  roles,
  actions,
  onPick,
}: {
  roles: readonly RoleRow[];
  actions: readonly ActionItem[];
  onPick: (roleId: string) => void;
}) {
  // 조직 역할의 「남에게 줄 수 있음」 묶음은 모든 세부 권한을 담는다 — 견주기는 그 묶음 차례를 쓴다
  const groups = groupsFor(actions, '조직', 'any');
  return (
    <div data-design-id="PG-ORG-01-T1:d-mx" className="overflow-x-auto">
      <table className="w-full border-collapse text-md">
        <caption className="sr-only">{t('org.roles.view.compare')}</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 bg-surface-bg p-2 text-left text-text-strong">
              {t('org.roles.col.action')}
            </th>
            {roles.map((role) => (
              <th key={role.id} scope="col" className="min-w-24 p-2 text-left align-bottom">
                <button
                  type="button"
                  className="break-words text-left font-semibold text-text-link underline-offset-2 hover:underline"
                  onClick={() => onPick(role.id)}
                >
                  {role.name}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <GroupRows key={group.name} name={group.name} actions={group.actions} roles={roles} />
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-md text-text-muted">{t('org.roles.legend')}</p>
    </div>
  );
}

function GroupRows({
  name,
  actions,
  roles,
}: {
  name: string;
  actions: readonly ActionItem[];
  roles: readonly RoleRow[];
}) {
  return (
    <>
      <tr>
        <th
          scope="rowgroup"
          colSpan={roles.length + 1}
          className="bg-table-header-bg p-2 text-left text-text-strong"
        >
          {name}
        </th>
      </tr>
      {actions.map((action) => (
        <tr key={action.id} className="border-b border-surface-border">
          <th
            scope="row"
            className="sticky left-0 bg-surface-bg p-2 text-left font-normal text-text-default"
          >
            <span className="break-words">{action.name}</span>
          </th>
          {roles.map((role) => {
            const can = role.actions.some((item) => item.action_id === action.id);
            const give = (role.grantable_actions ?? []).includes(action.id);
            return (
              <td key={role.id} className="p-2 text-center">
                <span
                  aria-label={
                    [
                      can ? t('org.roles.col.allowed') : '',
                      give ? t('org.roles.col.grantable') : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || t('org.roles.cell.none')
                  }
                >
                  {can ? (action.condition ? '◐' : '●') : ''}
                  {give ? '◆' : ''}
                  {!can && !give ? '–' : ''}
                </span>
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
