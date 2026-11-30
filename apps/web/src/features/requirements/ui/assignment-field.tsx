import { useQ } from '../../../shared/api/queries.generated';

import { useRef, useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField } from '../../../shared/ui/base/field';
import { saveAssignment, useAssignment, useAssignmentRefresh } from '../api/assignment';

/** 프로젝트 구성원 — 구성원 ID → 이름(역할마다 여러 줄이 와도 하나) */
function useMembers(projectId: string) {
  const members = useQ('Q-0019-19', { path: { project_id: projectId } }, { retry: false });
  const names = new Map<string, string>();
  for (const row of members.data?.items ?? [])
    if (row.mem_id && !names.has(row.mem_id)) names.set(row.mem_id, row.member_name ?? '');
  return { names, isError: members.isError, refetch: members.refetch };
}

/**
 * 담당 — 직접 담당이 없으면 기능 영역의 담당을 물려받아 흐리게 보인다.
 * 담당을 정하는 권한(P-ASSIGN)이 있을 때만 고친다. 담당은 권한을 주지 않는다.
 */
export function AssignmentField({ projectId, recordId }: { projectId: string; recordId: string }) {
  const assignment = useAssignment(recordId);
  const permissions = useProjectPermissions(projectId);
  const members = useMembers(projectId);
  const refresh = useAssignmentRefresh(recordId);
  const canAssign = permissions.data?.actions.includes('P-ASSIGN') === true;
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const key = useRef<string | null>(null);
  const name = (memberId: string) =>
    members.names.get(memberId) || t('assign.member', { id: memberId.slice(0, 8) });

  if (assignment.isError && !assignment.data)
    return (
      <span className="flex items-center gap-2">
        {t('assign.label')}: {t('assign.loadFailed')}
        <Button onClick={() => void assignment.refetch()}>{t('common.retry')}</Button>
      </span>
    );
  if (!assignment.data) return <span>{t('assign.label')}: …</span>;
  const direct = assignment.data.direct_assignment;
  const shown = assignment.data.shown_assignee;
  const save = (memberId: string | null) => {
    setBusy(true);
    setNote(null);
    key.current ??= crypto.randomUUID();
    saveAssignment(recordId, memberId, direct?.id ?? null, key.current)
      .then(() => {
        key.current = null;
        setEditing(false);
        setNote({ ok: true, text: t(memberId ? 'assign.saved' : 'assign.cleared') });
        void refresh();
      })
      .catch((error: unknown) => {
        if (error instanceof HttpError && error.status !== 0) key.current = null;
        const shape = error instanceof HttpError ? problemShape(error) : null;
        if (shape === 'stale-version') void assignment.refetch();
        setNote({
          ok: false,
          text:
            shape === 'stale-version'
              ? t('assign.stale')
              : shape === 'action-blocked'
                ? t('assign.forbidden')
                : t('assign.failed'),
        });
      })
      .finally(() => setBusy(false));
  };
  return (
    <span className="flex flex-wrap items-center gap-2" data-field-id="owner">
      <span>
        {t('assign.label')}:{' '}
        {shown ? (
          <span className={shown.inherited ? 'text-text-subtle' : undefined}>
            {name(shown.member_id)}
            {shown.inherited ? ' · ' + t('assign.inherited') : ''}
          </span>
        ) : direct ? (
          <span className="text-tone-warning-fg">{t('assign.reassign')}</span>
        ) : (
          t('assign.none')
        )}
      </span>
      {canAssign && !editing ? (
        <Button
          onClick={() => {
            setPicked(direct?.member_id ?? '');
            setEditing(true);
          }}
        >
          {t('assign.edit')}
        </Button>
      ) : null}
      {!canAssign && permissions.data ? (
        <span className="text-md text-text-muted">{t('assign.blocked')}</span>
      ) : null}
      {editing ? (
        <span role="group" aria-label={t('assign.edit')} className="flex items-end gap-2">
          <SelectField
            label={t('assign.pick')}
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="">{t('assign.pick.none')}</option>
            {[...members.names.keys()].map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
          </SelectField>
          <Button
            variant="primary"
            busy={busy}
            disabled={(picked || null) === (direct?.member_id ?? null)}
            onClick={() => save(picked || null)}
          >
            {t('req.edit.save')}
          </Button>
          <Button disabled={busy} onClick={() => setEditing(false)}>
            {t('common.cancel')}
          </Button>
        </span>
      ) : null}
      {note ? (
        <span
          role={note.ok ? 'status' : 'alert'}
          className={note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
          {note.text}
        </span>
      ) : null}
    </span>
  );
}
