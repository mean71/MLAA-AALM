import { useDocumentSection, DECISION_FORM, FORM, TRACE_FORM, type Section } from '../api/document';
import { useQ } from '../../../shared/api/queries.generated';

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ProjectExportItem } from './project-export-item';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { formatDay, formatWhen, isIsoTime } from '../../../shared/lib/when';

type Source = NonNullable<NonNullable<Section['rows']>[number]['sources']>[string][number];

/** 종이 위 표의 칸 — 문서는 화면 표가 아니라 종이 양식이라 얇은 선과 머리 바탕만 쓴다 */
// 종이는 화면 테마와 무관하게 늘 밝다 — 종이 전용 토큰만 쓴다
const PAPER_CELL = 'border border-paper-border px-3 py-2 text-left align-top';
const PAPER_HEAD = 'border border-paper-border bg-paper-header-bg px-3 py-2 text-left font-bold';
/** 절 표의 칸 — 한글은 낱말 단위로만 꺾는다(글자마다 꺾이지 않게), 여백은 머리 칸보다 좁게 */
const TABLE_CELL =
  'border border-paper-border px-2 py-1.5 align-top break-keep [overflow-wrap:break-word]';
const TABLE_HEAD =
  'border border-paper-border bg-paper-header-bg px-2 py-1.5 align-bottom font-bold break-keep [overflow-wrap:break-word]';

/**
 * 칸의 원천(기록 · 버전 · 승인 여부) — 종이에 찍히는 양식 칸이 아니다. 화면에서는 줄에 올릴 때만 보이고 인쇄에는 들지 않는다.
 * 읽어 주기에는 늘 남는다.
 */
function Sources({ sources }: { sources: readonly Source[] | undefined }) {
  return sources?.length ? (
    <ul
      aria-label={t('doc.sources')}
      className="sr-only mt-1 text-sm text-paper-muted group-hover:not-sr-only print:hidden"
    >
      {sources.map((source, index) => (
        <li key={index}>
          {t('doc.source', { no: source.no, version: source.version })}
          {' · '}
          {t(
            source.approved === undefined
              ? 'doc.source.unknown'
              : source.approved
                ? 'doc.source.approved'
                : 'doc.source.draft',
          )}
        </li>
      ))}
    </ul>
  ) : null;
}

/** 칸 값 — 서버가 형식 없이 보낸 시각(ISO 8601)은 화면 공통 날짜 꼴로(촘촘한 표는 날짜만 — 한 줄에 들게) */
function cellText(value: string, dense = false): string {
  return isIsoTime(value) ? (dense ? formatDay(value) : formatWhen(value)) : value;
}

/**
 * 촘촘한 절 표(요구사항 정의서) — 열이 많아 종이 폭에 들도록 작은 글 · 좁은 여백.
 * 머리는 낱말 단위로 두 줄까지, 수 열은 머리 글자 폭만, 번호 · 날짜는 꺾지 않는다.
 */
const DENSE_CELL = 'border border-paper-border px-1 py-1 align-top break-keep';
const DENSE_HEAD =
  'border border-paper-border bg-paper-header-bg px-1 py-1 align-bottom font-bold break-keep';
/** 값이 짧은 열 — 낱말이 글자마다 꺾이지 않게 한 줄로 둔다(제목 · 적용 분야만 꺾는다) */
const SHORT_COLUMNS = new Set([
  'no',
  'class',
  'release',
  'status',
  'version',
  'criteria',
  'tasks',
  'decisions',
  'open_change_requests',
  'stale_links',
  'updated_at',
]);
/** 머리를 두 줄 안에 — 머리 글자 수의 반쯤을 열의 최소 폭으로 */
const headWidth = (title: string) => ({ minWidth: `${Math.ceil(title.length / 2) + 0.5}em` });
const DENSE_SHAPE = {
  number: 'text-center whitespace-nowrap',
  code: 'text-left whitespace-nowrap',
  time: 'text-left whitespace-nowrap',
  text: 'text-left whitespace-pre-wrap',
} as const;
/** 종이 위 열 머리를 짧은 낱말로 — 풀이는 문서 끝 일러두기에 */
const DENSE_TITLES: Readonly<Record<string, string>> = { moscow: '중요도' };

