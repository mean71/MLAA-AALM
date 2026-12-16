import { useQ } from '../../../shared/api/queries.generated';

import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import type { TraceLinkItem } from '../../../shared/api/generated/types.gen';
import { useRecord } from '../../../shared/api/use-record';
import { canWriteKind, useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { createTraceLink, endTraceLink, useTraceRefresh, type TraceKind } from '../api/trace-links';

function ReferencedRecord({ projectId, recordId }: { projectId: string; recordId: string }) {
  const record = useRecord({ path: { record_id: recordId } });
  if (record.isError && !record.data)
    return (
      <span>
        {recordId} <Button onClick={() => void record.refetch()}>{t('common.retry')}</Button>
      </span>
    );
  if (!record.data) return <span>{recordId}</span>;
  const data = record.data;
  const title = (data.no + ' ' + (data.title ?? '')).trim();
  return (
    <span className="flex flex-col gap-1">
      {RECORD_PATHS[data.kind] ? (
        <Link
          to={
            '/projects/' +
            encodeURIComponent(projectId) +
            '/' +
            RECORD_PATHS[data.kind] +
            '/' +
            encodeURIComponent(recordId)
          }
          className="text-text-link underline"
        >
          {title}
        </Link>
      ) : (
        <span>{title}</span>
      )}
      <span className="text-sm text-text-muted">
        {t('trace.currentVersion', { version: data.version })}
      </span>
    </span>
  );
}

function failureText(error: unknown): string {
  if (!(error instanceof HttpError)) return t('trace.failed');
  const shape = problemShape(error);
  if (shape === 'stale-version') return t('trace.stale.write');
  if (shape === 'action-blocked') return t('trace.forbidden');
  return [error.detail ?? error.title, ...error.errors.map((item) => item.message)]
    .filter(Boolean)
    .join(' · ');
}

/** 끊기 — 사람이 이은 링크만. 칸이 가리켜 생긴 링크는 그 칸을 고쳐야 끊긴다 */
function EndLink({
  link,
  fromVersion,
  label,
  onEnded,
  onFailed,
}: {
  link: TraceLinkItem;
  fromVersion: number | undefined;
  label: string;
  onEnded: () => void;
  onFailed: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);
  if (link.from_field)
    return <span className="text-md text-text-muted">{t('trace.fieldLink')}</span>;
  return (
    <Button
      variant="danger"
      busy={busy}
      disabled={fromVersion === undefined}
      aria-label={t('trace.end') + ' — ' + label}
      onClick={() => {
        if (fromVersion === undefined || !window.confirm(t('trace.end.ask'))) return;
        setBusy(true);
        key.current ??= crypto.randomUUID();
        endTraceLink(link.id, fromVersion, key.current)
          .then(() => {
            key.current = null;
            onEnded();
          })
          .catch((error: unknown) => {
            if (error instanceof HttpError && error.status !== 0) key.current = null;
            onFailed(failureText(error));
          })
          .finally(() => setBusy(false));
      }}
    >
      {t('trace.end')}
    </Button>
  );
}

/** 들어오는 링크의 끊기는 출발 기록의 지금 버전과 그 종류의 쓰기 권한으로 판정받는다 */
function EndIncoming({
  projectId,
  ...props
}: Omit<Parameters<typeof EndLink>[0], 'fromVersion'> & { projectId: string }) {
  const from = useRecord({ path: { record_id: props.link.from_id } });
  const permissions = useProjectPermissions(projectId);
  if (!from.data || !canWriteKind(permissions.data, from.data.kind)) return null;
  return <EndLink {...props} fromVersion={from.data.version} />;
}

const LINK_KINDS: readonly TraceKind[] = ['관련', '상위'];

/** 상세 화면이 있는 기록 종류 → 그 화면의 주소 마디 */
const RECORD_PATHS: Readonly<Record<string, string>> = {
  요구: 'requirements',
  결정: 'decisions',
  'WBS 요소': 'work',
};

/** 잇기 칸의 화면 설계 항목 ID(종류 · 이을 기록 · 잇기 단추) — 쓰는 화면이 준다 */
/** 잇기 칸의 설계 표지 — 화면 설계에 그 칸이 따로 없으면(종류 · 대상) 비워 둔다 */
interface LinkFormIds {
  kind?: string;
  target?: string;
  link: string;
}

/** 잇기 — 같은 프로젝트의 요구를 찾아 고른다. 상위는 이 요구가 초안일 때만 */
function LinkForm({
  projectId,
  recordId,
  version,
  hasApproved,
  kinds,
  onLinked,
  formIds,
}: {
  projectId: string;
  recordId: string;
  version: number;
  hasApproved: boolean;
  /** 고를 수 있는 링크 종류 — 상위는 요구끼리만 */
  kinds: readonly TraceKind[];
  onLinked: () => void;
  formIds?: LinkFormIds;
}) {
  const [kind, setKind] = useState<TraceKind>('관련');
  const [keyword, setKeyword] = useState('');
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const found = useQ(
    'Q-0023-08',
    {
      path: { project_id: projectId },
      query: { ...(keyword.trim() ? { q: keyword.trim() } : {}), page: 1, size: 25 },
    },
    { retry: false },
  );
  const choices = found.data?.items.filter((row) => row.id !== recordId) ?? [];
  const picked = choices.find((row) => row.id === target);
  const upperBlocked = kind === '상위' && hasApproved;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!picked || upperBlocked) {
      setFailure(picked ? t('trace.upper.approved') : t('trace.pick.required'));
      return;
    }
    setBusy(true);
    setFailure(null);
    key.current ??= crypto.randomUUID();
    createTraceLink(
      { fromId: recordId, fromVer: version, toId: picked.id, toVer: picked.version, kind },
      key.current,
    )
      .then(() => {
        key.current = null;
        setTarget('');
        onLinked();
      })
      .catch((error: unknown) => {
        if (error instanceof HttpError && error.status !== 0) key.current = null;
        setFailure(failureText(error));
      })
      .finally(() => setBusy(false));
  };
  return (
    <form
      aria-label={t('trace.link')}
      noValidate
      onSubmit={submit}
      className="mb-4 flex flex-col gap-2 rounded-card border border-surface-border p-3"
    >
      <h3 className="text-lg font-semibold text-text-strong">{t('trace.link')}</h3>
      {failure ? (
        <p role="alert" className="text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <SelectField
          label={t('trace.kind')}
          data-design-id={formIds?.kind}
          value={kind}
          onChange={(event) => setKind(event.target.value as TraceKind)}
        >
          {kinds.map((value) => (
            <option key={value} value={value}>
              {value === '상위' ? t('trace.kind.upper') : value}
            </option>
          ))}
        </SelectField>
        <TextField
          label={t('trace.search')}
          optional
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <SelectField
          label={t('trace.target')}
          data-design-id={formIds?.target}
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          <option value="">{t('trace.target.pick')}</option>
          {choices.map((row) => (
            <option key={row.id} value={row.id}>
              {(row.no + ' ' + (row.title ?? '')).trim()}
            </option>
          ))}
        </SelectField>
        <Button
          data-design-id={formIds?.link ?? 'PG-REQ-03:b-link'}
          type="submit"
          variant="primary"
          busy={busy}
          disabled={upperBlocked}
        >
          {t('trace.link.submit')}
        </Button>
      </div>
      {upperBlocked ? (
        <p className="text-md text-text-muted">{t('trace.upper.approved')}</p>
      ) : kind === '상위' ? (
        <p className="text-md text-text-muted">{t('trace.upper.help')}</p>
      ) : null}
    </form>
  );
}

function useLinks(recordId: string, direction: 'out' | 'in', page: number) {
  return useQ('Q-0023-05', {
    path: { record_id: recordId },
    query: { direction, page, size: 50 },
  });
}

/** 나가는 링크(이 요구가 따르는 기록)와 들어오는 링크(이 요구를 가리키는 기록)를 나눠 보이고 잇고 끊는다 */
export function TraceLinksPanel({
  projectId,
  recordId,
  designIds,
  formIds,
}: {
  projectId: string;
  recordId: string;
  /** 쓰는 화면의 설계 항목 ID(나가는 표 · 들어오는 표) — 없으면 요구 상세의 것 */
  designIds?: { up: string; down: string };
  /** 잇기 칸의 설계 항목 ID — 없으면 요구 상세의 잇기 단추 ID만 단다 */
  formIds?: LinkFormIds;
}) {
  const [outPage, setOutPage] = useState(1);
  const [inPage, setInPage] = useState(1);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // 요구 상세가 이미 읽은 기록 — 탭을 열 때 다시 읽지 않는다(쓰기 뒤 갱신은 그대로)
  const me = useRecord({ path: { record_id: recordId } }, { refetchOnMount: false });
  const out = useLinks(recordId, 'out', outPage);
  const incoming = useLinks(recordId, 'in', inPage);
  const refresh = useTraceRefresh();
  const permissions = useProjectPermissions(projectId);
  const failed = [out, incoming].find((query) => query.isError && !query.data);
  if (failed) {
    if (
      failed.error instanceof HttpError &&
      ['not-found', 'action-blocked'].includes(problemShape(failed.error))
    )
      return <NotFoundState onHome={() => window.location.assign('/')} />;
    return (
      <ErrorState
        error={failed.error}
        onRetry={() => void failed.refetch()}
        retrying={failed.isFetching}
      />
    );
  }
  const done = (text: string) => {
    setNote({ ok: true, text });
    void refresh();
  };
  const fail = (text: string) => setNote({ ok: false, text });
  const outRows = out.data?.items
    ?.filter((row) => !row.ended_at && row.to_id && row.to_id !== recordId)
    .sort((a, b) => Number(b.kind === '상위') - Number(a.kind === '상위'));
  const inRows = incoming.data?.items?.filter((row) => !row.ended_at && row.from_id !== recordId);
  const version = me.data?.version;
  // 제목의 낱말 — 요구가 아닌 기록(결정 등)에서는 「이 기록」으로 부른다
  const own = (me.data?.kind ?? '요구') === '요구';
  // 잇기 · 끊기는 출발 기록(이 요구)을 쓸 수 있을 때만 — 서버도 출발 기록의 쓰기 행위로 판정한다
  const canWrite = canWriteKind(permissions.data, me.data?.kind ?? '요구');
  return (
    <div className="flex flex-col gap-6">
      {note ? (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
          {note.text}
        </p>
      ) : null}
      {me.data && canWrite ? (
        <LinkForm
          projectId={projectId}
          recordId={recordId}
          version={me.data.version}
          hasApproved={me.data.approved_version !== undefined}
          kinds={me.data.kind === '요구' ? LINK_KINDS : LINK_KINDS.filter((k) => k !== '상위')}
          onLinked={() => done(t('trace.linked'))}
          formIds={formIds}
        />
      ) : null}
      <section
        aria-label={t(own ? 'trace.outgoing' : 'trace.outgoing.record')}
        data-design-id={designIds?.up ?? 'PG-REQ-03:t-up'}
      >
        <h2 className="mb-3 text-xl font-bold text-text-strong">
          {t(own ? 'trace.outgoing' : 'trace.outgoing.record')}
        </h2>
        <DataTable
          label={t('trace.table')}
          columns={[
            {
              key: 'kind',
              header: t('trace.kind'),
              cell: (row) => (row.kind === '상위' ? t('trace.kind.upper') : row.kind),
            },
            {
              key: 'record',
              header: t('trace.record'),
              cell: (row) => <ReferencedRecord projectId={projectId} recordId={row.to_id!} />,
            },
            {
              key: 'version',
              header: t('trace.version'),
              cell: (row) => (
                <span className="font-mono">{row.to_ver ?? t('trace.version.unknown')}</span>
              ),
            },
            {
              key: 'state',
              header: t('trace.state'),
              cell: (row) => (
                <span className="flex flex-col gap-1">
                  {row.stale ? (
                    <span className="text-tone-warning-fg">{t('trace.stale')}</span>
                  ) : null}
                  {row.archref ? <span>{t('trace.archived')}</span> : null}
                </span>
              ),
            },
            ...(canWrite
              ? [
                  {
                    key: 'end',
                    header: t('trace.actions'),
                    cell: (row: TraceLinkItem) => (
                      <EndLink
                        link={row}
                        fromVersion={version}
                        label={row.kind}
                        onEnded={() => done(t('trace.ended'))}
                        onFailed={fail}
                      />
                    ),
                  },
                ]
              : []),
          ]}
          rows={outRows}
          rowKey={(row) => row.id}
          emptyText={t('trace.empty')}
          paging={
            out.data
              ? { page: outPage, size: 50, total: out.data.total ?? 0, onPage: setOutPage }
              : undefined
          }
        />
      </section>
      <section
        aria-label={t(own ? 'trace.incoming' : 'trace.incoming.record')}
        data-design-id={designIds?.down ?? 'PG-REQ-03:t-ref'}
      >
        <h2 className="mb-3 text-xl font-bold text-text-strong">
          {t(own ? 'trace.incoming' : 'trace.incoming.record')}
        </h2>
        <DataTable
          label={t(own ? 'trace.incoming.table' : 'trace.incoming.table.record')}
          columns={[
            {
              key: 'kind',
              header: t('trace.kind'),
              cell: (row) => (row.kind === '상위' ? t('trace.kind.lower') : row.kind),
            },
            {
              key: 'record',
              header: t('trace.from'),
              cell: (row) => <ReferencedRecord projectId={projectId} recordId={row.from_id} />,
            },
            {
              key: 'version',
              header: t('trace.version'),
              cell: (row) => (
                <span className="font-mono">{row.from_ver ?? t('trace.version.unknown')}</span>
              ),
            },
            {
              key: 'end',
              header: t('trace.actions'),
              cell: (row) => (
                <EndIncoming
                  projectId={projectId}
                  link={row}
                  label={row.kind}
                  onEnded={() => done(t('trace.ended'))}
                  onFailed={fail}
                />
              ),
            },
          ]}
          rows={inRows}
          rowKey={(row) => row.id}
          emptyText={t(own ? 'trace.incoming.empty' : 'trace.incoming.empty.record')}
          paging={
            incoming.data
              ? { page: inPage, size: 50, total: incoming.data.total ?? 0, onPage: setInPage }
              : undefined
          }
        />
      </section>
    </div>
  );
}
