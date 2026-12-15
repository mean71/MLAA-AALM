import { useRef, useState } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { useQ } from '../../../../shared/api/queries.generated';
import { useOrgPermissions } from '../../../../shared/api/use-org-permissions';
import { t, type MessageKey } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField, TextareaField } from '../../../../shared/ui/base/field';
import { StatusBadge, type StatusTone } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, StatePanel, errorMessage } from '../../../../shared/ui/state/state-panel';
import { formatWhen } from '../../../../shared/lib/when';
import {
  changeControls,
  needsPasskey,
  useControlRefresh,
  type ControlChange,
} from '../api/service-controls';
import {
  CONTROLS,
  GATE_VALUES,
  count,
  isCount,
  raises,
  type ControlId,
  type GateValue,
  type ServiceControls,
} from '../model/gate';
import { InvitationsSection } from './invitations-section';
import { LegalDocumentsSection } from './legal-documents-section';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

type Section = 'door' | 'invitations' | 'documents';

const DOOR_TONE: Record<string, StatusTone> = {
  열림: 'success',
  초대만: 'warning',
  닫힘: 'neutral',
};

/** 마지막 바꿈 표의 한 쪽 줄 수 — 서버가 주는 최근 줄을 화면에서 나눠 보인다 */
const HISTORY_PAGE = 10;

/** 서버가 준 까닭 — 문제 응답의 자세한 글(없으면 제목), 연결 끊김 · 잦음은 공통 안내 */
function reasonOf(error: unknown): string {
  if (error instanceof HttpError) {
    const shape = problemShape(error);
    if (shape !== 'disconnected' && shape !== 'rate-limited' && error.status < 500) {
      return error.detail ?? error.title;
    }
  }
  return errorMessage(error);
}

/** 탭마다 그 탭을 볼 수 있는 행위 — 받은 행위의 탭만 보인다 */
const SECTIONS: readonly { id: Section; action: string; label: MessageKey }[] = [
  { id: 'door', action: 'P-OP-SERVICE-CONTROL', label: 'ops.gate.tab.door' },
  { id: 'invitations', action: 'P-OP-INVITE', label: 'ops.gate.tab.invitations' },
  { id: 'documents', action: 'P-OP-LEGAL-DOC', label: 'ops.gate.tab.documents' },
];

/**
 * 운영 제어 · 가입 초대 — 가입 문 · 운영 제어, 가입 초대, 고지 문서 탭. 탭마다 그 탭의 행위로 판정해 받은 탭만 보인다
 * (한 탭의 조회가 막혀도 다른 탭은 쓴다). 낮추는 바꿈은 지금 로그인으로 바로, 올리는 바꿈(열기 포함)은 본인 패스키로 다시 확인한다.
 */
export function SignupGatePage() {
  const permissions = useOrgPermissions();
  const [picked, setPicked] = useState<Section | null>(null);

  let body;
  if (permissions.isError) {
    body = (
      <ErrorState
        error={permissions.error}
        title={t('ops.gate.loadError')}
        onRetry={() => void permissions.refetch()}
        retrying={permissions.isFetching}
      />
    );
  } else if (!permissions.data) {
    body = (
      <p role="status" className="text-lg text-text-muted">
        {t('ops.gate.loading')}
      </p>
    );
  } else {
    const actions = permissions.data.actions;
    const allowed = SECTIONS.filter((s) => actions.includes(s.action));
    const section = allowed.find((s) => s.id === picked)?.id ?? allowed[0]?.id;
    body =
      section === undefined ? (
        <StatePanel
          role="alert"
          title={t('page.opsControls.title')}
          message={t('ops.gate.forbidden')}
        />
      ) : (
        <div data-design-id="PG-ADM-01:sec">
          <Tabs
            label={t('ops.gate.tabs')}
            value={section}
            onChange={setPicked}
            items={allowed.map((s) => ({ id: s.id, label: t(s.label) }))}
          >
            {section === 'door' ? <DoorTab /> : null}
            {section === 'invitations' ? <InvitationsSection /> : null}
            {section === 'documents' ? <LegalDocumentsSection canPublish /> : null}
          </Tabs>
        </div>
      );
  }

  return (
    <div className="mx-auto w-full max-w-240">
      <PageHead title={t('page.opsControls.title')} titleDesignId="PG-ADM-01:title" />
      <p data-design-id="PG-ADM-01:d-bound" className="mb-4 text-md text-text-muted">
        {t('ops.gate.bound')}
      </p>
      {body}
    </div>
  );
}

