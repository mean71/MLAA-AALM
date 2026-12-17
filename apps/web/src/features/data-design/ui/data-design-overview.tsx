import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useAllKind, useModel, useKindTotal, useRulePlaceCounts } from '../api/data-design';
import {
  BIG_SUBJECT,
  NO_SUBJECT,
  steps,
  subjectTodo,
  tablePath,
  tabPath,
  type Step,
  type TableRecord,
} from '../model/data-design';
import {
  areaRows,
  entityTypeParts,
  unbackedForeignKeys,
  NO_PLACE,
  RULE_PLACES,
  type BandPart,
  bigTables,
  hubEntities,
  reflectRows,
  type AreaRow,
  type ReflectRow,
} from '../model/overview';
import { useDesignCounts } from './data-design-hub';

/** 주제 영역 표의 쪽 크기 */
const AREA_PAGE = 50;

/**
 * 데이터 설계 현황 — 규모 · 단계 · 점검 · 논리 ↔ 물리(불변식 위치 · 엔티티 유형 띠) · 주제 영역 · 허브 엔티티 · 컬럼이 많은 테이블. 수는 열 때마다 지금 자료로 센다(저장하지 않음). 조회 넷은 머리 띠와 함께 쓴다.
 */
export function DataDesignOverview({ projectId }: { projectId: string }) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const model = useModel(projectId);
  // 속성 · 개인정보 · 컬럼 수는 컬럼까지 실은 ERD 조회 한 번으로(관계 모델 · 정의서와 같은 조회 — 캐시를 함께 씀)
  const full = useModel(projectId, undefined, '모두');
  const [areaPage, setAreaPage] = useState(1);
  const counts = useDesignCounts(projectId);
  const constraints = useKindTotal(projectId, '테이블 제약');
  const indexes = useKindTotal(projectId, '색인');
  const places = useRulePlaceCounts(projectId, RULE_PLACES);
  const allIndexes = useAllKind(projectId, '색인');
  const allConstraints = useAllKind(projectId, '테이블 제약');
  // 다른 화면의 「영역 한눈에 ›」처럼 #절로 들어오면 그 절로 내린다 — 절은 자료가 온 뒤에 그려지므로 자료를 기다림
  const { hash } = useLocation();
  const loaded = Boolean(full.data);
  useEffect(() => {
    if (hash && loaded) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, loaded]);
  if (model.isError && !model.data) {
    return (
      <ErrorState
        error={model.error}
        title="현황을 불러오지 못했습니다"
        onRetry={() => void model.refetch()}
        retrying={model.isFetching}
      />
    );
  }
  const list = counts ? steps(counts) : undefined;
  const placeParts: BandPart[] | undefined =
    places.counts && counts
      ? [...places.counts, { name: NO_PLACE, count: counts.ruleGaps[NO_PLACE] ?? 0 }]
      : undefined;
  const typeParts = full.data ? entityTypeParts(full.data.tables) : undefined;
  const subjects = model.data ? subjectTodo(model.data.tables) : undefined;
  const todo: ReadonlyArray<{
    label: string;
    count?: number;
    /** 고치는 곳 — 그 탭이 탭 줄에 없으면 없음(수만 보임) */
    to?: string;
    place: string;
    note?: string;
  }> = [
    // 분류가 나쁘면 ERD 배치가 나빠진다 — 주제 영역이 빈 테이블(0이면 줄 없음)
    ...(subjects?.noSubject
      ? [
          {
            label: '주제 영역 미정',
            count: subjects.noSubject,
            to: tabPath(base, 'tables', { subject: NO_SUBJECT }),
            place: '테이블 정의서',
          },
        ]
      : []),
    // 한 영역에 테이블이 기준보다 많으면 ERD가 읽기 어렵다 — 영역을 나눌 후보(0이면 줄 없음)
    ...(subjects?.big.length
      ? [
          {
            label: '큰 주제 영역',
            count: subjects.big.length,
            to: tabPath(base, 'erd'),
            place: '관계 모델',
            note: `테이블 ${BIG_SUBJECT}개 넘음 — ${subjects.big
              .map((item) => `${item.name} ${item.tables}`)
              .join(' · ')}`,
          },
        ]
      : []),
    {
      label: '인덱스가 받쳐 주지 않는 외래 키',
      count:
        full.data && allIndexes.items && allConstraints.items
          ? unbackedForeignKeys(full.data.columns, allIndexes.items, allConstraints.items).length
          : undefined,
      to: tabPath(base, 'tables', { sub: '인덱스' }),
      place: '테이블 정의서',
      note: '외래 키 컬럼이 같은 테이블 인덱스 · 기본 키 · 유일 키의 첫 컬럼이 아님',
    },
    {
      label: '개인정보인데 암호화하지 않은 컬럼',
      count: counts?.tableGaps['개인정보인데 암호화하지 않은 컬럼'],
      to: tabPath(base, 'tables', { only: '개인정보인데 암호화하지 않은 컬럼' }),
      place: '테이블 정의서',
    },
    {
      label: '관련 요구 없는 테이블',
      count: counts?.tableGaps['관련 요구 없는 테이블'],
      to: tabPath(base, 'tables', { only: '관련 요구 없는 테이블' }),
      place: '테이블 정의서',
    },
    {
      label: '물리 이름 미정',
      count: counts?.tableGaps['물리 이름 미정'],
      to: tabPath(base, 'tables', { only: '물리 이름 미정' }),
      place: '테이블 정의서',
    },
    {
      label: '강제 위치 없는 무결성 규칙',
      count: counts?.ruleGaps['강제 위치 없음'],
      place: '무결성',
    },
    {
      label: 'DB 밖에서만 지키는 무결성 규칙',
      count: counts?.ruleGaps['DB 밖에서만 지킴'],
      place: '무결성',
    },
  ];
  const reflect: ReflectRow[] =
    counts && model.data
      ? reflectRows(model.data.tables, model.data.relations, {
          total: counts.rules,
          noPlace: counts.ruleGaps['강제 위치 없음'] ?? 0,
        })
      : [];
  const reflectTo = [
    tabPath(base, 'tables'),
    tabPath(base, 'erd', { view: '표' }),
    // 불변식 → 강제 위치를 맡은 무결성 탭은 탭 줄에 없음 — 줄 동작 없음
    undefined,
  ];
  const areas = full.data
    ? areaRows(full.data.tables, full.data.columns, full.data.relations)
    : undefined;
  const hubs = model.data ? hubEntities(model.data.tables, model.data.relations) : undefined;
  const big = full.data ? bigTables(full.data.tables, full.data.columns) : undefined;
  const sizes = counts
    ? [
        ['테이블', counts.tables],
        ['컬럼', counts.columns],
        ...(constraints === undefined ? [] : [['키 · 제약', constraints] as const]),
        ...(indexes === undefined ? [] : [['인덱스', indexes] as const]),
        ['관계', counts.relations],
        ['무결성 규칙', counts.rules],
      ]
    : [];
  return (
    <div className="grid gap-4 desktop:grid-cols-12">
      <section
        aria-label="규모"
        data-design-id="PG-DSN-27:d-size"
        className="flex flex-wrap items-end gap-x-8 gap-y-3 rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-12"
      >
        {sizes.map(([label, value]) => (
          <p key={label} className="flex flex-col">
            <b className="font-mono text-3xl text-text-strong">{value.toLocaleString('ko-KR')}</b>
            <span className="text-md text-text-muted">{label}</span>
          </p>
        ))}
      </section>
      <section
        aria-labelledby="dm-steps"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-6"
      >
        <h2 id="dm-steps" className="mb-3 text-lg font-semibold">
          차례
        </h2>
        <div data-design-id="PG-DSN-27:t-steps">
          <DataTable<Step>
            label="단계 표"
            rows={list}
            rowKey={(row) => row.id}
            emptyText="세는 중…"
            columns={[
              {
                key: 'label',
                header: '단계',
                className: 'whitespace-nowrap',
                cell: (row) => row.label,
              },
              {
                key: 'done',
                header: '완료 / 미완',
                className: 'whitespace-nowrap',
                cell: (row) =>
                  row.open ? (
                    <span className="font-semibold text-tone-warning-fg">미완</span>
                  ) : (
                    <span className="text-tone-success-fg">완료</span>
                  ),
              },
              { key: 'value', header: '지금 센 값', cell: (row) => row.value },
              {
                key: 'go',
                header: '줄 동작',
                cell: (row) => (
                  <Link
                    to={tabPath(base, row.to.tab, row.to.params)}
                    aria-label={`가기 — ${row.label}`}
                    className="text-text-link underline"
                  >
                    가기
                  </Link>
                ),
              },
            ]}
          />
        </div>
      </section>
      <section
        aria-labelledby="dm-todo"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-6"
      >
        <h2
          id="dm-todo"
          className="mb-3 flex flex-wrap items-baseline gap-x-3 text-lg font-semibold"
        >
          점검
          <span className="text-md font-regular text-text-muted">
            걸린 것이 많은 순 · 누르면 그 화면에서 그것만
          </span>
        </h2>
        <div data-design-id="PG-DSN-27:chk">
          {counts ? (
            <ul aria-label="점검 목록" className="grid gap-x-6 gap-y-1 tablet:grid-cols-2">
              {[...todo]
                .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
                .map((row) => {
                  const count = row.count ?? 0;
                  const body = (
                    <>
                      <b
                        className={
                          'w-10 shrink-0 text-right font-mono ' +
                          (count ? 'text-tone-danger-fg' : 'text-tone-success-fg')
                        }
                      >
                        {count.toLocaleString('ko-KR')}
                      </b>
                      <span className={count ? 'text-text-strong' : 'text-text-subtle'}>
                        {row.label}
                        {row.note ? (
                          <span className="block text-sm text-text-muted">{row.note}</span>
                        ) : null}
                      </span>
                    </>
                  );
                  return (
                    <li key={row.label}>
                      {row.to ? (
                        <Link
                          to={row.to}
                          title={`고치는 곳 — ${row.place}`}
                          className="flex items-baseline gap-2 rounded-sm py-0.5 hover:bg-surface-sunken"
                        >
                          {body}
                        </Link>
                      ) : (
                        <div
                          title={`고치는 곳 — ${row.place}`}
                          className="flex items-baseline gap-2 py-0.5"
                        >
                          {body}
                        </div>
                      )}
                    </li>
                  );
                })}
            </ul>
          ) : (
            <p role="status" className="text-md text-text-muted">
              세는 중…
            </p>
          )}
        </div>
      </section>
      <section
        aria-labelledby="dm-reflect"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-6"
      >
        <h2
          id="dm-reflect"
          className="mb-3 flex flex-wrap items-baseline gap-x-3 text-lg font-semibold"
        >
          논리 ↔ 물리
          <span className="text-md font-regular text-text-muted">
            논리 설계가 물리 설계에 얼마나 반영됐나
          </span>
        </h2>
        <div data-design-id="PG-DSN-27:t-lp">
          <DataTable<ReflectRow>
            label="논리 ↔ 물리 표"
            rows={counts && model.data ? reflect : undefined}
            rowKey={(row) => row.label}
            emptyText="세는 중…"
            columns={[
              {
                key: 'label',
                header: '대조',
                className: 'whitespace-nowrap',
                cell: (row) => row.label,
              },
              {
                key: 'value',
                header: '반영 수 / 전체',
                className: 'w-full min-w-28',
                cell: (row) => (
                  <span className="grid grid-cols-[1fr_auto] items-center gap-3">
                    <Meter value={row.value} total={row.total} label={row.label} />
                    <span className="font-mono">
                      <b className="text-text-strong">{row.value.toLocaleString('ko-KR')}</b>
                      <span className="text-text-muted">
                        {' '}
                        / {row.total.toLocaleString('ko-KR')}
                      </span>
                    </span>
                  </span>
                ),
              },
              {
                key: 'skipped',
                header: '만들지 않기로 한 것',
                className: 'text-right font-mono',
                cell: (row) =>
                  row.skipped === undefined ? (
                    <span className="text-text-subtle">—</span>
                  ) : (
                    row.skipped.toLocaleString('ko-KR')
                  ),
              },
              {
                key: 'go',
                header: '줄 동작',
                className: 'whitespace-nowrap',
                cell: (row) => {
                  const to = reflectTo[reflect.indexOf(row)];
                  return to ? (
                    <Link
                      to={to}
                      aria-label={`그 대조로 보기 — ${row.label}`}
                      className="text-text-link underline"
                    >
                      그 대조로 보기
                    </Link>
                  ) : (
                    <span className="text-text-subtle">—</span>
                  );
                },
              },
            ]}
          />
        </div>
        <div data-design-id="PG-DSN-27:d-inv" className="mt-4">
          <Band
            label="불변식을 어디서 지키나"
            note="무결성 규칙의 강제 위치"
            parts={placeParts}
            error={places.error}
            empty="규칙 없음"
            colors={PLACE_COLORS}
          />
        </div>
        <div data-design-id="PG-DSN-27:d-type" className="mt-3">
          <Band
            label="엔티티 유형"
            note="테이블 상세의 유형 칸"
            parts={typeParts}
            error={full.isError}
            empty="엔티티 없음"
            colors={TYPE_COLORS}
          />
        </div>
      </section>
      <section
        aria-labelledby="dm-hub"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-3"
      >
        <h2 id="dm-hub" className="mb-1 text-lg font-semibold">
          허브 엔티티
        </h2>
        <p className="mb-3 text-md text-text-muted">자식 관계가 많은 엔티티 — 바꾸면 영향이 큼</p>
        <div data-design-id="PG-DSN-27:d-hub">
          <DataTable<{ table: TableRecord; children: number }>
            label="허브 엔티티 표"
            rows={hubs}
            rowKey={(row) => row.table.id}
            emptyText="관계 없음"
            columns={[
              {
                key: 'name',
                header: '엔티티',
                cell: (row) => (
                  <Link
                    to={tabPath(base, 'erd', {
                      area: row.table.field_values?.['tbl.subject'] ?? '',
                      sel: row.table.id,
                    })}
                    className="text-text-link underline"
                  >
                    {nameOf(row.table)}
                  </Link>
                ),
              },
              {
                key: 'children',
                header: '자식 관계 수',
                className: 'text-right font-mono',
                cell: (row) => row.children.toLocaleString('ko-KR'),
              },
            ]}
          />
        </div>
      </section>
      <section
        aria-labelledby="dm-big"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-3"
      >
        <h2 id="dm-big" className="mb-1 text-lg font-semibold">
          컬럼이 많은 테이블
        </h2>
        <p className="mb-3 text-md text-text-muted">나눌지 살펴볼 것</p>
        <div data-design-id="PG-DSN-27:d-big">
          <DataTable<{ table: TableRecord; columns: number }>
            label="컬럼이 많은 테이블 표"
            rows={big}
            rowKey={(row) => row.table.id}
            emptyText="테이블 없음"
            columns={[
              {
                key: 'name',
                header: '테이블',
                cell: (row) => (
                  <Link to={tablePath(base, row.table.id)} className="text-text-link underline">
                    {nameOf(row.table)}
                  </Link>
                ),
              },
              {
                key: 'columns',
                header: '컬럼 수',
                className: 'text-right font-mono',
                cell: (row) => row.columns.toLocaleString('ko-KR'),
              },
            ]}
          />
        </div>
      </section>
      <section
        aria-labelledby="dm-prog"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-12"
      >
        <h2
          id="dm-prog"
          className="mb-3 flex flex-wrap items-baseline gap-x-3 text-lg font-semibold"
        >
          주제 영역
          <span className="text-md font-regular text-text-muted">
            엔티티가 많은 순 · 줄을 누르면 그 영역의 관계 모델
          </span>
        </h2>
        <div data-design-id="PG-DSN-27:d-prog">
          {areas && areas.length === 0 ? (
            <p className="text-md text-text-muted">아직 테이블이 없습니다 — 첫 테이블을 만드세요</p>
          ) : (
            <DataTable<AreaRow>
              label="주제 영역 표"
              rows={areas?.slice((areaPage - 1) * AREA_PAGE, areaPage * AREA_PAGE)}
              rowKey={(row) => row.name}
              emptyText="세는 중…"
              paging={
                areas && areas.length > AREA_PAGE
                  ? {
                      page: areaPage,
                      size: AREA_PAGE,
                      total: areas.length,
                      onPage: setAreaPage,
                    }
                  : undefined
              }
              columns={[
                {
                  key: 'name',
                  header: '주제 영역',
                  className: 'whitespace-nowrap',
                  cell: (row) => (
                    <Link
                      to={tabPath(base, 'erd', {
                        area: row.name === NO_SUBJECT_NAME ? '' : row.name,
                      })}
                      aria-label={`${row.name} — 그 영역의 관계 모델`}
                      className="text-text-link underline"
                    >
                      {row.name}
                    </Link>
                  ),
                },
                {
                  key: 'entities',
                  header: '엔티티',
                  className: 'min-w-48',
                  cell: (row) => (
                    <span className="grid grid-cols-[2.5rem_1fr] items-center gap-2">
                      <b className="text-right font-mono">{row.entities}</b>
                      <Meter
                        value={row.entities}
                        total={areas?.[0]?.entities || 1}
                        label={`${row.name} 엔티티`}
                        plain
                      />
                    </span>
                  ),
                },
                {
                  key: 'attributes',
                  header: '속성',
                  className: 'text-right font-mono',
                  cell: (row) => row.attributes.toLocaleString('ko-KR'),
                },
                {
                  key: 'tables',
                  header: '테이블',
                  className: 'text-right font-mono whitespace-nowrap',
                  cell: (row) => (
                    <>
                      {row.tables}
                      {row.tables < row.entities ? (
                        <span
                          className="ml-1 text-tone-danger-fg"
                          title="엔티티보다 모자란 테이블 수"
                        >
                          −{row.entities - row.tables}
                        </span>
                      ) : null}
                    </>
                  ),
                },
                {
                  key: 'inner',
                  header: '안쪽 관계',
                  className: 'text-right font-mono',
                  cell: (row) => row.inner,
                },
                {
                  key: 'cross',
                  header: '다른 영역과',
                  className: 'text-right font-mono',
                  cell: (row) => row.cross,
                },
                {
                  key: 'pii',
                  header: '개인정보',
                  className: 'text-right font-mono',
                  cell: (row) => row.pii || <span className="text-text-subtle">·</span>,
                },
              ]}
            />
          )}
        </div>
      </section>
    </div>
  );
}

