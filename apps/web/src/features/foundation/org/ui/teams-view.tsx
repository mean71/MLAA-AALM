import { useQ } from '../../../../shared/api/queries.generated';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { applyFormErrors } from '../../../../shared/api/form-errors';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../../shared/ui/base/field';
import { DataTable, type Column } from '../../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../../shared/ui/icon/icon';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { archiveTeam, saveTeam } from '../api/teams';
import { parentChoices, teamLines, validTeamName, type Team, type TeamLine } from '../model/teams';
import { keepsRequestKey, serverReason, type Permission } from './server-reason';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

const PAGE_SIZES = [25, 50, 100] as const;
type PageSize = (typeof PAGE_SIZES)[number];
/** 상위 팀 아래 들여쓰기 — 깊이마다 한 칸(간격 토큰), 넷 아래는 넷과 같게 */
const INDENT = ['', 'pl-5', 'pl-10', 'pl-15', 'pl-20'] as const;

interface TeamForm {
  name: string;
  parentId: string;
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
 * 팀 카드 — 새 팀은 표 맨 위에, 편집은 그 줄 바로 아래에 펼친다. 이름과 상위 팀을 적는다.
 * 저장하지 못하면 까닭을 그 자리에 보이고 적은 값은 그대로 둔다.
 */
function TeamCard({
  team,
  teams,
  onClose,
  onSaved,
}: {
  team?: Team;
  teams: readonly Team[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const form = useForm<TeamForm>({
    mode: 'onBlur',
    defaultValues: { name: team?.name ?? '', parentId: team?.parent_id ?? '' },
  });
  const errors = form.formState.errors;
  const guard = useEditGuard(form.formState.isDirty);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const title = team ? t('org.team.edit.title', { name: team.name }) : t('org.team.add');
  const choices = parentChoices(teams, team?.id ?? null);

  const onSave = form.handleSubmit(async (values) => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await saveTeam(values, requestKey.current, team?.id);
      requestKey.current = null;
      guard.release();
      await onSaved();
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      applyFormErrors(error, form.setError, { '/name': 'name', '/parent_id': 'parentId' });
      setFailure(serverReason(error, t('org.team.failed')));
    } finally {
      setBusy(false);
    }
  });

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
      <form
        noValidate
        onSubmit={(event) => void onSave(event)}
        className="grid gap-3 tablet:grid-cols-2"
      >
        <TextField
          label={t('org.team.name')}
          autoComplete="off"
          maxLength={100}
          disabled={busy}
          error={errors.name?.message}
          {...form.register('name', {
            validate: (value) => validTeamName(value) || t('org.team.name.required'),
          })}
        />
        <SelectField
          label={t('org.team.parent')}
          optional
          disabled={busy}
          error={errors.parentId?.message}
          {...form.register('parentId')}
        >
          <option value="">{t('org.team.parent.none')}</option>
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.name}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap justify-end gap-2 tablet:col-span-2">
          {asking ? (
            <DiscardAsk onDiscard={onClose} onKeep={() => setAsking(false)} />
          ) : (
            <>
              <Button
                disabled={busy}
                onClick={() => (form.formState.isDirty ? setAsking(true) : onClose())}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" busy={busy} busyLabel={t('org.issue.busy')}>
                {t('org.team.save')}
              </Button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}

/** 팀 보관 — 그 줄 아래에서 한 번 묻고 보관한다. 실패하면 까닭을 그 자리에 보인다 */
function ArchiveAsk({
  team,
  onClose,
  onArchived,
}: {
  team: Team;
  onClose: () => void;
  onArchived: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const archive = async () => {
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await archiveTeam(team.id, requestKey.current);
      requestKey.current = null;
      await onArchived();
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      setFailure(serverReason(error, t('org.team.archive.failed')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {failure ? (
        <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
          <Icon name="alert" size="sm" />
          {failure}
        </p>
      ) : null}
      <div
        role="group"
        aria-label={t('org.team.archive.ask', { name: team.name })}
        className="flex flex-wrap items-center gap-2"
      >
        <span className="text-md text-text-strong">
          {t('org.team.archive.ask', { name: team.name })}
        </span>
        <Button
          variant="danger"
          busy={busy}
          busyLabel={t('org.issue.busy')}
          onClick={() => void archive()}
        >
          {t('org.team.archive')}
        </Button>
        <Button disabled={busy} onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

/** 보관을 막는 까닭 — 지금 구성원이 있거나 보관하지 않은 하위 팀이 있으면 */
function archiveWhy(line: TeamLine): string | null {
  if (line.members > 0) {
    return t('org.team.archive.hasMembers');
  }
  if (line.children > 0) {
    return t('org.team.archive.hasChildren');
  }
  return null;
}

/**
 * 팀 보기 — 팀마다 한 줄, 상위 팀이 있으면 그 아래에 들여 쓴다. 팀 더하기 · 편집은 표 안에서 카드로 한다.
 * 보관은 지금 구성원과 하위 팀이 없는 팀만 — 그 줄 아래에서 한 번 묻는다. 있으면 단추를 끄고 까닭을 보인다.
 */
export function TeamsView({
  canWrite,
  onChanged,
}: {
  /** 팀 쓰기 권한 — 모르면 null */
  canWrite: Permission;
  onChanged: () => Promise<void>;
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(50);
  const teams = useQ('Q-0019-16', { query: { page, size, sort: 'name' } });
  const [card, setCard] = useState<'new' | string | null>(null);
  // 보관을 묻는 팀
  const [archiving, setArchiving] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const items = teams.data?.items;
  const blocked =
    canWrite === false ? t('org.team.blocked') : canWrite === null ? t('org.team.unknown') : null;

  const saved = async () => {
    await onChanged();
    setCard(null);
    setNotice(t('org.team.done'));
  };
  const archived = async () => {
    await onChanged();
    setArchiving(null);
    setNotice(t('org.team.archive.done'));
  };
  const busyRow = card !== null || archiving !== null;

  const columns: ReadonlyArray<Column<TeamLine>> = [
    {
      key: 'name',
      header: t('org.team.col.name'),
      cell: (line) => (
        <span className={'font-semibold text-text-strong ' + INDENT[Math.min(line.depth, 4)]}>
          {line.depth > 0 ? <span aria-hidden="true">└ </span> : null}
          {line.team.name}
        </span>
      ),
    },
    {
      key: 'parent',
      header: t('org.team.col.parent'),
      cell: (line) => line.parentName ?? <span className="text-text-muted">—</span>,
    },
    { key: 'members', header: t('org.team.col.members'), cell: (line) => line.members },
    {
      key: 'actions',
      header: t('org.users.col.actions'),
      cell: (line) => (
        <span className="flex flex-wrap items-center gap-1">
          <Button
            variant="text"
            disabled={canWrite !== true || busyRow}
            aria-label={t('org.team.edit.of', { name: line.team.name })}
            aria-describedby={blocked ? 'team-blocked' : undefined}
            onClick={() => {
              setNotice(null);
              setCard(line.team.id);
            }}
          >
            {t('org.team.edit')}
          </Button>
          <Button
            variant="text"
            disabled={canWrite !== true || busyRow || archiveWhy(line) !== null}
            aria-label={t('org.team.archive.of', { name: line.team.name })}
            aria-describedby={
              archiveWhy(line) !== null
                ? 'team-archive-why-' + line.team.id
                : blocked
                  ? 'team-blocked'
                  : undefined
            }
            onClick={() => {
              setNotice(null);
              setArchiving(line.team.id);
            }}
          >
            {t('org.team.archive')}
          </Button>
          {archiveWhy(line) !== null ? (
            <span id={'team-archive-why-' + line.team.id} className="text-md text-text-muted">
              {archiveWhy(line)}
            </span>
          ) : null}
        </span>
      ),
    },
  ];

  if (teams.isError && !teams.data) {
    return (
      <ErrorState
        error={teams.error}
        title={t('org.team.error')}
        onRetry={() => void teams.refetch()}
        retrying={teams.isFetching}
      />
    );
  }

  return (
    <section aria-label={t('org.users.view.teams')} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-3">
        {blocked ? (
          <span id="team-blocked" className="text-md text-text-muted">
            {blocked}
          </span>
        ) : null}
        <Button
          disabled={canWrite !== true || busyRow}
          aria-describedby={blocked ? 'team-blocked' : undefined}
          onClick={() => {
            setNotice(null);
            setCard('new');
          }}
        >
          {t('org.team.add')}
        </Button>
      </div>
      {notice ? (
        <p role="status" className="text-tone-success-fg">
          {notice}
        </p>
      ) : null}
      {card === 'new' && items ? (
        <TeamCard teams={items} onClose={() => setCard(null)} onSaved={saved} />
      ) : null}
      <DataTable
        label={t('org.team.table')}
        columns={columns}
        rows={items ? teamLines(items) : undefined}
        rowKey={(line) => line.team.id}
        emptyText={t('org.team.empty')}
        expandedRow={(line) =>
          card === line.team.id && items ? (
            <TeamCard
              key={line.team.id}
              team={line.team}
              teams={items}
              onClose={() => setCard(null)}
              onSaved={saved}
            />
          ) : archiving === line.team.id ? (
            <ArchiveAsk
              key={line.team.id}
              team={line.team}
              onClose={() => setArchiving(null)}
              onArchived={archived}
            />
          ) : null
        }
        paging={
          teams.data
            ? {
                page,
                size,
                total: teams.data.total,
                onPage: (next) => {
                  setCard(null);
                  setArchiving(null);
                  setPage(next);
                },
                sizes: PAGE_SIZES,
                onSize: (next) => {
                  setCard(null);
                  setArchiving(null);
                  setSize(PAGE_SIZES.find((item) => item === next) ?? 50);
                  setPage(1);
                },
              }
            : undefined
        }
      />
    </section>
  );
}