/** 가입 문 · 운영 제어 탭 — 가입 문 조회 하나로 그린다. 그 조회가 막히면 이 탭만 권한 없음 */
function DoorTab() {
  const query = useQ('Q-0040-04', {});
  if (query.isError) {
    return query.error instanceof HttpError && query.error.status === 403 ? (
      <StatePanel
        role="alert"
        title={t('ops.gate.tab.door')}
        message={t('ops.gate.forbidden.tab')}
      />
    ) : (
      <ErrorState
        error={query.error}
        title={t('ops.gate.loadError')}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (!query.data) {
    return (
      <p role="status" className="text-lg text-text-muted">
        {t('ops.gate.loading')}
      </p>
    );
  }
  return <DoorSection data={query.data} />;
}

// ---------------------------------------------------------------- 가입 문 · 운영 제어

interface Draft {
  door: GateValue;
  signup: string;
  code: string;
  reason: string;
}

function DoorSection({ data }: { data: ServiceControls }) {
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="ops-door"
        className="flex flex-col gap-4 rounded-card border border-surface-border bg-surface-raised p-5 tablet:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="ops-door" className="text-xl font-bold text-text-strong">
            {t('ops.gate.door.title')}
          </h2>
          {!editing ? (
            <Button
              data-design-id="PG-ADM-01:b-door"
              className="ml-auto"
              onClick={() => {
                setDone(false);
                setEditing(true);
              }}
            >
              {t('ops.gate.edit')}
            </Button>
          ) : null}
        </div>
        {done ? (
          <p role="status" className="text-tone-success-fg">
            {t('ops.gate.done')}
          </p>
        ) : null}
        {editing ? (
          <DoorEditor
            data={data}
            onClose={(changed) => {
              setEditing(false);
              setDone(changed);
            }}
          />
        ) : (
          <DoorView data={data} />
        )}
      </section>
      <History data={data} />
      <section aria-labelledby="ops-ctl" className="flex flex-col gap-2">
        <h2 id="ops-ctl" className="text-xl font-bold text-text-strong">
          {t('ops.gate.ctl.title')}
        </h2>
        <p className="text-lg text-text-muted">{t('ops.gate.ctl.pending')}</p>
      </section>
    </div>
  );
}

function DoorView({ data }: { data: ServiceControls }) {
  const why =
    data.gate.value === '열림' && data.gate.effective !== '열림'
      ? t('ops.gate.door.why.limit')
      : null;
  return (
    <dl className="grid gap-4 tablet:grid-cols-2">
      <div className="flex flex-col gap-1">
        <dt className="text-md font-semibold text-text-muted">{t('ops.gate.door.state')}</dt>
        <dd data-design-id="PG-ADM-01:d-door" className="flex flex-col gap-1">
          <span>
            <StatusBadge tone={DOOR_TONE[data.gate.value] ?? 'neutral'}>
              {data.gate.value}
            </StatusBadge>
          </span>
          <span className="text-md text-text-default">
            {t(`ops.gate.door.meaning.${data.gate.value}` as MessageKey)}
          </span>
          {why ? (
            <span className="text-md text-tone-warning-fg">
              {t('ops.gate.door.effective', { value: data.gate.effective, why })}
            </span>
          ) : null}
        </dd>
      </div>
      <Daily
        designId="PG-ADM-01:n-today"
        label={t('ops.gate.today.signup')}
        today={data.signup.today}
        limit={data.signup.limit}
        reached={data.signup.reached_today}
        note={t('ops.gate.today.signupNote')}
      />
      <Daily
        designId="PG-ADM-01:n-codes"
        label={t('ops.gate.today.code')}
        today={data.code.today}
        limit={data.code.limit}
        reached={data.code.reached_today}
        note={t('ops.gate.today.codeNote')}
      />
    </dl>
  );
}

function Daily({
  designId,
  label,
  today,
  limit,
  reached,
  note,
}: {
  designId: string;
  label: string;
  today: number;
  limit: string;
  reached: boolean;
  note: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-md font-semibold text-text-muted">{label}</dt>
      <dd data-design-id={designId} className="flex flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2 text-xl font-bold text-text-strong">
          <span>{t('ops.gate.today.value', { today: count(today), limit: limit || '-' })}</span>
          {reached ? <StatusBadge tone="danger">{t('ops.gate.today.reached')}</StatusBadge> : null}
        </span>
        <span className="text-md text-text-muted">{note}</span>
      </dd>
    </div>
  );
}

/** 바꿀 것 — 화면이 본 지금 값과 다른 칸만 */
function changesOf(
  data: ServiceControls,
  draft: Draft,
): { control: ControlId; from: string; to: string }[] {
  const out: { control: ControlId; from: string; to: string }[] = [];
  if (draft.door !== data.gate.value) {
    out.push({ control: 'gate', from: data.gate.value, to: draft.door });
  }
  if (draft.signup.trim() !== data.signup.limit) {
    out.push({ control: 'signup', from: data.signup.limit, to: draft.signup.trim() });
  }
  if (draft.code.trim() !== data.code.limit) {
    out.push({ control: 'code', from: data.code.limit, to: draft.code.trim() });
  }
  return out;
}

function DoorEditor({
  data,
  onClose,
}: {
  data: ServiceControls;
  onClose: (changed: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>({
    door: data.gate.value,
    signup: data.signup.limit,
    code: data.code.limit,
    reason: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  const [confirming, setConfirming] = useState(false);
  const [asking, setAsking] = useState(false);
  const changes = changesOf(data, draft);
  const dirty = changes.length > 0 || draft.reason.trim() !== '';
  const guard = useEditGuard(dirty);

  const check = (): boolean => {
    const next: Partial<Record<keyof Draft, string>> = {};
    if (!isCount(draft.signup)) next.signup = t('ops.gate.invalid.count');
    if (!isCount(draft.code)) next.code = t('ops.gate.invalid.codeCount');
    if (!draft.reason.trim()) next.reason = t('ops.gate.invalid.reason');
    if (Object.keys(next).length === 0 && changes.length === 0)
      next.door = t('ops.gate.invalid.nothing');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  if (confirming) {
    return (
      <Confirm
        changes={changes}
        reason={draft.reason.trim()}
        onBack={() => setConfirming(false)}
        onDone={() => {
          guard.release();
          onClose(true);
        }}
      />
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (check()) setConfirming(true);
      }}
    >
      <fieldset data-design-id="PG-ADM-01:f-door" className="flex flex-col gap-2">
        <legend className="mb-1 text-md font-semibold text-text-strong">
          {t('ops.gate.field.door')}
        </legend>
        {GATE_VALUES.map((value) => (
          <label key={value} className="flex items-start gap-2 text-lg text-text-default">
            <input
              type="radio"
              name="door"
              className="mt-1.5 size-4 shrink-0"
              checked={draft.door === value}
              onChange={() => setDraft({ ...draft, door: value })}
            />
            {t(`ops.gate.door.meaning.${value}` as MessageKey)}
          </label>
        ))}
        {errors.door ? (
          <p role="alert" className="text-md text-tone-danger-fg">
            {errors.door}
          </p>
        ) : null}
      </fieldset>
      <div className="grid gap-4 tablet:grid-cols-2">
        <TextField
          data-design-id="PG-ADM-01:f-cap"
          label={t('ops.gate.field.signupLimit')}
          inputMode="numeric"
          value={draft.signup}
          hint={t('ops.gate.field.signupLimit.hint')}
          error={errors.signup}
          onChange={(event) => setDraft({ ...draft, signup: event.target.value })}
        />
        <TextField
          data-design-id="PG-ADM-01:f-ccap"
          label={t('ops.gate.field.codeLimit')}
          inputMode="numeric"
          value={draft.code}
          hint={t('ops.gate.field.codeLimit.hint')}
          error={errors.code}
          onChange={(event) => setDraft({ ...draft, code: event.target.value })}
        />
      </div>
      <TextareaField
        data-design-id="PG-ADM-01:f-dwhy"
        label={t('ops.gate.field.reason')}
        rows={3}
        maxLength={1000}
        value={draft.reason}
        error={errors.reason}
        placeholder={t('ops.gate.field.reason.hint')}
        onChange={(event) => setDraft({ ...draft, reason: event.target.value })}
      />
      <WhatHappens changes={changes} />
      <div className="flex flex-wrap justify-end gap-2">
        {asking ? (
          <div role="group" aria-label={t('common.discardAsk')} className="flex items-center gap-2">
            <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
            <Button variant="danger" onClick={() => onClose(false)}>
              {t('common.discard')}
            </Button>
            <Button onClick={() => setAsking(false)}>{t('common.keepEditing')}</Button>
          </div>
        ) : (
          <>
            <Button
              data-design-id="PG-ADM-01:b-dcancel"
              onClick={() => (dirty ? setAsking(true) : onClose(false))}
            >
              {t('common.cancel')}
            </Button>
            <Button data-design-id="PG-ADM-01:b-dsave" type="submit" variant="primary">
              {t('ops.gate.save')}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

function WhatHappens({ changes }: { changes: { control: ControlId; from: string; to: string }[] }) {
  return (
    <section
      data-design-id="PG-ADM-01:d-dwhat"
      aria-label={t('ops.gate.what.title')}
      className="rounded-md border border-surface-border bg-surface-sunken p-3 text-md text-text-default"
    >
      <h3 className="mb-1 font-semibold text-text-strong">{t('ops.gate.what.title')}</h3>
      <ul className="flex flex-col gap-1">
        {changes.map((c) => (
          <li key={c.control} className="break-words">
            {t('ops.gate.what.line', { name: CONTROLS[c.control].name, from: c.from, to: c.to })} —{' '}
            {raises(c.control, c.from, c.to) ? t('ops.gate.what.passkey') : t('ops.gate.what.now')}
          </li>
        ))}
        <li>{t('ops.gate.what.login')}</li>
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- 바꾸기 전 확인

function Confirm({
  changes,
  reason,
  onBack,
  onDone,
}: {
  changes: { control: ControlId; from: string; to: string }[];
  reason: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const pending = useRef<{ key: string; approvalId?: string } | null>(null);
  const refresh = useControlRefresh();
  const batch: ControlChange[] = changes.map((c) => ({
    control: c.control,
    base: c.from,
    value: c.to,
  }));
  const passkey = needsPasskey(batch);

  // 바꿀 칸이 여럿이어도 재확인 한 번 · 쓰기 한 번 — 전부 바뀌거나 전부 안 바뀐다
  const apply = async () => {
    setBusy(true);
    setFailure(null);
    try {
      pending.current ??= { key: crypto.randomUUID() };
      await changeControls(batch, reason, pending.current);
      pending.current = null;
      await refresh();
      onDone();
    } catch (error) {
      // 응답을 받지 못했으면 같은 요청 번호 · 같은 승인으로 다시 보낸다 — 서버가 답했으면 새 요청으로
      if (error instanceof HttpError && error.status !== 0) pending.current = null;
      setFailure(reasonOf(error));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="ops-confirm" className="flex flex-col gap-4">
      <h3 id="ops-confirm" className="text-lg font-bold text-text-strong">
        {t('ops.gate.confirm.title')}
      </h3>
      <WhatHappens changes={changes} />
      <dl className="flex flex-col gap-1">
        <dt className="text-md font-semibold text-text-muted">{t('ops.gate.field.reason')}</dt>
        <dd className="text-lg break-words text-text-default">{reason}</dd>
      </dl>
      {failure ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('ops.gate.failed')} — {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button disabled={busy} onClick={onBack}>
          {t('ops.gate.confirm.back')}
        </Button>
        <Button
          variant="primary"
          busy={busy}
          busyLabel={t('ops.gate.confirm.busy')}
          onClick={() => void apply()}
        >
          {passkey ? t('ops.gate.confirm.passkey') : t('ops.gate.confirm.apply')}
        </Button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 마지막 바꿈

function History({ data }: { data: ServiceControls }) {
  type Row = ServiceControls['history'][number];
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(data.history.length / HISTORY_PAGE));
  const shown = Math.min(page, pages);
  const rows = data.history.slice((shown - 1) * HISTORY_PAGE, shown * HISTORY_PAGE);
  return (
    <section aria-labelledby="ops-last" className="flex flex-col gap-2">
      <h2 id="ops-last" className="text-xl font-bold text-text-strong">
        {t('ops.gate.last.title')}
      </h2>
      <p className="text-md text-text-muted">{t('ops.gate.last.note')}</p>
      <div data-design-id="PG-ADM-01:d-dlast">
        <DataTable<Row>
          label={t('ops.gate.last.title')}
          stack
          rows={rows}
          rowKey={(row) => row.id}
          emptyText={t('ops.gate.last.empty')}
          paging={{
            page: shown,
            size: HISTORY_PAGE,
            total: data.history.length,
            showRange: true,
            onPage: setPage,
          }}
          columns={[
            { key: 'target', header: t('ops.gate.last.col.target'), cell: (row) => row.control },
            {
              key: 'change',
              header: t('ops.gate.last.col.change'),
              cell: (row) => `${row.previous ?? '-'} → ${row.value}`,
            },
            {
              key: 'reason',
              header: t('ops.gate.last.col.reason'),
              cell: (row) => <span className="break-words">{row.reason ?? ''}</span>,
            },
            {
              key: 'by',
              header: t('ops.gate.last.col.by'),
              cell: (row) => row.changed_by ?? t('ops.gate.last.service'),
            },
            { key: 'at', header: t('ops.gate.last.col.at'), cell: (row) => formatWhen(row.at) },
          ]}
        />
      </div>
    </section>
  );
}
