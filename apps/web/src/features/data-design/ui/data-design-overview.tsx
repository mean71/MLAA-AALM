import { Link } from 'react-router';

import { formatWhen } from '../../../shared/lib/when';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useModel, useKindTotal } from '../api/data-design';
import {
  BIG_SUBJECT,
  NO_SUBJECT,
  steps,
  subjectMap,
  subjectTodo,
  tabPath,
  type Step,
} from '../model/data-design';
import { useDesignCounts } from './data-design-hub';

/** 진행 행렬의 열 — 상태마다 테이블 수(끝남으로 세는 것은 승인뿐) */
const STATES = ['초안', '승인 뒤 고침', '승인'] as const;

/**
 * 데이터 설계 현황 — 규모 · 단계 · 손댈 것 · 주제 영역마다의 진행. 수는 열 때마다 지금 자료로 센다(저장하지 않음). 조회 넷은 머리 띠와 함께 쓴다.
 */
export function DataDesignOverview({ projectId }: { projectId: string }) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const model = useModel(projectId);
  const counts = useDesignCounts(projectId);
  const constraints = useKindTotal(projectId, '테이블 제약');
  const indexes = useKindTotal(projectId, '색인');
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
  const map = model.data ? subjectMap(model.data.tables, model.data.relations) : undefined;
  const subjects = model.data ? subjectTodo(model.data.tables) : undefined;
  const todo: ReadonlyArray<{
    label: string;
    count?: number;
    to: string;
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
      to: tabPath(base, 'integrity', { only: '강제 위치 없음' }),
      place: '무결성',
    },
    {
      label: 'DB 밖에서만 지키는 무결성 규칙',
      count: counts?.ruleGaps['DB 밖에서만 지킴'],
      to: tabPath(base, 'integrity', { only: 'DB 밖에서만 지킴' }),
      place: '무결성',
    },
  ];
  const sizes = counts
    ? [
        ['테이블', counts.tables],
        ['컬럼', counts.columns],
        ...(constraints === undefined ? [] : [['키와 제약', constraints] as const]),
        ...(indexes === undefined ? [] : [['인덱스', indexes] as const]),
        ['관계', counts.relations],
        ['무결성 규칙', counts.rules],
      ]
    : [];
  const totals = Object.fromEntries(
    STATES.map((state) => [
      state,
      map?.subjects.reduce((sum, s) => sum + (s.states[state] ?? 0), 0),
    ]),
  );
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
        <p data-design-id="PG-DSN-27:asof" className="ml-auto text-md text-text-muted">
          {model.dataUpdatedAt ? formatWhen(new Date(model.dataUpdatedAt).toISOString()) : ''} 계산
          — 열 때마다 지금 자료로 셉니다
        </p>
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
              { key: 'label', header: '단계', cell: (row) => row.label },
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
        <h2 id="dm-todo" className="mb-3 text-lg font-semibold">
          지금 손댈 것 <span className="text-md font-regular text-text-muted">0이 좋은 수</span>
        </h2>
        <div data-design-id="PG-DSN-27:t-todo">
          <DataTable
            label="손댈 것 표"
            rows={counts ? todo : undefined}
            rowKey={(row) => row.label}
            emptyText="세는 중…"
            columns={[
              {
                key: 'label',
                header: '조건',
                cell: (row) => (
                  <>
                    {row.label}
                    {row.note ? (
                      <span className="block text-sm text-text-muted">{row.note}</span>
                    ) : null}
                  </>
                ),
              },
              {
                key: 'count',
                header: '걸린 수',
                className: 'text-right font-mono',
                cell: (row) => (row.count ?? 0).toLocaleString('ko-KR'),
              },
              {
                key: 'place',
                header: '고치는 곳',
                cell: (row) => (
                  <Link to={row.to} className="text-text-link underline">
                    {row.place}
                  </Link>
                ),
              },
            ]}
          />
        </div>
      </section>
      <section
        aria-labelledby="dm-prog"
        className="rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-12"
      >
        <h2 id="dm-prog" className="mb-1 text-lg font-semibold">
          주제 영역마다의 진행
        </h2>
        <p className="mb-3 text-md text-text-muted">
          칸마다 테이블 수 — 끝남으로 세는 것은 승인뿐입니다. 칸을 누르면 그 영역과 상태로 거른
          테이블 정의서가 열립니다
        </p>
        <div data-design-id="PG-DSN-27:d-prog" className="overflow-x-auto">
          {!map ? (
            <p role="status" className="text-md text-text-muted">
              세는 중…
            </p>
          ) : (
            <table
              aria-label="주제 영역마다의 진행 — 세로 주제 영역, 가로 상태"
              className="w-full border-collapse text-md"
            >
              <thead>
                <tr className="border-b border-surface-border text-left text-text-muted">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    주제 영역
                  </th>
                  {STATES.map((state) => (
                    <th key={state} scope="col" className="px-3 py-2 text-right font-semibold">
                      {state}
                    </th>
                  ))}
                  <th scope="col" className="w-2/5 py-2 pl-3 font-semibold">
                    승인된 몫
                  </th>
                </tr>
              </thead>
              <tbody>
                {map.subjects.map((subject) => (
                  <tr key={subject.name} className="border-b border-surface-border">
                    <th scope="row" className="py-1 pr-3 text-left font-regular text-text-strong">
                      {subject.name}
                    </th>
                    {STATES.map((state) => (
                      <td key={state} className="px-3 py-1 text-right font-mono">
                        {subject.states[state] ? (
                          <Link
                            to={tabPath(base, 'tables', {
                              subject: subject.name,
                              state: state === '승인 뒤 고침' ? '' : state,
                            })}
                            aria-label={`${subject.name} ${state} ${subject.states[state]}`}
                            className="text-text-link underline"
                          >
                            {subject.states[state]}
                          </Link>
                        ) : (
                          <span className="text-text-subtle">0</span>
                        )}
                      </td>
                    ))}
                    <td className="py-1 pl-3">
                      <span
                        aria-hidden
                        className="flex h-2 w-full overflow-hidden rounded-full bg-surface-sunken"
                      >
                        <span
                          className="bg-tone-success-fg"
                          style={{
                            width: `${(100 * (subject.states['승인'] ?? 0)) / subject.tables}%`,
                          }}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <th scope="row" className="py-2 pr-3 text-left">
                    합계
                  </th>
                  {STATES.map((state) => (
                    <td key={state} className="px-3 py-2 text-right font-mono">
                      {totals[state] ?? 0}
                    </td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