/** 열의 모양 — 모든 줄이 수이면 좁게 가운데, 기록 번호 · 시각이면 꺾지 않음, 그 밖은 글 */
function columnShape(rows: Section['rows'], key: string): 'number' | 'code' | 'time' | 'text' {
  const values = (rows ?? []).map((row) => row.cells[key]).filter((value) => !!value);
  if (values.length && values.every((value) => /^\d+$/.test(value!))) return 'number';
  if (values.length && values.every((value) => /^[A-Z]+-\d+$/.test(value!))) return 'code';
  if (values.length && values.every((value) => isIsoTime(value!))) return 'time';
  return 'text';
}

const SHAPE_CLASS = {
  number: 'w-14 text-center whitespace-nowrap',
  code: 'text-left whitespace-nowrap',
  time: 'text-left whitespace-nowrap',
  text: 'text-left whitespace-pre-wrap',
} as const;

/** 기록 번호 · 이어진 기록 · 상태처럼 낱말이 꺾이면 읽기 어려운 열의 최소 폭(추적표) */
const WIDE_COLUMNS: Readonly<Record<string, string>> = {
  no: ' whitespace-nowrap',
  related: ' min-w-60',
  state: ' min-w-28',
  verify: ' min-w-24',
  note: ' min-w-40',
};

/** 칸의 글이 기록을 가리키는 열 — 원천이 요구이면 그 요구의 상세(주인 화면)로 가는 길을 단다 */
const RECORD_COLUMNS = new Set(['no', 'related']);

/**
 * 칸 글 — 기록을 가리키는 열이면 글의 줄마다 원천 배열의 같은 차례 기록으로 잇는다(여러 기록이 모이는 칸은 글의 차례가 원천의 차례다).
 * 종이 위 글은 그대로 두고 링크 모양만 더한다.
 */
function CellValue({
  text,
  columnKey,
  sources,
  projectId,
}: {
  text: string;
  columnKey: string;
  sources: readonly Source[] | undefined;
  projectId: string;
}) {
  if (!text || !RECORD_COLUMNS.has(columnKey) || !sources?.length) return <>{text}</>;
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, index) => {
        const source = sources[index];
        return (
          <span key={index} className="block">
            {source?.kind === '요구' ? (
              <Link
                to={`/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(source.record_id)}`}
                // 종이 안은 종이 토큰만 — 링크 색 토큰이 종이에 없어 글 색 그대로 밑줄로만 가르고, 인쇄에서는 밑줄도 뺀다
                className="text-paper-text underline decoration-paper-muted underline-offset-2 hover:decoration-paper-text print:no-underline"
              >
                {line}
              </Link>
            ) : (
              line
            )}
          </span>
        );
      })}
    </>
  );
}

