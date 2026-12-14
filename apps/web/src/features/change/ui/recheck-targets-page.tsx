import { useQ } from '../../../shared/api/queries.generated';

import { useRef, useState, type FormEvent } from 'react';

import type {
  GetApiV1MePermissionsResponse,
  GetProjectsProjectIdRecheckTargetsData,
} from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import {
  canDoIn,
  canWriteKind,
  useProjectPermissions,
} from '../../../shared/api/use-project-permissions';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button, IconButton } from '../../../shared/ui/base/button';
import { SelectField, TextareaField } from '../../../shared/ui/base/field';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../shared/ui/icon/icon';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import {
  closeRecheck,
  RECHECK_CLOSES,
  useRecheckRefresh,
  type Recheck,
  type RecheckClose,
} from '../api/rechecks';
import { formatWhen } from '../../../shared/lib/when';
import { knownCause, knownTarget, RecheckState, RecordLabel } from './recheck-table';
import { VersionCompare } from './version-compare';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

/** 닫기의 행위 — 영향받은 기록 종류의 쓰기 권한도 함께 있어야 한다 */
const CLOSE_ACTION = 'P-IMPACT-CLOSE';
const SIZES = [25, 50, 100] as const;
const OPEN = '열림';
/** 상태로 거르지 않음 — 열린 것과 닫힌 것을 함께 */
const ALL = '전체';
type State = typeof OPEN | RecheckClose | typeof ALL;
const STATES: readonly State[] = [OPEN, ...RECHECK_CLOSES, ALL];
type RecheckQuery = NonNullable<GetProjectsProjectIdRecheckTargetsData['query']>;

/**
 * 내가 이 줄을 닫을 수 있는가 — 닫기 행위와 영향받은 기록 종류의 쓰기 행위가 내 유효 권한에 둘 다 있을 때.
 * 영향받은 기록의 종류는 목록 줄에 실려 온다(줄마다 기록을 따로 읽지 않는다). 권한을 아직 읽는 중이면 undefined.
 */
function canClose(
  permissions: GetApiV1MePermissionsResponse | undefined,
  item: Recheck,
): boolean | undefined {
  if (!permissions || !item.target_kind) return undefined;
  return canDoIn(permissions, CLOSE_ACTION) && canWriteKind(permissions, item.target_kind);
}

/** 닫기의 실패 글 — 서버가 준 까닭을 그대로 */
function failureText(error: unknown): string {
  if (!(error instanceof HttpError)) return t('recheck.close.failed');
  const shape = problemShape(error);
  if (shape === 'stale-version') return t('recheck.close.stale');
  if (shape === 'action-blocked') return t('recheck.close.forbidden');
  return [error.detail ?? error.title, ...error.errors.map((item) => item.message)]
    .filter(Boolean)
    .join(' · ');
}

/**
 * 한 줄 닫기 — 줄 아래 펼친 자리에서. 해결 유형을 고르고 갱신함이면 갱신한 버전, 영향 없음이면 이유를 받는다.
 * 화면을 덮지 않는다. 실패하면 까닭을 닫기 칸 위에 보이고 고른 값을 그대로 둔다.
 * 닫기 단추는 권한이 없을 때와 보내는 중일 때만 꺼진다 — 빈 칸은 눌렀을 때 그 칸 아래에 알린다.
 */
