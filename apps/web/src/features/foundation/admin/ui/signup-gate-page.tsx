import { useRef, useState } from 'react';

import type { OpsGateItem, OpsGateResult } from '../../../../shared/api/generated/types.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import { useQ } from '../../../../shared/api/queries.generated';
import { t, type MessageKey } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { TextField, TextareaField } from '../../../../shared/ui/base/field';
import { StatusBadge, type StatusTone } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { ErrorState, StatePanel, errorMessage } from '../../../../shared/ui/state/state-panel';
import { changeControl, useControlRefresh, type ControlChange } from '../api/service-controls';
import {
  CONTROLS,
  GATE_VALUES,
  RESULTS,
  count,
  emptyGates,
  gateProblems,
  gateResults,
  isCount,
  overdue,
  raises,
  serviceToday,
  type ControlId,
  type GateDraft,
  type GateValue,
  type ServiceControls,
} from '../model/gate';

type Section = 'door' | 'invitations' | 'documents' | 'gates';

const DOOR_TONE: Record<string, StatusTone> = {
  열림: 'success',
  초대만: 'warning',
  닫힘: 'neutral',
};

function at(value: string | undefined): string {
  return value ? new Date(value).toLocaleString('ko-KR') : '';
}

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

/**
 * 운영 제어 · 가입 초대 — 가입 문 · 하루 가입 상한 · 인증번호 하루 상한을 보고 바꾼다.
 * 낮추는 바꿈은 지금 로그인으로 바로, 올리는 바꿈은 본인 패스키로 다시 확인한다.
 * 열림으로 바꿀 때는 바꾸기 전 확인에서 공개 전 관문 확인 목록을 채우고, 같은 처리로 공개 승인 기록이 남는다.
 */
export function SignupGatePage() {
  const query = useQ('Q-0040-04', {});
  const [section, setSection] = useState<Section>('door');

  let body;
  if (query.isError) {
    body =
      query.error instanceof HttpError && query.error.status === 403 ? (
        <StatePanel
          role="alert"
          title={t('page.opsControls.title')}
          message={t('ops.gate.forbidden')}
        />
      ) : (
        <ErrorState
          error={query.error}
          title={t('ops.gate.loadError')}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      );
  } else if (!query.data) {
    body = (
      <p role="status" className="text-lg text-text-muted">
        {t('ops.gate.loading')}
      </p>
    );
  } else {
    const data = query.data;
    body = (
      <div data-design-id="PG-ADM-01:sec">
        <Tabs
          label={t('ops.gate.tabs')}
          value={section}
          onChange={setSection}
          items={[
            { id: 'door', label: t('ops.gate.tab.door') },
            { id: 'invitations', label: t('ops.gate.tab.invitations') },
            { id: 'documents', label: t('ops.gate.tab.documents') },
            { id: 'gates', label: t('ops.gate.tab.gates') },
          ]}
        >
          {section === 'door' ? <DoorSection data={data} /> : null}
          {section === 'invitations' ? (
            <StatePanel
              role="status"
              title={t('ops.gate.invitations.pending.title')}
              message={t('ops.gate.invitations.pending.message')}
            />
          ) : null}
          {section === 'documents' ? (
            <StatePanel
              role="status"
              title={t('ops.gate.documents.pending.title')}
              message={t('ops.gate.documents.pending.message')}
            />
          ) : null}
          {section === 'gates' ? <GateRecords data={data} /> : null}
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
      ? data.gate.public_approved
        ? t('ops.gate.door.why.limit')
        : t('ops.gate.door.why.approval')
      : null;
  const approval = data.public_approval;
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
        designId={undefined}
        label={t('ops.gate.today.code')}
        today={data.code.today}
        limit={data.code.limit}
        reached={data.code.reached_today}
        note={t('ops.gate.today.codeNote')}
      />
      <div className="flex flex-col gap-1">
        <dt className="text-md font-semibold text-text-muted">{t('ops.gate.pub.title')}</dt>
        <dd data-design-id="PG-ADM-01:d-pub" className="text-md break-words text-text-default">
          {approval
            ? t('ops.gate.pub.some', {
                at: at(approval.at),
                env: approval.env,
                version: approval.deploy_version,
                summary: approval.summary,
                by: approval.approved_by ?? t('ops.gate.pub.unknown'),
              })
            : t('ops.gate.pub.none')}
        </dd>
      </div>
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
  designId: string | undefined;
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
        data={data}
        changes={changes}
        reason={draft.reason.trim()}
        onBack={() => setConfirming(false)}
        onDone={() => onClose(true)}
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
            {c.control === 'gate' && c.to === '열림' ? ` · ${t('ops.gate.what.open')}` : ''}
          </li>
        ))}
        <li>{t('ops.gate.what.login')}</li>
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- 바꾸기 전 확인