/** 테이블 이름 — 논리 이름, 없으면 제목 · 번호 */
const nameOf = (table: TableRecord) => table.field_values?.['tbl.lname'] || table.title || table.no;

/** 「주제 영역 없음」 줄 — 관계 모델에 거를 영역이 없어 전체를 연다 */
const NO_SUBJECT_NAME = '주제 영역 없음';

/** 띠의 칸 색 — DB에서 지킬수록 끝남 색 쪽, 지키는 곳이 없으면 막힘 색 */
const PLACE_COLORS: Readonly<Record<string, string>> = {
  'DB 제약': 'bg-chart-done',
  'DB 제약 + 서비스': 'bg-chart-progress',
  트리거: 'bg-chart-seq-4',
  서비스: 'bg-chart-review',
  검사기: 'bg-chart-agent',
  [NO_PLACE]: 'bg-chart-blocked',
};
const TYPE_COLORS: Readonly<Record<string, string>> = {
  기본: 'bg-chart-progress',
  이력: 'bg-chart-done',
  행위: 'bg-chart-review',
  연관: 'bg-chart-agent',
  코드: 'bg-chart-seq-4',
};

/** 쌓은 막대 한 줄 — 칸마다 몫, 아래에 칸 이름과 수(읽는 장치는 목록을 읽는다). 모두 0이면 막대 대신 빈 글 */
function Band({
  label,
  note,
  parts,
  error,
  empty,
  colors,
}: {
  label: string;
  note: string;
  parts: readonly BandPart[] | undefined;
  error: boolean;
  empty: string;
  colors: Readonly<Record<string, string>>;
}) {
  const total = (parts ?? []).reduce((sum, part) => sum + part.count, 0);
  return (
    <div>
      <p className="mb-1 flex flex-wrap items-baseline gap-x-2 text-md">
        <span className="font-semibold text-text-strong">{label}</span>
        <span className="text-text-muted">{note}</span>
      </p>
      {error ? (
        <p className="text-md text-tone-danger-fg">수를 읽지 못했습니다</p>
      ) : !parts ? (
        <p className="text-md text-text-muted">세는 중…</p>
      ) : total === 0 ? (
        <p className="text-md text-text-muted">{empty}</p>
      ) : (
        <>
          <span
            aria-hidden
            className="flex h-3 w-full overflow-hidden rounded-full bg-surface-divider"
          >
            {parts
              .filter((part) => part.count > 0)
              .map((part) => (
                <span
                  key={part.name}
                  title={`${part.name} ${part.count}`}
                  className={colors[part.name] ?? 'bg-chart-wait'}
                  style={{ width: `${(part.count / total) * 100}%` }}
                />
              ))}
          </span>
          <ul aria-label={label} className="mt-1 flex flex-wrap gap-x-3 text-md">
            {parts.map((part) => (
              <li key={part.name} className="flex items-center gap-1">
                <span
                  aria-hidden
                  className={`inline-block size-2 rounded-full ${colors[part.name] ?? 'bg-chart-wait'}`}
                />
                {part.name} <span className="font-mono text-text-strong">{part.count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** 막대 — 바탕 위에 채운 몫. 반영 막대는 다 차면 끝남 색, plain이면 늘 진행 색. 수는 옆 글이 말하므로 읽는 장치에 숨긴다 */
function Meter({
  value,
  total,
  label,
  plain = false,
}: {
  value: number;
  total: number;
  label: string;
  plain?: boolean;
}) {
  const share = total ? Math.min(1, value / total) : 0;
  return (
    <span
      aria-hidden
      title={`${label} ${value} / ${total}`}
      className="flex h-2 w-full overflow-hidden rounded-full bg-surface-divider"
    >
      <span
        className={!plain && share >= 1 ? 'bg-chart-done' : 'bg-chart-progress'}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  );
}