function CloseForm({
  projectId,
  item,
  permissions,
  onDone,
  onCancel,
}: {
  projectId: string;
  item: Recheck;
  permissions: GetApiV1MePermissionsResponse | undefined;
  onDone: (close: RecheckClose) => void;
  onCancel: () => void;
}) {
  const targetId = item.target_id ?? '';
  const can = canClose(permissions, item);
  const [close, setClose] = useState<RecheckClose | ''>('');
  const [fixVersion, setFixVersion] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ type?: string; ver?: string; why?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);
  const refresh = useRecheckRefresh(projectId);
  // 갱신한 버전은 영향받은 기록의 버전 가운데 기대던 버전보다 새것에서 고른다 — 글로 적지 않는다
  const versions = useQ(
    'Q-0023-14',
    { path: { record_id: targetId }, query: { page: 1, size: 100 } },
    { enabled: close === '갱신함' && !!targetId, retry: false },
  );
  const newer = (versions.data?.items ?? [])
    .map((row) => row.ver ?? 0)
    .filter((ver) => ver > (item.target_ver ?? 0))
    .sort((a, b) => b - a);
  const blocked = can === false;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (blocked || can === undefined) return;
    const next: { type?: string; ver?: string; why?: string } = {};
    if (!close) next.type = t('recheck.close.typeRequired');
    if (close === '갱신함' && !fixVersion) next.ver = t('recheck.close.verRequired');
    if (close === '영향 없음' && !reason.trim()) next.why = t('recheck.close.whyRequired');
    setErrors(next);
    if (!close || next.ver || next.why) return;
    setBusy(true);
    setFailure(null);
    key.current ??= crypto.randomUUID();
    closeRecheck(
      {
        id: item.id ?? '',
        close,
        ...(close === '갱신함' ? { fixVersion: Number(fixVersion) } : {}),
        reason,
      },
      key.current,
    )
      .then(async () => {
        key.current = null;
        await refresh();
        onDone(close);
      })
      .catch((error: unknown) => {
        // 연결이 끊긴 것만 같은 요청 ID로 다시 보낸다 — 서버가 답한 실패는 새 요청으로
        if (error instanceof HttpError && error.status !== 0) key.current = null;
        setFailure(failureText(error));
      })
      .finally(() => setBusy(false));
  };
  const typeError = 'close-type-error-' + (item.id ?? '');
  return (
    <form
      aria-label={t('recheck.close.form')}
      noValidate
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
      className="flex flex-col gap-3 border-t border-surface-divider bg-surface-sunken p-3"
    >
      {failure ? (
        <p role="alert" className="text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      <fieldset data-design-id="PG-CHG-04:f-res" className="flex flex-col gap-2">
        <legend className="text-md font-semibold text-text-strong">
          {t('recheck.close.type')}
        </legend>
        <div
          role="radiogroup"
          aria-label={t('recheck.close.type')}
          aria-invalid={!!errors.type || undefined}
          aria-describedby={errors.type ? typeError : undefined}
          className="flex flex-wrap gap-4"
        >
          {RECHECK_CLOSES.map((value) => (
            <label key={value} className="flex items-center gap-2 text-lg text-text-default">
              <input
                type="radio"
                name={'close-' + (item.id ?? '')}
                className="size-4"
                checked={close === value}
                onChange={() => {
                  setClose(value);
                  setErrors({});
                }}
              />
              {value}
            </label>
          ))}
        </div>
        {errors.type ? (
          <p id={typeError} role="alert" className="text-md text-tone-danger-fg">
            {errors.type}
          </p>
        ) : null}
        <p className="text-md text-text-muted">{t('recheck.close.typeHelp')}</p>
      </fieldset>
      {close === '갱신함' ? (
        <div data-design-id="PG-CHG-04:f-ver" className="max-w-sm">
          <SelectField
            label={t('recheck.close.ver')}
            value={fixVersion}
            error={errors.ver}
            onChange={(event) => setFixVersion(event.target.value)}
          >
            <option value="">{t('recheck.close.verPick')}</option>
            {newer.map((ver) => (
              <option key={ver} value={String(ver)}>
                {t('recheck.close.verOption', { ver })}
              </option>
            ))}
          </SelectField>
          {versions.data && newer.length === 0 ? (
            <p className="mt-1 text-md text-text-muted">
              {t('recheck.close.noNewer', { ver: item.target_ver ?? 0 })}
            </p>
          ) : null}
        </div>
      ) : null}
      {close ? (
        <div data-design-id="PG-CHG-04:f-why">
          <TextareaField
            label={t('recheck.close.why')}
            optional={close !== '영향 없음'}
            maxLength={20000}
            rows={3}
            value={reason}
            error={errors.why}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      ) : null}
      <p data-design-id="PG-CHG-04:d-warn" className="text-md text-text-muted">
        {t('recheck.close.warn')}
      </p>
      {blocked ? <p className="text-md text-tone-warning-fg">{t('recheck.close.cannot')}</p> : null}
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="primary"
          data-design-id="PG-CHG-04:b-close"
          disabled={blocked || can === undefined}
          title={blocked ? t('recheck.close.cannot') : undefined}
          busy={busy}
          busyLabel={t('common.loading')}
        >
          {t('recheck.close.submit')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          data-design-id="PG-CHG-04:b-cancel"
          onClick={onCancel}
        >
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

/**
 * 재확인 대상 — 바뀐 것 때문에 다시 봐야 할 기록을 찾고, 다시 본 뒤 해결 유형 하나로 닫는다.
 * 처음에는 열린 것만 보인다. 기록에서 왔으면(?target_id=) 그 기록으로 거른 채 연다.
 * 줄이 여닫는 손잡이다 — 열린 줄을 누르면 그 아래에 닫기 칸이 펴지고 다시 누르면 접힌다.
 * 두 기록의 이름 · 상태별 수는 목록 조회 하나에 실려 온다(줄마다 기록을 따로 읽지 않는다).
 */
export function RecheckTargetsPage({ projectId }: { projectId: string }) {
  const [search, setSearch] = useConditionParams();
  const targetId = search.get('target_id') ?? undefined;
  const asked = search.get('state') as State | null;
  const state: State = asked && STATES.includes(asked) ? asked : OPEN;
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<(typeof SIZES)[number]>(50);
  const [opened, setOpened] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const permissions = useProjectPermissions(projectId);
  const people = useProjectPeople(projectId);
  const listQuery: RecheckQuery = { page, size };
  if (targetId) listQuery.target_id = targetId;
  if (state === ALL) listQuery.include_closed = true;
  else if (state !== OPEN) listQuery.close = state;
  const list = useQ(
    'Q-0047-02',
    { path: { project_id: projectId }, query: listQuery },
    { retry: false },
  );
  const setState = (next: State) => {
    const params = new URLSearchParams(search);
    if (next === OPEN) params.delete('state');
    else params.set('state', next);
    setSearch(params, { replace: true });
    setPage(1);
    setOpened(null);
  };
  const clearTarget = () => {
    const params = new URLSearchParams(search);
    params.delete('target_id');
    setSearch(params, { replace: true });
    setPage(1);
    setOpened(null);
  };
  type Row = Recheck & { key: string };
  const toggle = (row: Row) => {
    if (row.close) return;
    setNotice(null);
    setOpened(opened === row.key ? null : row.key);
  };
  const closedColumns: Column<Row>[] =
    state === OPEN
      ? []
      : [
          { key: 'state', header: t('chg.col.status'), cell: (row) => <RecheckState item={row} /> },
          { key: 'reason', header: t('recheck.col.reason'), cell: (row) => row.reason ?? '' },
          {
            key: 'by',
            header: t('recheck.col.by'),
            cell: (row) => (row.by_id ? personLabel(people, row.by_id) : ''),
          },
          {
            key: 'at',
            header: t('recheck.col.at'),
            cell: (row) => formatWhen(row.recheck_target_at),
          },
        ];
  const columns: Column<Row>[] = [
    {
      key: 'cause',
      header: t('recheck.col.cause'),
      cell: (row) => (
        <span className="flex items-start gap-1">
          {row.close ? (
            <span aria-hidden="true" className="inline-block size-6 shrink-0" />
          ) : (
            <IconButton
              label={opened === row.key ? t('recheck.row.fold') : t('recheck.row.unfold')}
              aria-expanded={opened === row.key}
              className="-my-1 -ml-2"
              onClick={() => toggle(row)}
            >
              <Icon name={opened === row.key ? 'chevronDown' : 'chevronRight'} size="sm" />
            </IconButton>
          )}
          <RecordLabel
            projectId={projectId}
            recordId={row.cause_rec_id ?? ''}
            known={knownCause(row)}
          />
        </span>
      ),
    },
    {
      key: 'causeVer',
      header: t('recheck.col.causeVer'),
      cell: (row) => <span className="font-mono">{row.cause_ver}</span>,
    },
    {
      key: 'target',
      header: t('recheck.col.target'),
      cell: (row) => (
        <RecordLabel
          projectId={projectId}
          recordId={row.target_id ?? ''}
          known={knownTarget(row)}
        />
      ),
    },
    {
      key: 'targetVer',
      header: t('recheck.col.targetVer'),
      cell: (row) => <span className="font-mono">{row.target_ver}</span>,
    },
    {
      key: 'via',
      header: t('recheck.col.via'),
      cell: (row) => row.via_kind,
      className: 'whitespace-nowrap',
    },
    ...(state === OPEN || state === ALL
      ? [
          {
            key: 'can',
            header: t('recheck.col.can'),
            cell: (row: Row) => {
              if (row.close) return <span className="text-text-muted">{t('recheck.can.na')}</span>;
              const can = canClose(permissions.data, row);
              if (can === undefined) return <span>…</span>;
              return <span>{can ? t('recheck.can.yes') : t('recheck.can.no')}</span>;
            },
          },
        ]
      : []),
    ...closedColumns,
  ];
  const rows = list.data?.items?.map((item, index) => ({ ...item, key: item.id ?? String(index) }));
  const counted = (name: string) =>
    list.data?.state_counts?.find((item) => item.state === name)?.count ?? 0;
  return (
    <div data-screen-id="PG-CHG-04">
      <PageHead title={t('page.rechecks.title')} titleDesignId="PG-CHG-04:title" />
      {list.data?.state_counts ? (
        <p className="-mt-2 mb-3 text-md text-text-muted">
          {t('recheck.page.counts', {
            open: counted(OPEN),
            updated: counted('갱신함'),
            none: counted('영향 없음'),
            held: counted('보류'),
            cancelled: counted('취소'),
          })}
        </p>
      ) : null}
      <div data-design-id="PG-CHG-04:q" className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-48">
          <SelectField
            label={t('recheck.page.state')}
            value={state}
            onChange={(event) => setState(event.target.value as State)}
          >
            {STATES.map((value) => (
              <option key={value} value={value}>
                {value === ALL ? t('recheck.page.stateAll') : value}
              </option>
            ))}
          </SelectField>
        </div>
        {targetId ? (
          <p className="flex items-center gap-2 text-md text-text-default">
            <span>{t('recheck.page.forRecord')}</span>
            <RecordLabel projectId={projectId} recordId={targetId} />
            <Button type="button" variant="text" onClick={clearTarget}>
              {t('recheck.page.clearRecord')}
            </Button>
          </p>
        ) : null}
      </div>
      {notice ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          {notice}
        </p>
      ) : null}
      {list.error ? (
        <ErrorState
          error={list.error}
          title={t('recheck.failed')}
          onRetry={() => void list.refetch()}
        />
      ) : (
        <div data-design-id="PG-CHG-04:t-flag">
          <DataTable
            label={t('recheck.page.table')}
            columns={columns}
            rows={rows}
            rowKey={(row) => row.key}
            emptyText={t('recheck.page.empty')}
            onRowClick={toggle}
            selectedKey={opened ?? undefined}
            expandedRow={(row) =>
              opened === row.key && !row.close ? (
                <>
                  {/* 무엇이 달라져 다시 봐야 하는지 — 원인 기록의 앞 버전과 바뀐 버전 */}
                  <VersionCompare
                    recordId={row.cause_rec_id ?? ''}
                    latest={row.cause_ver ?? 1}
                    projectId={projectId}
                    designIds={{ compare: 'PG-CHG-04:d-cmp' }}
                  />
                  <CloseForm
                    projectId={projectId}
                    item={row}
                    permissions={permissions.data}
                    onCancel={() => setOpened(null)}
                    onDone={(close) => {
                      setOpened(null);
                      setNotice(t('recheck.close.done', { close }));
                    }}
                  />
                </>
              ) : null
            }
            paging={
              list.data
                ? {
                    page,
                    size,
                    total: list.data.total ?? 0,
                    showRange: true,
                    onPage: setPage,
                    sizes: SIZES,
                    onSize: (next) => {
                      setSize(next as (typeof SIZES)[number]);
                      setPage(1);
                    },
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