function Confirm({
  data,
  changes,
  reason,
  onBack,
  onDone,
}: {
  data: ServiceControls;
  changes: { control: ControlId; from: string; to: string }[];
  reason: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const opening = changes.some((c) => c.control === 'gate' && c.to === '열림');
  const [gates, setGates] = useState<GateDraft[]>(() => emptyGates(data.gate_checklist));
  const [deploy, setDeploy] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const keys = useRef<Partial<Record<ControlId, string>>>({});
  const refresh = useControlRefresh();
  const today = serviceToday();
  const blocked = opening ? gateProblems(gates, today) + (deploy.trim() ? 0 : 1) : 0;
  const passkey = changes.some((c) => raises(c.control, c.from, c.to));

  const apply = async () => {
    setBusy(true);
    setFailure(null);
    try {
      for (const c of changes) {
        const key = (keys.current[c.control] ??= crypto.randomUUID());
        const change: ControlChange = { control: c.control, base: c.from, value: c.to, reason };
        if (c.control === 'gate' && c.to === '열림') {
          change.publicApproval = { deployVersion: deploy.trim(), gates: gateResults(gates) };
        }
        await changeControl(change, key);
        delete keys.current[c.control];
      }
      await refresh();
      onDone();
    } catch (error) {
      // 응답을 받지 못했으면 같은 요청 번호로 다시 보낸다 — 받았으면 새 번호로
      if (error instanceof HttpError && error.status !== 0) keys.current = {};
      setFailure(reasonOf(error));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const setGate = (i: number, patch: Partial<GateDraft>) =>
    setGates(gates.map((row, k) => (k === i ? { ...row, ...patch } : row)));

  return (
    <section aria-labelledby="ops-confirm" className="flex flex-col gap-4">
      <h3 id="ops-confirm" className="text-lg font-bold text-text-strong">
        {t('ops.gate.confirm.title')}
      </h3>
      <WhatHappens changes={changes} />
      {opening ? (
        <section
          data-design-id="PG-ADM-01:d-gatechk"
          aria-labelledby="ops-check"
          className="flex flex-col gap-4"
        >
          <h4 id="ops-check" className="text-lg font-bold text-text-strong">
            {t('ops.gate.check.title')}
          </h4>
          <p className="text-md text-text-muted">{t('ops.gate.check.intro')}</p>
          <TextField
            label={t('ops.gate.check.deploy')}
            hint={t('ops.gate.check.deploy.hint')}
            maxLength={200}
            value={deploy}
            onChange={(event) => setDeploy(event.target.value)}
          />
          <ol className="flex flex-col gap-3">
            {gates.map((row, i) => (
              <GateRow
                key={row.gate}
                item={data.gate_checklist[i] as OpsGateItem}
                row={row}
                today={today}
                onChange={(patch) => setGate(i, patch)}
              />
            ))}
          </ol>
        </section>
      ) : null}
      {failure ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('ops.gate.failed')} — {failure}
        </p>
      ) : null}
      {blocked > 0 ? (
        <p id="ops-blocked" className="text-md text-tone-warning-fg">
          {t('ops.gate.confirm.blocked', { n: blocked })}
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
          aria-disabled={blocked > 0 || undefined}
          aria-describedby={blocked > 0 ? 'ops-blocked' : undefined}
          onClick={() => {
            if (blocked === 0) void apply();
          }}
        >
          {passkey ? t('ops.gate.confirm.passkey') : t('ops.gate.confirm.apply')}
        </Button>
      </div>
    </section>
  );
}

function GateRow({
  item,
  row,
  today,
  onChange,
}: {
  item: OpsGateItem;
  row: GateDraft;
  today: string;
  onChange: (patch: Partial<GateDraft>) => void;
}) {
  const name = `gate-${item.gate}`;
  return (
    <li className="flex flex-col gap-2 rounded-md border border-surface-border p-3">
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold text-text-strong">
          {item.name}
          {!item.reducible ? (
            <span className="ml-2">
              <StatusBadge tone="info">{t('ops.gate.check.notReducible')}</StatusBadge>
            </span>
          ) : null}
        </legend>
        <p className="text-md text-text-muted">{item.criterion}</p>
        <div
          role="radiogroup"
          aria-label={t('ops.gate.check.result', { name: item.name })}
          className="flex flex-wrap gap-4"
        >
          {RESULTS.filter((r) => r !== '줄임' || item.reducible).map((result) => (
            <label key={result} className="flex items-center gap-2 text-lg text-text-default">
              <input
                type="radio"
                name={name}
                className="size-4"
                checked={row.result === result}
                onChange={() => onChange({ result })}
              />
              {result}
            </label>
          ))}
        </div>
      </fieldset>
      {row.result === '줄임' ? (
        <div className="grid gap-3 tablet:grid-cols-2">
          <TextField
            label={t('ops.gate.check.done')}
            maxLength={500}
            value={row.done}
            onChange={(e) => onChange({ done: e.target.value })}
          />
          <TextField
            label={t('ops.gate.check.risk')}
            maxLength={500}
            value={row.risk}
            onChange={(e) => onChange({ risk: e.target.value })}
          />
          <TextField
            label={t('ops.gate.check.owner')}
            maxLength={100}
            value={row.owner}
            onChange={(e) => onChange({ owner: e.target.value })}
          />
          <TextField
            label={t('ops.gate.check.reviewOn')}
            type="date"
            min={today}
            hint={t('ops.gate.check.reviewOn.hint')}
            value={row.reviewOn}
            onChange={(e) => onChange({ reviewOn: e.target.value })}
          />
        </div>
      ) : null}
    </li>
  );
}

// ---------------------------------------------------------------- 마지막 바꿈 · 관문 기록

function History({ data }: { data: ServiceControls }) {
  type Row = ServiceControls['history'][number];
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
          rows={data.history}
          rowKey={(row) => row.id}
          emptyText={t('ops.gate.last.empty')}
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
            { key: 'at', header: t('ops.gate.last.col.at'), cell: (row) => at(row.at) },
          ]}
        />
      </div>
    </section>
  );
}

