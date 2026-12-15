import { useQ } from '../../../../shared/api/queries.generated';

import { useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';

import { applyFormErrors } from '../../../../shared/api/form-errors';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../../shared/ui/base/field';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../../shared/ui/icon/icon';
import { saveMember } from '../api/members';
import { joinTeam, leaveTeam } from '../api/teams';
import { localPhone, validMemberEmail, validMemberName, validPhone } from '../model/accounts';
import type { AccountDetail } from '../model/grants';
import { keepsRequestKey, serverReason, type Permission } from './server-reason';
import { formatDay } from '../../../../shared/lib/when';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

type Membership = AccountDetail['team_memberships'][number];

export function day(value: string | undefined): string {
  return value ? formatDay(value) : t('org.info.none');
}

/** 휴대폰 번호는 가운데를 가려 보인다 — 앞 셋과 끝 넷만(국제 형식이면 화면에 적는 숫자로 바꿔서) */
export function maskPhone(phone: string): string {
  const digits = localPhone(phone);
  if (digits.length <= 7) {
    return '*'.repeat(digits.length);
  }
  return digits.slice(0, 3) + '*'.repeat(digits.length - 7) + digits.slice(-4);
}

/** 이름 · 값 한 줄 */
export function Item({
  name,
  children,
  designId,
}: {
  name: string;
  children: ReactNode;
  /** 화면 설계 항목 ID */
  designId?: string;
}) {
  return (
    <div className="grid gap-1 tablet:grid-cols-4" data-design-id={designId}>
      <dt className="text-md font-semibold text-text-muted">{name}</dt>
      <dd className="text-text-strong tablet:col-span-3">{children}</dd>
    </div>
  );
}

type Notice = { tone: 'ok' | 'bad'; text: string } | null;

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) {
    return null;
  }
  return notice.tone === 'ok' ? (
    <p role="status" className="text-tone-success-fg">
      {notice.text}
    </p>
  ) : (
    <p role="alert" className="flex items-center gap-2 text-tone-danger-fg">
      <Icon name="alert" size="sm" />
      {notice.text}
    </p>
  );
}

interface MemberForm {
  name: string;
  email: string;
  phone: string;
}

/**
 * 구성원 — 이름 · 이메일 · 휴대폰. 같은 자리 편집: [편집]을 누르면 읽던 칸이 그 자리에서 입력 칸이 된다.
 * 이메일을 바꾸면 서버가 인증 상태를 미인증으로 되돌린다 — 편집 중에 미리 알린다.
 */
