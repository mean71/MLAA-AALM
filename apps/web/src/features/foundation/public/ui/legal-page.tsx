import { Link } from 'react-router';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { DocText } from '../../../../shared/ui/doc-text/doc-text';
import { Icon } from '../../../../shared/ui/icon/icon';
import { useLegalDocument } from '../api/notice';
import { serviceDay, upcomingVersion } from './upcoming-legal';
import { useConditionParams } from '../../../../shared/ui/list-conditions/use-condition-params';

type LegalPageKind = '이용약관' | '개인정보 처리방침';

/** 시행일 — 날짜만, 연-월-일(2026-11-20) */
function dateText(value: string): string {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 화면 설계 항목 ID — 이용약관 · 개인정보 처리방침이 같은 화면 틀을 쓴다 */
const DESIGN_IDS = {
  이용약관: {
    title: 'PG-PUB-02:title',
    ver: 'PG-PUB-02:f-ver',
    eff: 'PG-PUB-02:d-eff',
    body: 'PG-PUB-02:d-body',
    hist: 'PG-PUB-02:t-hist',
  },
  '개인정보 처리방침': {
    title: 'PG-PUB-03:title',
    ver: 'PG-PUB-03:f-ver',
    eff: 'PG-PUB-03:d-eff',
    body: 'PG-PUB-03:d-body',
    hist: 'PG-PUB-03:t-hist',
  },
} as const;

/** 보고 있는 판의 처지 — 시행 중 · 시행 예정 · 지난 버전 */
export function versionState(
  version: number,
  effectiveAt: string,
  current: number,
  now = Date.now(),
): 'current' | 'scheduled' | 'past' {
  if (new Date(effectiveAt).getTime() > now) return 'scheduled';
  return version === current ? 'current' : 'past';
}

const STATE_TEXT = {
  current: { label: 'legal.state.current', tone: 'success' },
  scheduled: { label: 'legal.state.scheduled', tone: 'info' },
  past: { label: 'legal.state.past', tone: 'neutral' },
} as const;

/**
 * 이용약관 · 개인정보 처리방침 — 지금 시행 중인 판의 본문과 변경 이력. 주소의 ?version=n이면 그 판.
 * 본문은 서비스 관리자가 게시한 고지 문서이고, 여기서는 읽기만 한다.
 */
export function LegalPage({ kind }: { kind: LegalPageKind }) {
  const [search, setSearch] = useConditionParams();
  const asked = Number(search.get('version'));
  const picked = Number.isInteger(asked) && asked > 0 ? asked : undefined;
  const current = useLegalDocument(kind);
  const chosen = useLegalDocument(kind, picked);
  const title = t(kind === '이용약관' ? 'publicFoot.terms' : 'publicFoot.privacy');
  const ids = DESIGN_IDS[kind];
  const pick = (version: number) => {
    const next = new URLSearchParams(search);
    if (current.data && version === current.data.version) next.delete('version');
    else next.set('version', String(version));
    setSearch(next);
  };

  let body;
  if (current.isPending || (picked !== undefined && chosen.isPending)) {
    body = (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-2">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  } else if (current.missing) {
    body = <p className="text-lg text-text-muted">{t('legal.empty')}</p>;
  } else if (current.failed || !current.data) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-lg">{t('legal.error')}</p>
        <Button onClick={() => void current.refetch()} busy={current.isFetching}>
          <Icon name="refresh" size="sm" />
          {t('common.retry')}
        </Button>
      </div>
    );
  } else if (picked !== undefined && (chosen.isError || !chosen.data)) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-lg">{t('legal.versionError')}</p>
        <Link to="?" className="text-lg text-text-link hover:underline">
          {t('legal.toCurrent')}
        </Link>
      </div>
    );
  } else {
    const doc = picked !== undefined && chosen.data ? chosen.data : current.data;
    const next = upcomingVersion(current.data.history, current.data.version);
    const state = STATE_TEXT[versionState(doc.version, doc.effective_at, current.data.version)];
    const versions = [
      ...new Set([current.data.version, ...(current.data.history ?? []).map((h) => h.version)]),
    ].sort((a, b) => b - a);
    const history = [...(current.data.history ?? [])].sort((a, b) => b.version - a.version);
    body = (
      <>
        {next && doc.version !== next.version ? (
          <p
            role="status"
            className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-card border border-surface-border bg-surface-raised p-3 text-md"
          >
            <Icon name="alert" size="sm" />
            {t('legal.upcoming', {
              kind,
              version: next.version,
              date: serviceDay(next.effectiveAt),
            })}
            <Button variant="text" onClick={() => pick(next.version)}>
              {t('legal.upcoming.view')}
            </Button>
          </p>
        ) : null}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label
            data-design-id={ids.ver}
            className="flex items-center gap-2 text-md text-text-muted"
          >
            {t('legal.version')}
            <select
              className="input h-8 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
              value={doc.version}
              onChange={(event) => pick(Number(event.target.value))}
            >
              {versions.map((version) => (
                <option key={version} value={version}>
                  {t('legal.option', { version })}
                </option>
              ))}
            </select>
          </label>
          <span data-design-id={ids.eff} className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={state.tone}>{t(state.label)}</StatusBadge>
            <span className="text-md text-text-subtle">
              {t('legal.effective', { date: dateText(doc.effective_at) })}
            </span>
          </span>
        </div>
        <div
          data-design-id={ids.body}
          className="mb-8 rounded-card border border-surface-border bg-surface-raised p-4 text-lg leading-body tablet:p-6"
        >
          <DocText text={doc.body} />
        </div>
        <h2 className="mb-3 text-xl font-bold text-text-strong">{t('legal.history')}</h2>
        <div data-design-id={ids.hist}>
          <DataTable
            label={t('legal.history')}
            rows={history}
            rowKey={(row) => String(row.version)}
            emptyText={t('legal.history.empty')}
            columns={[
              {
                key: 'version',
                header: t('legal.version'),
                cell: (row) => t('legal.option', { version: row.version }),
              },
              {
                key: 'effective',
                header: t('legal.col.effective'),
                cell: (row) => dateText(row.effective_at),
              },
              {
                key: 'summary',
                header: t('legal.col.summary'),
                cell: (row) => row.summary ?? t('legal.summary.none'),
              },
              {
                key: 'view',
                header: t('legal.col.view'),
                cell: (row) =>
                  row.version === doc.version ? (
                    <span className="text-text-subtle">{t('legal.viewing')}</span>
                  ) : (
                    <Button
                      variant="text"
                      aria-label={t('legal.view.of', { version: row.version })}
                      onClick={() => pick(row.version)}
                    >
                      {t('legal.view')}
                    </Button>
                  ),
              },
            ]}
          />
        </div>
      </>
    );
  }
  return (
    <div className="mx-auto w-full max-w-(--mlaa-size-content-max)">
      <h1 data-design-id={ids.title} className="mb-4 text-2xl font-bold text-text-strong">
        {title}
      </h1>
      {body}
    </div>
  );
}
