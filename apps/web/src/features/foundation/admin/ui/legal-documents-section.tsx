import { useRef, useState } from 'react';

import { HttpError } from '../../../../shared/api/http-error';
import { formatWhen } from '../../../../shared/lib/when';
import { problemShape } from '../../../../shared/api/problem-display';
import { useQ } from '../../../../shared/api/queries.generated';
import { t, type MessageKey } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField, TextField, TextareaField } from '../../../../shared/ui/base/field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { DocText } from '../../../../shared/ui/doc-text/doc-text';
import { errorMessage } from '../../../../shared/ui/state/state-panel';
import { publishLegalDocument, useLegalRefresh } from '../api/legal-documents';
import {
  ADVERSE_LEAD_DAYS,
  BODY_MAX,
  LEAD_DAYS,
  addDays,
  LEGAL_KINDS,
  SUMMARY_MAX,
  checkDraft,
  serviceDate,
  serviceToday,
  versionState,
  filterRows,
  type DraftErrors,
  type LegalDraft,
  type LegalKind,
  type SortKey,
  type VersionRow,
} from '../model/legal';
import { useEditGuard } from '../../../../shared/ui/edit-guard/edit-guard';

const PAGE_SIZES = [25, 50, 100] as const;

const STATE_BADGE = {
  current: { label: 'ops.legal.state.current', tone: 'success' },
  scheduled: { label: 'ops.legal.state.scheduled', tone: 'info' },
  past: { label: 'ops.legal.state.past', tone: 'neutral' },
} as const;