/** 긴 표는 해당 절의 커서로만 더 읽는다. 문서의 원천 버전을 지금 기록으로 바꾸지 않는다. */
function DocumentSection({
  initial,
  projectId,
  form,
  optional = {},
  figure,
  dense = false,
}: {
  initial: Section;
  projectId: string;
  form: string;
  /** 절 머리 아래에 그릴 그림(그 절을 그릴 수 있는 양식만) */
  figure?: (section: Section) => ReactNode;
  /** 화면에서만 켜는 열 — 열쇠 → 켰는가. 끈 열은 빼고, 켠 열도 인쇄에는 넣지 않는다 */
  optional?: Readonly<Record<string, boolean>>;
  /** 촘촘한 표(열이 많은 정의서) */
  dense?: boolean;
}) {
  const { section: loaded, busy, error, more } = useDocumentSection(initial, projectId, form);
  const section = {
    ...loaded,
    columns: (loaded.columns ?? []).filter((column) => optional[column.key] !== false),
  };
  const screenOnly = (key: string) => (key in optional ? ' print:hidden' : '');
  const shapes = Object.fromEntries(
    (section.columns ?? []).map((column) => [column.key, columnShape(section.rows, column.key)]),
  );
  return (
    <section id={'document-' + section.id} className="mb-8 scroll-mt-4" aria-busy={busy}>
      <h2 className="mb-3 border-b border-paper-border pb-2 text-xl font-bold">{section.title}</h2>
      {section.not_applicable_reason ? <p>{section.not_applicable_reason}</p> : null}
      {figure ? figure(section) : null}
      {section.kind === '글' ? (
        <>
          <p className="whitespace-pre-wrap">{section.text || t('doc.unwritten')}</p>
          <Sources sources={section.text_sources} />
        </>
      ) : section.kind === '표' ? (
        <div className="overflow-x-auto">
          <table
            aria-label={section.title}
            className={
              'w-full border-collapse ' + (dense ? 'text-xs [overflow-wrap:normal]' : 'text-md')
            }
          >
            <thead>
              <tr>
                {(section.columns ?? []).map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    title={dense && DENSE_TITLES[column.key] ? column.title : undefined}
                    style={
                      dense && column.key !== 'title' && column.key !== 'no'
                        ? headWidth(DENSE_TITLES[column.key] ?? column.title)
                        : undefined
                    }
                    className={
                      dense
                        ? DENSE_HEAD +
                          ' ' +
                          DENSE_SHAPE[shapes[column.key] ?? 'text'] +
                          (column.key === 'title' ? ' min-w-32' : '') +
                          (column.key === 'no' || shapes[column.key] === 'time'
                            ? ' whitespace-nowrap'
                            : '')
                        : TABLE_HEAD +
                          ' ' +
                          SHAPE_CLASS[shapes[column.key] ?? 'text'] +
                          (column.key === 'title' ? ' min-w-56' : '') +
                          (WIDE_COLUMNS[column.key] ?? '') +
                          screenOnly(column.key)
                    }
                  >
                    {(dense && DENSE_TITLES[column.key]) || column.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(section.rows ?? []).length ? (
                section.rows?.map((row, index) => (
                  <tr key={index} className="group">
                    {(section.columns ?? []).map((column) => (
                      <td
                        key={column.key}
                        className={
                          dense
                            ? DENSE_CELL +
                              ' ' +
                              DENSE_SHAPE[shapes[column.key] ?? 'text'] +
                              (SHORT_COLUMNS.has(column.key) ? ' whitespace-nowrap' : '')
                            : TABLE_CELL +
                              ' ' +
                              SHAPE_CLASS[shapes[column.key] ?? 'text'] +
                              screenOnly(column.key)
                        }
                      >
                        {cellText(row.cells[column.key] ?? '', dense) ? (
                          <CellValue
                            text={cellText(row.cells[column.key] ?? '', dense)}
                            columnKey={column.key}
                            sources={row.sources?.[column.key]}
                            projectId={projectId}
                          />
                        ) : (
                          row.empty_reasons?.[column.key] || t('doc.emptyCell')
                        )}
                        <Sources sources={row.sources?.[column.key]} />
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={section.columns?.length || 1} className={PAPER_CELL + ' py-6'}>
                    {t('doc.unwritten')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p>{t('doc.figure.unavailable')}</p>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-tone-danger-fg">
          {t('doc.more.failed')}
        </p>
      ) : null}
      {section.next_cursor ? (
        <Button
          className="mt-3"
          busy={busy}
          busyLabel={t('common.loading')}
          onClick={() => void more()}
        >
          {t('doc.more')}
        </Button>
      ) : null}
    </section>
  );
}

/** 값이 없는 칸의 수 — 미정 · 미연결 · 해당 없음(검토함)으로 비어 있는 칸 */
function missingCells(data: DocumentView): number {
  return data.sections.reduce(
    (sum, section) =>
      sum +
      (section.rows ?? []).reduce(
        (inner, row) => inner + Object.keys(row.empty_reasons ?? {}).length,
        0,
      ),
    0,
  );
}

/** 종이의 첫 쪽 — 제 · 개정 이력과 두 줄짜리 머리 칸 */
function PaperHead({ data, screenId }: { data: DocumentView; screenId: ScreenId }) {
  const date = new Date(data.generated_at).toLocaleDateString('ko-KR');
  return (
    <header className="mb-8">
      <h2 className="mb-2 text-lg font-bold">{t('doc.rev.title')}</h2>
      <table
        aria-label={t('doc.rev.title')}
        data-design-id={screenId === 'PG-TRC-02' ? 'PG-TRC-02:d-rev' : 'PG-REQ-12:d-rev'}
        className="mb-6 w-full border-collapse text-md"
      >
        <thead>
          <tr>
            {(
              [
                'doc.rev.date',
                'doc.rev.version',
                'doc.rev.author',
                'doc.rev.approver',
                'doc.rev.body',
              ] as const
            ).map((key) => (
              <th key={key} scope="col" className={PAPER_HEAD}>
                {t(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={5} className={PAPER_CELL}>
              {t('doc.rev.none')}
            </td>
          </tr>
        </tbody>
      </table>
      <table
        aria-label={t('doc.headbox')}
        data-design-id={screenId === 'PG-TRC-02' ? 'PG-TRC-02:d-headbox' : 'PG-REQ-12:d-headbox'}
        className="w-full border-collapse text-md"
      >
        <tbody>
          <tr>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.output')}
            </th>
            <td className={PAPER_CELL}>{data.form_name}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.system')}
            </th>
            <td className={PAPER_CELL}>{data.project_name}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.subsystem')}
            </th>
            <td className={PAPER_CELL}>{t('doc.scope.all')}</td>
          </tr>
          <tr>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.stage')}
            </th>
            <td className={PAPER_CELL}>{t('doc.emptyCell')}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.date')}
            </th>
            <td className={PAPER_CELL}>{date}</td>
            <th scope="row" className={PAPER_HEAD}>
              {t('doc.head.version')}
            </th>
            <td className={PAPER_CELL}>{t('doc.review')}</td>
          </tr>
        </tbody>
      </table>
      {data.review_copy ? <p className="mt-2 text-md">{t('doc.unapproved')}</p> : null}
    </header>
  );
}

/** 승인란 — 작성 · 검토 · 승인. 확정본을 낼 때 찍히므로 검토본에서는 비어 있다 */
export function SignBox({ screenId }: { screenId: ScreenId }) {
  return (
    <table
      aria-label={t('doc.sign')}
      data-design-id={screenId === 'PG-TRC-02' ? 'PG-TRC-02:d-sign' : 'PG-REQ-12:d-sign'}
      className="mt-8 w-full border-collapse text-md"
    >
      <thead>
        <tr>
          {(['doc.sign.role', 'doc.sign.name', 'doc.sign.date', 'doc.sign.mark'] as const).map(
            (key) => (
              <th key={key} scope="col" className={PAPER_HEAD}>
                {t(key)}
              </th>
            ),
          )}
        </tr>
      </thead>
      <tbody>
        {(['doc.sign.write', 'doc.sign.review', 'doc.sign.approve'] as const).map((key) => (
          <tr key={key}>
            <th scope="row" className={PAPER_HEAD}>
              {t(key)}
            </th>
            <td className={PAPER_CELL} />
            <td className={PAPER_CELL} />
            <td className={PAPER_CELL} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type ScreenId = 'PG-REQ-12' | 'PG-TRC-02';

/** 화면마다 다는 설계 항목 ID — 검사가 글자 그대로 찾도록 화면마다 적어 둔다 */
const IDS = {
  'PG-REQ-12': {
    title: 'PG-REQ-12:title',
    mark: 'PG-REQ-12:mark',
    ident: 'PG-REQ-12:d-ident',
    toc: 'PG-REQ-12:d-toc',
    body: 'PG-REQ-12:d-doc',
    missing: 'PG-REQ-12:n-miss',
    need: 'PG-REQ-12:t-need',
    exp: 'PG-REQ-12:b-exp',
  },
  'PG-TRC-02': {
    title: 'PG-TRC-02:title',
    mark: 'PG-TRC-02:mark',
    ident: 'PG-TRC-02:d-ident',
    toc: 'PG-TRC-02:d-toc',
    body: 'PG-TRC-02:t-mx',
    missing: 'PG-TRC-02:n-miss',
    need: 'PG-TRC-02:t-need',
    exp: 'PG-TRC-02:b-exp',
  },
} as const;

/** 추적표의 더 보일 열 — 양식(종이)의 고정 열이 아니라 화면에서만 켜는 열 */
const OPTIONAL_COLUMNS = [{ key: 'related', label: 'trace.doc.related' }] as const;

/** 추적표 요약의 미추적 항목 — 요구 목록의 「없음 n」과 같은 이름 · 같은 값 */
const GAPS = ['검증 방법 없음', '시험 케이스 없음', '받은 설계 없음'] as const;
const STALE_KEYS = ['낡은 버전 참조', '낡은 연결'] as const;

/**
 * 추적표의 요약 — 미추적 항목마다 요구 수(누르면 그 요구만 거른 요구사항 목록 — 채우는 곳)와 낡은 버전 참조 수.
 * 수는 연결이 있는가만 센다는 것을 늘 적는다.
 */
function TraceSummary({ data, projectId }: { data: DocumentView; projectId: string }) {
  const summary = data.summary ?? {};
  return (
    <section
      aria-label={t('trace.doc.gaps')}
      className="flex max-w-5xl flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div data-design-id="PG-TRC-02:t-gapkind" className="flex flex-col gap-2">
        <h2 className="text-lg font-bold text-text-strong">{t('trace.doc.gaps')}</h2>
        <p className="text-md text-text-muted">{t('trace.doc.gapsHint')}</p>
        <ul className="flex flex-wrap gap-2">
          {GAPS.map((gap) => (
            <li key={gap}>
              <Link
                to={`/projects/${encodeURIComponent(projectId)}/requirements?only=${encodeURIComponent(gap)}`}
                className="inline-flex h-8 items-center rounded-md border border-surface-border-strong px-3 text-md text-text-link underline"
              >
                {gap} {summary[gap] ?? 0}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <p data-design-id="PG-TRC-02:n-stale" className="text-md">
        <span className="mr-2 font-semibold text-text-strong">{t('trace.doc.stale')}</span>
        {(summary['낡은 버전 참조'] ?? 0) > 0 ? (
          <StatusBadge tone="warning">
            {t('trace.doc.staleValue', {
              requirements: summary['낡은 버전 참조'] ?? 0,
              links: summary['낡은 연결'] ?? 0,
            })}
          </StatusBadge>
        ) : (
          t('trace.doc.staleValue', { requirements: 0, links: 0 })
        )}
      </p>
      <p className="text-md text-text-muted">{t('trace.doc.countsOnlyLinks')}</p>
    </section>
  );
}

/**
/**
 * 문서 양식 보기의 틀 — 서버가 양식 정의(종류 · 열 · 묶는 기준)나 양식 고유 계산으로 그린 문서를 종이 모양으로 읽는다. 저장 동작은 없다.
 * 왼쪽 칸: 머리(문서 상태) · 문서 도구 · 절 차례. 오른쪽: (추적표는 요약) · 종이(제 · 개정 이력 · 머리 칸 · 절 · 승인란). 종이 아래: 발행 준비.
 * 내보내기는 이 프로젝트 전체(JSON) 하나만 둔다. 서버에 없는 구성 고르기 · 범위 · 확정본 · 인쇄 · 발행은 두지 않는다.
 */
export function DocumentFormPage({
  projectId,
  form,
  back,
  screenId = 'PG-REQ-12',
  figure,
  composition,
}: {
  projectId: string;
  /** 양식(서버 양식의 이름) */
  form: string;
  /** 문서를 연 목록으로 */
  back: { to: string; label: string };
  /** 설계 항목 ID를 다는 화면 */
  screenId?: ScreenId;
  /** 절마다 종이에 함께 그릴 그림(양식이 그림 절을 가질 때) */
  figure?: (section: Section) => ReactNode;
  /** 문서 도구 맨 위의 「구성」 고름 */
  composition?: ReactNode;
}) {
  const ids = IDS[screenId];
  const trace = screenId === 'PG-TRC-02';
  // 화면에서만 켜는 열 — 기본은 꺼 둔다(양식의 고정 열이 아니다)
  const [optional, setOptional] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(OPTIONAL_COLUMNS.map(({ key }) => [key, false])),
  );
  const document = useQ('Q-0046-01', { path: { project_id: projectId, form } });
  // 보기 — 문서(종이) · 표(같은 조회를 화면 표로). 요구사항 정의서만
  const [view, setView] = useState<'문서' | '표'>('문서');
  if (document.isError && !document.data) {
    if (
      document.error instanceof HttpError &&
      ['not-found', 'action-blocked'].includes(problemShape(document.error))
    ) {
      return <NotFoundState onHome={() => window.location.assign('/')} />;
    }
    return (
      <ErrorState
        error={document.error}
        title={t('doc.failed')}
        onRetry={() => void document.refetch()}
        retrying={document.isFetching}
      />
    );
  }
  if (!document.data)
    return (
      <div role="status" aria-label={t('common.loading')}>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  const data = document.data;
  const missing = missingCells(data);
  const checks = data.publish_checks ?? [];
  // 추적표의 미추적 항목 · 낡음 수는 요약 칸에 — 식별 줄에는 나머지 셈만
  const shownInSummary: readonly string[] = trace ? [...GAPS, ...STALE_KEYS] : [];
  const base = '/projects/' + encodeURIComponent(projectId);
  const dense = screenId === 'PG-REQ-12';
  const asTable = dense && view === '표';
  const hasPriority = data.sections.some((section) =>
    (section.columns ?? []).some((column) => column.key === 'moscow'),
  );
  return (
    <div data-screen-id={screenId}>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-md">
        <Link to={back.to} className="text-text-link underline">
          {back.label}
        </Link>
        {trace ? (
          <Link to={base + '/documents/requirements'} className="text-text-link underline">
            {t('doc.toRequirementsDocument')}
          </Link>
        ) : null}
      </p>
      <div className={dense ? 'mt-2' : 'body-split mt-2'}>
        <div
          className={
            dense
              ? 'grid items-start gap-4 wide:grid-cols-[13rem_minmax(0,1fr)]'
              : 'split-pair split-toc'
          }
        >
          <aside aria-label={t('doc.tools')} className="flex w-full shrink-0 flex-col gap-4">
            {composition}
            <header className="flex flex-col gap-2">
              <h1 data-design-id={ids.title} className="text-2xl font-bold text-text-strong">
                {data.form_name}
              </h1>
              <p data-design-id={ids.mark}>
                <StatusBadge tone="warning">{t('doc.review')}</StatusBadge>
              </p>
            </header>
            <dl
              data-design-id={ids.ident}
              className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-md"
            >
              <dt className="text-text-muted">{t('doc.tool.form')}</dt>
              <dd className="text-text-strong">{data.form_name}</dd>
              <dt className="text-text-muted">{t('doc.tool.scope')}</dt>
              <dd className="text-text-strong">{t('doc.scope.all')}</dd>
              <dt className="text-text-muted">{t('doc.tool.version')}</dt>
              <dd className="text-text-strong">{t('doc.version.now')}</dd>
              <dt className="text-text-muted">{t('doc.generated')}</dt>
              <dd className="text-text-strong">{formatWhen(data.generated_at)}</dd>
              {Object.entries(data.summary ?? {})
                .filter(([name]) => !shownInSummary.includes(name))
                .map(([name, value]) => (
                  <div key={name} className="contents">
                    <dt className="text-text-muted">{name}</dt>
                    <dd className="font-mono text-text-strong">{value}</dd>
                  </div>
                ))}
              {Object.entries(data.filters ?? {}).map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-text-muted">{name}</dt>
                  <dd className="text-text-strong">{value}</dd>
                </div>
              ))}
            </dl>
            {dense ? (
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="radiogroup"
                  aria-label="보기"
                  data-design-id="PG-REQ-12:view"
                  className="inline-flex overflow-hidden rounded-md border border-surface-border-strong"
                >
                  {(['문서', '표'] as const).map((value) => (
                    <label
                      key={value}
                      className={
                        'flex h-8 cursor-pointer items-center px-3 text-md ' +
                        (view === value
                          ? 'bg-state-selected font-semibold text-text-strong'
                          : 'bg-surface-raised text-text-default')
                      }
                    >
                      <input
                        type="radio"
                        name="document-view"
                        className="sr-only"
                        checked={view === value}
                        onChange={() => setView(value)}
                      />
                      {value}
                    </label>
                  ))}
                </div>
                <Button data-design-id="PG-REQ-12:b-print" onClick={() => window.print()}>
                  인쇄 미리보기
                </Button>
              </div>
            ) : null}
            <ProjectExportItem
              projectId={projectId}
              projectName={data.project_name}
              designId={ids.exp}
            />
            <nav aria-label={t('doc.toc')} data-design-id={ids.toc}>
              <h2 className="mb-2 text-lg font-bold text-text-strong">{t('doc.toc')}</h2>
              <ul className="space-y-2">
                {data.sections.map((section) => (
                  <li key={section.id}>
                    <a href={'#document-' + section.id} className="text-text-link underline">
                      {section.title}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="#document-ready" className="text-text-link underline">
                    {t('doc.ready')}
                  </a>
                </li>
              </ul>
            </nav>
            {trace ? (
              <fieldset data-design-id="PG-TRC-02:optcols" className="flex flex-col gap-1">
                <legend className="mb-1 text-lg font-bold text-text-strong">
                  {t('trace.doc.optcols')}
                </legend>
                <p className="text-md text-text-muted">{t('trace.doc.optcolsHint')}</p>
                {OPTIONAL_COLUMNS.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 text-md text-text-default">
                    <input
                      type="checkbox"
                      checked={optional[key] === true}
                      onChange={(event) =>
                        setOptional({ ...optional, [key]: event.target.checked })
                      }
                    />
                    {t(label)}
                  </label>
                ))}
              </fieldset>
            ) : form !== FORM ? null : (
              <p className="text-md">
                <Link
                  data-design-id="PG-REQ-12:l-trc"
                  to={base + '/traceability/document'}
                  className="text-text-link underline"
                >
                  {t('doc.toTrace')}
                </Link>
              </p>
            )}
          </aside>
          <div className="flex min-w-0 flex-col gap-4">
            {trace ? <TraceSummary data={data} projectId={projectId} /> : null}
            <article
              aria-label={data.form_name}
              className={
                asTable
                  ? 'w-full min-w-0 rounded-card border border-surface-border bg-surface-raised p-4 text-text-default'
                  : 'w-full min-w-0 border border-paper-border bg-paper-bg p-5 text-paper-text shadow-sm ' +
                    (dense ? 'tablet:p-4' : 'max-w-5xl tablet:p-8')
              }
            >
              {asTable ? null : <PaperHead data={data} screenId={screenId} />}
              {data.sections.length ? (
                <div data-design-id={ids.body}>
                  {data.sections.map((section) => (
                    <DocumentSection
                      key={section.id + ':' + data.generated_at}
                      initial={section}
                      projectId={projectId}
                      form={form}
                      optional={trace ? optional : undefined}
                      figure={figure}
                      dense={dense}
                    />
                  ))}
                </div>
              ) : (
                <p>{t('doc.unwritten')}</p>
              )}
              {dense && hasPriority ? (
                <p className="mt-2 text-sm">
                  일러두기 — 중요도: 필수 · 권장 · 선택 · 제외. 수용 기준 줄 가운데 가장 높은 것
                </p>
              ) : null}
              {asTable ? null : <SignBox screenId={screenId} />}
            </article>
            <section
              id="document-ready"
              aria-label={t('doc.ready')}
              className="max-w-5xl scroll-mt-4 rounded-card border border-surface-border bg-surface-raised p-4"
            >
              <h2 className="mb-2 text-lg font-bold text-text-strong">{t('doc.ready')}</h2>
              <p className="mb-2 text-md" data-design-id={ids.missing}>
                {t('doc.missing', { n: missing })}
              </p>
              {checks.length ? (
                <ul
                  aria-label={t('doc.need')}
                  data-design-id={ids.need}
                  className="flex flex-col gap-1 text-md"
                >
                  {checks.map((check, index) => (
                    <li key={index}>
                      {check.source
                        ? t('doc.source', { no: check.source.no, version: check.source.version }) +
                          ' · '
                        : ''}
                      {check.message ?? t('doc.emptyCell')}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-md text-text-muted" data-design-id={ids.need}>
                  {t('doc.need.none')}
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 요구 목록으로 돌아가는 길 — 요구에서 연 문서가 함께 쓴다 */
function toRequirements(projectId: string) {
  return {
    to: '/projects/' + encodeURIComponent(projectId) + '/requirements',
    label: t('page.requirements.title'),
  };
}

/** 요구사항 정의서 */
export function RequirementsDocumentPage({ projectId }: { projectId: string }) {
  return <DocumentFormPage projectId={projectId} form={FORM} back={toRequirements(projectId)} />;
}

/** 요구사항 추적표 — 요구마다 이어진 것과 비어 있는 것. 칸의 요구 번호에서 그 요구의 상세로 간다 */
export function TraceDocumentPage({ projectId }: { projectId: string }) {
  return (
    <DocumentFormPage
      projectId={projectId}
      form={TRACE_FORM}
      back={toRequirements(projectId)}
      screenId="PG-TRC-02"
    />
  );
}

/** 의사결정 관리대장 — 결정 대장과 결정마다의 본문 */
export function DecisionsDocumentPage({ projectId }: { projectId: string }) {
  return (
    <DocumentFormPage
      projectId={projectId}
      form={DECISION_FORM}
      back={{
        to: '/projects/' + encodeURIComponent(projectId) + '/decisions',
        label: '결정 기록으로',
      }}
    />
  );
}