function MemberSection({
  account,
  canWrite,
  onChanged,
}: {
  account: AccountDetail;
  canWrite: Permission;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const requestKey = useRef<string | null>(null);
  const saved: MemberForm = {
    name: account.member_name ?? '',
    email: account.email ?? '',
    phone: localPhone(account.phone),
  };
  const form = useForm<MemberForm>({ mode: 'onBlur', defaultValues: saved });
  const errors = form.formState.errors;
  const busy = form.formState.isSubmitting;
  useEditGuard(editing && form.formState.isDirty);
  // 소유자 계정에 이은 구성원의 이메일은 여기서 바꾸지 않는다(서버도 거부) — 읽기 칸과 까닭
  const ownerEmail = account.kind === '소유자';
  const emailChanged = form.watch('email').trim().toLowerCase() !== saved.email.toLowerCase();
  const blocked =
    canWrite === false
      ? t('org.member.blocked')
      : canWrite === null
        ? t('org.member.unknown')
        : null;

  const close = () => {
    form.reset(saved);
    setAsking(false);
    setEditing(false);
  };

  const onSave = form.handleSubmit(async (values) => {
    if (!account.member_id) {
      return;
    }
    setNotice(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await saveMember(account.member_id, values, requestKey.current);
      requestKey.current = null;
      await onChanged();
      setEditing(false);
      setNotice({ tone: 'ok', text: t('org.member.done') });
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      applyFormErrors(error, form.setError, {
        '/name': 'name',
        '/email': 'email',
        '/phone': 'phone',
      });
      setNotice({ tone: 'bad', text: serverReason(error, t('org.member.failed')) });
    }
  });

  return (
    <section
      aria-label={t('org.member.title')}
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold text-text-strong">{t('org.member.title')}</h2>
        {!editing ? (
          <div className="ml-auto flex items-center gap-3">
            {blocked ? (
              <span id="member-blocked" className="text-md text-text-muted">
                {blocked}
              </span>
            ) : null}
            <Button
              disabled={canWrite !== true}
              aria-describedby={blocked ? 'member-blocked' : undefined}
              onClick={() => {
                setNotice(null);
                form.reset(saved);
                setEditing(true);
              }}
            >
              {t('org.member.edit')}
            </Button>
          </div>
        ) : null}
      </div>
      <NoticeLine notice={notice} />
      {editing ? (
        <form
          noValidate
          aria-label={t('org.member.form')}
          onSubmit={(event) => void onSave(event)}
          className="flex flex-col gap-3"
        >
          <TextField
            data-design-id="PG-ORG-02-T1:f-name"
            label={t('org.info.name')}
            autoComplete="off"
            maxLength={100}
            disabled={busy}
            error={errors.name?.message}
            {...form.register('name', {
              validate: (value) => validMemberName(value) || t('org.issue.name.required'),
            })}
          />
          <TextField
            data-design-id="PG-ORG-02-T1:f-email"
            label={t('org.info.email')}
            type="email"
            inputMode="email"
            autoComplete="off"
            maxLength={254}
            disabled={busy}
            readOnly={ownerEmail}
            hint={
              ownerEmail
                ? t('org.member.email.owner')
                : emailChanged && account.email_state === '인증됨'
                  ? t('org.member.email.reverify')
                  : t('org.member.email.hint')
            }
            error={errors.email?.message}
            {...form.register('email', {
              validate: (value) => validMemberEmail(value) || t('org.issue.email.invalid'),
            })}
          />
          <TextField
            data-design-id="PG-ORG-02-T1:f-phone"
            label={t('org.info.phone')}
            optional
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            disabled={busy}
            hint={t('org.member.phone.hint')}
            error={errors.phone?.message}
            {...form.register('phone', {
              validate: (value) => validPhone(value) || t('org.issue.phone.invalid'),
            })}
          />
          <div className="flex flex-wrap justify-end gap-2">
            {asking ? (
              <div
                role="group"
                aria-label={t('common.discardAsk')}
                className="flex items-center gap-2"
              >
                <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
                <Button variant="danger" onClick={close}>
                  {t('common.discard')}
                </Button>
                <Button onClick={() => setAsking(false)}>{t('common.keepEditing')}</Button>
              </div>
            ) : (
              <>
                <Button
                  disabled={busy}
                  onClick={() => (form.formState.isDirty ? setAsking(true) : close())}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  data-design-id="PG-ORG-02-T1:b-save"
                  type="submit"
                  variant="primary"
                  busy={busy}
                  busyLabel={t('org.issue.busy')}
                >
                  {t('org.member.save')}
                </Button>
              </>
            )}
          </div>
        </form>
      ) : (
        <dl className="flex flex-col gap-3">
          <Item name={t('org.info.name')}>{account.member_name ?? t('org.info.none')}</Item>
          <Item name={t('org.info.email')}>{account.email ?? t('org.info.none')}</Item>
          <Item name={t('org.info.phone')}>
            {account.phone ? maskPhone(account.phone) : t('org.info.none')}
          </Item>
          <Item name={t('org.info.emailSource')} designId="PG-ORG-02-T1:v-email">
            {account.email_state === '인증됨'
              ? t('org.info.verified', { at: day(account.email_verified_at) })
              : t('org.info.unverified')}
          </Item>
        </dl>
      )}
    </section>
  );
}

/** 팀 소속 — 지금 들어 있는 팀. 넣고 빼면 소속 줄이 넣은 때 · 뺀 때와 함께 이력으로 남는다 */
function TeamsSection({
  account,
  canWrite,
  onChanged,
}: {
  account: AccountDetail;
  canWrite: Permission;
  onChanged: () => Promise<void>;
}) {
  // 넣을 팀 고르기 — 한 번에 읽는 상한(100) 안의 팀
  const teams = useQ('Q-0019-16', { query: { page: 1, size: 100, sort: 'name' } });
  const [teamId, setTeamId] = useState('');
  const [pickError, setPickError] = useState<string | undefined>();
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const requestKey = useRef<string | null>(null);
  const current = (account.team_memberships ?? []).filter((membership) => !membership.left_at);
  const joined = new Set(current.map((membership) => membership.team_id));
  const byId = new Map((teams.data?.items ?? []).map((team) => [team.id, team]));
  const choices = (teams.data?.items ?? []).filter(
    (team) => !team.archived_at && !joined.has(team.id),
  );
  const blocked =
    canWrite === false ? t('org.team.blocked') : canWrite === null ? t('org.team.unknown') : null;

  const run = async (work: (key: string) => Promise<void>, done: string, failed: string) => {
    setBusy(true);
    setNotice(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      await work(requestKey.current);
      requestKey.current = null;
      await onChanged();
      setNotice({ tone: 'ok', text: done });
      return true;
    } catch (error) {
      if (!keepsRequestKey(error)) {
        requestKey.current = null;
      }
      setNotice({ tone: 'bad', text: serverReason(error, failed) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onJoin = async () => {
    if (!teamId) {
      setPickError(t('org.member.team.required'));
      return;
    }
    const memberId = account.member_id;
    if (!memberId) {
      return;
    }
    if (
      await run(
        (key) => joinTeam(teamId, memberId, key),
        t('org.member.team.joined'),
        t('org.member.team.joinFailed'),
      )
    ) {
      setTeamId('');
    }
  };

  const onLeave = async (membership: Membership) => {
    if (
      await run(
        (key) => leaveTeam(membership.id, key),
        t('org.member.team.left'),
        t('org.member.team.leaveFailed'),
      )
    ) {
      setAsking(null);
    }
  };

  return (
    <section
      aria-label={t('org.info.teams')}
      data-design-id="PG-ORG-02-T1:t-teams"
      className="flex flex-col gap-2"
    >
      <h2 className="text-lg font-bold text-text-strong">{t('org.info.teams')}</h2>
      <NoticeLine notice={notice} />
      <DataTable
        label={t('org.info.teamsTable')}
        columns={[
          {
            key: 'team',
            header: t('org.info.team'),
            cell: (membership) => membership.team_name ?? t('org.info.none'),
          },
          {
            key: 'parent',
            header: t('org.team.col.parent'),
            cell: (membership) => {
              const parent = byId.get(byId.get(membership.team_id)?.parent_id ?? '');
              return parent ? parent.name : <span className="text-text-muted">—</span>;
            },
          },
          {
            key: 'joined',
            header: t('org.info.joined'),
            cell: (membership) => day(membership.joined_at),
          },
          {
            key: 'actions',
            header: t('org.users.col.actions'),
            cell: (membership) =>
              asking === membership.id ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-md text-text-strong">{t('org.member.team.leaveAsk')}</span>
                  <Button
                    variant="danger"
                    busy={busy}
                    busyLabel={t('org.issue.busy')}
                    onClick={() => void onLeave(membership)}
                  >
                    {t('org.member.team.leave')}
                  </Button>
                  <Button disabled={busy} onClick={() => setAsking(null)}>
                    {t('common.cancel')}
                  </Button>
                </span>
              ) : (
                <Button
                  variant="text"
                  disabled={canWrite !== true || busy}
                  aria-describedby={blocked ? 'team-member-blocked' : undefined}
                  aria-label={t('org.member.team.leaveOf', { name: membership.team_name ?? '' })}
                  onClick={() => {
                    setNotice(null);
                    setAsking(membership.id);
                  }}
                >
                  {t('org.member.team.leave')}
                </Button>
              ),
          },
        ]}
        rows={current}
        rowKey={(membership) => membership.id}
        emptyText={t('org.info.teamsEmpty')}
      />
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          data-design-id="PG-ORG-02-T1:f-team"
          label={t('org.member.team.pick')}
          value={teamId}
          disabled={canWrite !== true || busy}
          error={pickError}
          onChange={(event) => {
            setTeamId(event.target.value);
            setPickError(undefined);
          }}
        >
          <option value="">
            {teams.isError
              ? t('org.member.team.loadFailed')
              : choices.length === 0 && teams.data
                ? t('org.member.team.noChoice')
                : t('org.member.team.choose')}
          </option>
          {choices.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </SelectField>
        <Button
          data-design-id="PG-ORG-02-T1:b-add"
          disabled={canWrite !== true}
          busy={busy && asking === null}
          busyLabel={t('org.issue.busy')}
          aria-describedby={blocked ? 'team-member-blocked' : undefined}
          onClick={() => void onJoin()}
        >
          {t('org.member.team.join')}
        </Button>
        {blocked ? (
          <span id="team-member-blocked" className="text-md text-text-muted">
            {blocked}
          </span>
        ) : null}
      </div>
    </section>
  );
}

/** 사용자 정보 — 구성원 이름 · 이메일 · 휴대폰과 팀 소속 */
export function MemberInfoTab({
  account,
  canMember,
  canTeam,
  onChanged,
}: {
  account: AccountDetail;
  canMember: Permission;
  canTeam: Permission;
  onChanged: () => Promise<void>;
}) {
  if (!account.linked || !account.member_id) {
    return <p className="py-8 text-center text-text-muted">{t('org.info.noMember')}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <MemberSection account={account} canWrite={canMember} onChanged={onChanged} />
      <TeamsSection account={account} canWrite={canTeam} onChanged={onChanged} />
    </div>
  );
}