function at(value: string | undefined): string {
  return formatWhen(value);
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

/** 문서 종류 하나의 지금 버전과 이력 — 공개 조회(로그인 없이 읽는 것과 같은 값)를 읽는다. 게시한 버전이 없으면 「없음」 */
function useKind(kind: LegalKind) {
  const query = useQ('Q-0010-01', { query: { kind } }, { retry: false });
  const missing = query.error instanceof HttpError && query.error.status === 404;
  return { ...query, missing, failed: query.isError && !missing };
}

function rowsOf(kind: LegalKind, data: ReturnType<typeof useKind>['data']): VersionRow[] {
  if (!data) return [];
  const history = data.history ?? [];
  const rows: VersionRow[] = history.map((h) => ({
    kind,
    version: h.version,
    effectiveAt: h.effective_at,
    postedAt: h.posted_at,
    summary: h.summary,
    adverse: h.adverse,
    current: data.version,
  }));
  if (!rows.some((r) => r.version === data.version)) {
    rows.push({
      kind,
      version: data.version,
      effectiveAt: data.effective_at,
      current: data.version,
    });
  }
  return rows.sort((a, b) => b.version - a.version);
}

/**
 * 고지 문서 — 이용약관 · 개인정보 처리방침 · 운영 고지의 버전마다 한 줄(공개해 보존하는 변경 이력)과 새 버전 올리기.
 * 게시한 버전은 고치거나 지우지 않는다. 새 버전은 본인 패스키로 다시 확인해 게시한다.
 */
export function LegalDocumentsSection({ canPublish }: { canPublish: boolean }) {
  const terms = useKind('이용약관');
  const privacy = useKind('개인정보 처리방침');
  const notice = useKind('운영 고지');
  const kinds = [terms, privacy, notice] as const;
  const [composing, setComposing] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LegalKind | ''>('');
  const [sort, setSort] = useState<SortKey>('effective-desc');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number>(50);

  const rows = LEGAL_KINDS.flatMap((k, i) => rowsOf(k, kinds[i]!.data));
  const latest: Partial<Record<LegalKind, VersionRow>> = {};
  for (const row of rows) {
    if (!latest[row.kind] || latest[row.kind]!.version < row.version) latest[row.kind] = row;
  }
  const failed = kinds.some((k) => k.failed);
  const loading = kinds.some((k) => k.isPending);
  const key = (row: VersionRow) => row.kind + ':' + row.version;
  const shown = filterRows(rows, query, kind, sort);
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const current = Math.min(page, pages);
  const pageRows = shown.slice((current - 1) * size, current * size);

  return (
    <section aria-labelledby="ops-doc" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="ops-doc" className="text-xl font-bold text-text-strong">
          {t('ops.legal.title')}
        </h2>
        {canPublish && !composing ? (
          <Button
            data-design-id="PG-ADM-01:b-doc"
            variant="primary"
            className="ml-auto"
            onClick={() => {
              setDone(null);
              setComposing(true);
            }}
          >
            {t('ops.legal.new')}
          </Button>
        ) : null}
      </div>
      <p className="text-md text-text-muted">{t('ops.legal.note')}</p>
      {done ? (
        <p role="status" className="text-tone-success-fg">
          {done}
        </p>
      ) : null}
      {composing ? (
        <PublishForm
          latest={latest}
          onClose={(message) => {
            setComposing(false);
            setDone(message);
          }}
        />
      ) : null}
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-lg">{t('ops.legal.loadError')}</p>
          <Button onClick={() => kinds.forEach((k) => void k.refetch())}>
            {t('common.retry')}
          </Button>
        </div>
      ) : null}
      <div role="search" className="grid gap-3 tablet:grid-cols-3">
        <TextField
          type="search"
          label={t('ops.legal.find')}
          value={query}
          placeholder={t('ops.legal.find.hint')}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        <SelectField
          label={t('ops.legal.filter.kind')}
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as LegalKind | '');
            setPage(1);
          }}
        >
          <option value="">{t('ops.legal.filter.all')}</option>
          {LEGAL_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t('ops.legal.sort')}
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as SortKey);
            setPage(1);
          }}
        >
          <option value="effective-desc">{t('ops.legal.sort.effectiveDesc')}</option>
          <option value="effective-asc">{t('ops.legal.sort.effectiveAsc')}</option>
          <option value="posted-desc">{t('ops.legal.sort.postedDesc')}</option>
        </SelectField>
      </div>
      <div data-design-id="PG-ADM-01:t-doc">
        <DataTable<VersionRow>
          label={t('ops.legal.table')}
          stack
          rows={loading ? undefined : pageRows}
          rowKey={key}
          emptyText={rows.length === 0 ? t('ops.legal.empty') : t('ops.legal.noMatch')}
          paging={{
            page: current,
            size,
            total: shown.length,
            showRange: true,
            onPage: setPage,
            sizes: PAGE_SIZES,
            onSize: (next) => {
              setSize(next);
              setPage(1);
            },
          }}
          columns={[
            { key: 'kind', header: t('ops.legal.col.kind'), cell: (row) => row.kind },
            {
              key: 'version',
              header: t('ops.legal.col.version'),
              cell: (row) => t('legal.option', { version: row.version }),
            },
            {
              key: 'effective',
              header: t('ops.legal.col.effective'),
              cell: (row) => serviceDate(row.effectiveAt),
            },
            {
              key: 'summary',
              header: t('ops.legal.col.summary'),
              cell: (row) => <span className="break-words">{row.summary ?? ''}</span>,
            },
            {
              key: 'type',
              header: t('ops.legal.col.type'),
              cell: (row) =>
                row.adverse === undefined
                  ? ''
                  : t(row.adverse ? 'ops.legal.type.adverse' : 'ops.legal.type.normal'),
            },
            {
              key: 'state',
              header: t('ops.legal.col.state'),
              cell: (row) => {
                const state = STATE_BADGE[versionState(row.version, row.effectiveAt, row.current)];
                return <StatusBadge tone={state.tone}>{t(state.label)}</StatusBadge>;
              },
            },
            { key: 'posted', header: t('ops.legal.col.posted'), cell: (row) => at(row.postedAt) },
            {
              key: 'open',
              header: t('ops.legal.col.body'),
              cell: (row) => (
                <Button
                  variant="text"
                  aria-expanded={open === key(row)}
                  aria-label={t('ops.legal.body.of', { kind: row.kind, version: row.version })}
                  onClick={() => setOpen(open === key(row) ? null : key(row))}
                >
                  {open === key(row) ? t('ops.legal.body.close') : t('ops.legal.body.open')}
                </Button>
              ),
            },
          ]}
          expandedRow={(row) =>
            open === key(row) ? <VersionBody kind={row.kind} version={row.version} /> : null
          }
        />
      </div>
    </section>
  );
}

/** 버전 하나의 전문 — 게시한 그대로(고칠 수 없음) */
function VersionBody({ kind, version }: { kind: LegalKind; version: number }) {
  const query = useQ('Q-0010-01', { query: { kind, version } }, { retry: false });
  if (query.isError) {
    return (
      <p role="alert" className="p-3 text-md text-tone-danger-fg">
        {t('ops.legal.body.error')}
      </p>
    );
  }
  if (!query.data) {
    return (
      <p role="status" className="p-3 text-md text-text-muted">
        {t('common.loading')}
      </p>
    );
  }
  return (
    <div className="max-h-120 overflow-y-auto rounded-md border border-surface-border bg-surface-sunken p-4 text-md leading-body">
      <DocText text={query.data.body} />
    </div>
  );
}

// ---------------------------------------------------------------- 새 버전 양식

const ERROR_TEXT: Record<string, MessageKey> = {
  'effectiveDate:date': 'ops.legal.invalid.date',
  'effectiveDate:past': 'ops.legal.invalid.past',
  'effectiveDate:beforeLatest': 'ops.legal.invalid.beforeLatest',
  'summary:empty': 'ops.legal.invalid.summary',
  'summary:long': 'ops.legal.invalid.summaryLong',
  'body:empty': 'ops.legal.invalid.body',
  'body:long': 'ops.legal.invalid.bodyLong',
};