function GateRecords({ data }: { data: ServiceControls }) {
  const approval = data.public_approval;
  const names = new Map(data.gate_checklist.map((g) => [g.gate, g.name]));
  const today = serviceToday();
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="ops-gates" className="flex flex-col gap-2">
        <h2 id="ops-gates" className="text-xl font-bold text-text-strong">
          {t('ops.gate.gates.title')}
        </h2>
        <p className="text-md text-text-muted">{t('ops.gate.gates.note')}</p>
        <div data-design-id="PG-ADM-01:t-gate">
          <DataTable<OpsGateResult>
            label={t('ops.gate.gates.title')}
            stack
            rows={approval?.gates ?? []}
            rowKey={(row) => row.gate}
            emptyText={t('ops.gate.gates.empty')}
            columns={[
              {
                key: 'gate',
                header: t('ops.gate.gates.col.gate'),
                cell: (row) => names.get(row.gate) ?? row.gate,
              },
              { key: 'result', header: t('ops.gate.gates.col.result'), cell: (row) => row.result },
              { key: 'done', header: t('ops.gate.gates.col.done'), cell: (row) => row.done ?? '' },
              { key: 'risk', header: t('ops.gate.gates.col.risk'), cell: (row) => row.risk ?? '' },
              {
                key: 'owner',
                header: t('ops.gate.gates.col.owner'),
                cell: (row) => row.owner ?? '',
              },
              {
                key: 'review',
                header: t('ops.gate.gates.col.reviewOn'),
                cell: (row) => (
                  <span className="flex flex-wrap items-center gap-1">
                    {row.review_on ?? ''}
                    {overdue(row, today) ? (
                      <StatusBadge tone="danger">{t('ops.gate.gates.overdue')}</StatusBadge>
                    ) : null}
                  </span>
                ),
              },
              { key: 'env', header: t('ops.gate.gates.col.env'), cell: () => approval?.env ?? '' },
              {
                key: 'version',
                header: t('ops.gate.gates.col.version'),
                cell: () => approval?.deploy_version ?? '',
              },
              {
                key: 'by',
                header: t('ops.gate.gates.col.by'),
                cell: () => approval?.approved_by ?? t('ops.gate.pub.unknown'),
              },
              { key: 'at', header: t('ops.gate.gates.col.at'), cell: () => at(approval?.at) },
              {
                key: 'revoked',
                header: t('ops.gate.gates.col.revoked'),
                cell: () => t('ops.gate.gates.notRevoked'),
              },
            ]}
          />
        </div>
      </section>
      <p data-design-id="PG-ADM-01:d-cost" className="text-md text-text-muted">
        {t('ops.gate.cost')}
      </p>
    </div>
  );
}