function errorText(errors: DraftErrors, field: keyof LegalDraft): string | undefined {
  const code = errors[field];
  return code ? t(ERROR_TEXT[field + ':' + code]!) : undefined;
}

function PublishForm({
  latest,
  onClose,
}: {
  latest: Partial<Record<LegalKind, VersionRow>>;
  onClose: (message: string | null) => void;
}) {
  const [draft, setDraft] = useState<LegalDraft>({
    kind: '이용약관',
    effectiveDate: serviceToday(),
    summary: '',
    body: '',
    adverse: false,
  });
  const [serverError, setServerError] = useState<string | null>(null);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [confirming, setConfirming] = useState(false);
  const [asking, setAsking] = useState(false);
  const before = latest[draft.kind];
  const next = (before?.version ?? 0) + 1;
  const dirty = draft.summary.trim() !== '' || draft.body.trim() !== '';
  const guard = useEditGuard(dirty);

  if (confirming) {
    return (
      <Confirm
        draft={draft}
        next={next}
        onBack={(message) => {
          setServerError(message);
          setConfirming(false);
        }}
        onDone={(version) => {
          guard.release();
          onClose(t('ops.legal.done', { kind: draft.kind, version, date: draft.effectiveDate }));
        }}
      />
    );
  }

  return (
    <form
      aria-label={t('ops.legal.form')}
      className="flex flex-col gap-4 rounded-card border border-surface-border bg-surface-raised p-4 tablet:p-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const found = checkDraft(draft, before?.effectiveAt);
        setErrors(found);
        if (Object.keys(found).length === 0) setConfirming(true);
      }}
    >
      <h3 className="text-lg font-bold text-text-strong">{t('ops.legal.form')}</h3>
      <div className="grid gap-4 tablet:grid-cols-2">
        <SelectField
          data-design-id="PG-ADM-01:f-kind"
          label={t('ops.legal.field.kind')}
          value={draft.kind}
          onChange={(event) => setDraft({ ...draft, kind: event.target.value as LegalKind })}
        >
          {LEGAL_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </SelectField>
        <SelectField
          data-design-id="PG-ADM-01:f-type"
          label={t('ops.legal.field.type')}
          value={draft.adverse ? 'adverse' : 'normal'}
          onChange={(event) => {
            setServerError(null);
            setDraft({ ...draft, adverse: event.target.value === 'adverse' });
          }}
        >
          <option value="normal">{t('ops.legal.type.normal')}</option>
          <option value="adverse">{t('ops.legal.type.adverse')}</option>
        </SelectField>
        <TextField
          data-design-id="PG-ADM-01:f-eff"
          type="date"
          label={t('ops.legal.field.effective')}
          value={draft.effectiveDate}
          min={serviceToday()}
          hint={t('ops.legal.field.effective.hint')}
          error={serverError ?? errorText(errors, 'effectiveDate')}
          onChange={(event) => {
            setServerError(null);
            setDraft({ ...draft, effectiveDate: event.target.value });
          }}
        />
        <p data-design-id="PG-ADM-01:d-lead" className="text-md text-text-muted tablet:col-span-2">
          {t('ops.legal.lead', {
            days: draft.adverse ? ADVERSE_LEAD_DAYS : LEAD_DAYS,
            date: addDays(serviceToday(), draft.adverse ? ADVERSE_LEAD_DAYS : LEAD_DAYS),
          })}
        </p>
      </div>
      <TextareaField
        data-design-id="PG-ADM-01:f-sum"
        label={t('ops.legal.field.summary')}
        rows={2}
        maxLength={SUMMARY_MAX}
        value={draft.summary}
        placeholder={t('ops.legal.field.summary.hint')}
        error={errorText(errors, 'summary')}
        onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
      />
      <div className="grid gap-4 desktop:grid-cols-2">
        <div className="flex flex-col gap-1">
          <TextareaField
            data-design-id="PG-ADM-01:f-body"
            label={t('ops.legal.field.body')}
            rows={18}
            maxLength={BODY_MAX}
            value={draft.body}
            error={errorText(errors, 'body')}
            onChange={(event) => setDraft({ ...draft, body: event.target.value })}
          />
          <p className="text-md text-text-muted">
            {t('ops.legal.field.body.hint', { count: draft.body.length, max: BODY_MAX })}
          </p>
        </div>
        <section aria-label={t('ops.legal.preview')} className="flex min-w-0 flex-col gap-1">
          <h4 className="text-md font-semibold text-text-strong">{t('ops.legal.preview')}</h4>
          <div className="max-h-120 min-h-24 overflow-y-auto rounded-md border border-surface-border bg-surface-sunken p-4 text-md leading-body">
            {draft.body.trim() ? (
              <DocText text={draft.body} />
            ) : (
              <p className="text-text-subtle">{t('ops.legal.preview.empty')}</p>
            )}
          </div>
        </section>
      </div>
      <WhatHappens draft={draft} next={next} />
      <div className="flex flex-wrap justify-end gap-2">
        {asking ? (
          <div role="group" aria-label={t('common.discardAsk')} className="flex items-center gap-2">
            <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
            <Button variant="danger" onClick={() => onClose(null)}>
              {t('common.discard')}
            </Button>
            <Button onClick={() => setAsking(false)}>{t('common.keepEditing')}</Button>
          </div>
        ) : (
          <>
            <Button
              data-design-id="PG-ADM-01:b-pcancel"
              onClick={() => (dirty ? setAsking(true) : onClose(null))}
            >
              {t('ops.legal.cancel')}
            </Button>
            <Button data-design-id="PG-ADM-01:b-psave" type="submit" variant="primary">
              {t('ops.legal.save')}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

function WhatHappens({ draft, next }: { draft: LegalDraft; next: number }) {
  return (
    <section
      data-design-id="PG-ADM-01:d-pwhat"
      aria-label={t('ops.legal.what.title')}
      className="rounded-md border border-surface-border bg-surface-sunken p-3 text-md text-text-default"
    >
      <h4 className="mb-1 font-semibold text-text-strong">{t('ops.legal.what.title')}</h4>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        <li>
          {t('ops.legal.what.version', {
            kind: draft.kind,
            version: next,
            date: draft.effectiveDate,
          })}
        </li>
        <li>{t('ops.legal.what.where')}</li>
        <li>{t('ops.legal.what.fixed')}</li>
        <li>
          {t('ops.legal.what.lead', {
            days: draft.adverse ? ADVERSE_LEAD_DAYS : LEAD_DAYS,
          })}
        </li>
        <li>{t('ops.legal.what.mail')}</li>
        <li>{t('ops.legal.what.passkey')}</li>
      </ul>
    </section>
  );
}

function Confirm({
  draft,
  next,
  onBack,
  onDone,
}: {
  draft: LegalDraft;
  next: number;
  /** 돌아가기 — 서버가 시행일을 거부했으면 그 까닭(가장 이른 시행일)을 시행일 칸에 보인다 */
  onBack: (message: string | null) => void;
  onDone: (version: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const refresh = useLegalRefresh();

  const apply = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const key = (requestKey.current ??= crypto.randomUUID());
      const result = await publishLegalDocument(draft, key);
      requestKey.current = null;
      await refresh();
      onDone(result.version);
    } catch (error) {
      // 응답을 받지 못했으면 같은 요청 번호로 다시 보낸다 — 받았으면 새 번호로
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      const field =
        error instanceof HttpError
          ? error.errors.find((e) => e.field === '/effective_date')
          : undefined;
      if (field?.message) {
        onBack(field.message);
        return;
      }
      setFailure(reasonOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="ops-legal-confirm"
      className="flex flex-col gap-4 rounded-card border border-surface-border bg-surface-raised p-4 tablet:p-6"
    >
      <h3 id="ops-legal-confirm" className="text-lg font-bold text-text-strong">
        {t('ops.legal.confirm.title')}
      </h3>
      <dl className="grid gap-2 tablet:grid-cols-[auto_1fr]">
        <dt className="text-md font-semibold text-text-muted">{t('ops.legal.field.kind')}</dt>
        <dd>{t('ops.legal.confirm.version', { kind: draft.kind, version: next })}</dd>
        <dt className="text-md font-semibold text-text-muted">{t('ops.legal.field.type')}</dt>
        <dd>{t(draft.adverse ? 'ops.legal.type.adverse' : 'ops.legal.type.normal')}</dd>
        <dt className="text-md font-semibold text-text-muted">{t('ops.legal.field.effective')}</dt>
        <dd>{draft.effectiveDate}</dd>
        <dt className="text-md font-semibold text-text-muted">{t('ops.legal.field.summary')}</dt>
        <dd className="break-words">{draft.summary}</dd>
      </dl>
      <WhatHappens draft={draft} next={next} />
      {failure ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('ops.legal.failed')} — {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button disabled={busy} onClick={() => onBack(null)}>
          {t('ops.legal.confirm.back')}
        </Button>
        <Button
          variant="primary"
          busy={busy}
          busyLabel={t('ops.legal.confirm.busy')}
          onClick={() => void apply()}
        >
          {t('ops.legal.confirm.passkey')}
        </Button>
      </div>
    </section>
  );
}
