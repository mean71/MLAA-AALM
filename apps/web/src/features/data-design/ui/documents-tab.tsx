import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { qOptions, useQ } from '../../../shared/api/queries.generated';
import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useModel, useStoreNames, useTableDetail } from '../api/data-design';
import {
  columnList,
  subjectMap,
  subjectOf,
  tabPath,
  type ColumnRecord,
  type RelationRecord,
  type TableRecord,
} from '../model/data-design';

/** 테이블 정의서를 한 번에 보여 주는 장 수 — 나머지는 「더 보기」 */
const SHEETS = 3;
const MORE_SHEETS = 10;

/** 서버 양식의 이름 — 인덱스 절(프로젝트 전체의 인덱스)만 여기서 읽는다 */
const FORM = '테이블 정의서';

type Section = DocumentView['sections'][number];

const OPTIONS = [
  { id: 'cover', label: '표지 · 개정 이력 · 목차' },
  { id: 'erd', label: '주제 영역별 ERD' },
  { id: 'tables', label: '테이블 정의서(한 장씩)' },
  { id: 'relations', label: '관계 정의서' },
  { id: 'indexes', label: '인덱스 정의서' },
] as const;
type Option = (typeof OPTIONS)[number]['id'];

const th = 'border border-paper-border bg-paper-head px-2 py-1 text-left font-semibold';
const td = 'border border-paper-border px-2 py-1 align-top';

function Grid({ label, head, rows }: { label: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {head.map((name) => (
              <th key={name} scope="col" className={th}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, at) => (
                <td key={at} className={td}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 표지의 머리 칸 — 이름과 값 두 쌍씩 */
function HeadTable({ pairs }: { pairs: [string, ReactNode, boolean?][] }) {
  const rows: [string, ReactNode, boolean?][][] = [];
  for (const pair of pairs) {
    const last = rows.at(-1);
    if (last && last.length === 1 && !last[0]![2] && !pair[2]) last.push(pair);
    else rows.push([pair]);
  }
  return (
    <table className="w-full border-collapse text-sm">
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]![0]}>
            {row.map(([name, value, wide]) => (
              <HeadCells key={name} name={name} value={value} wide={wide} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HeadCells({ name, value, wide }: { name: string; value: ReactNode; wide?: boolean }) {
  return (
    <>
      <th scope="row" className={cn(th, 'w-32')}>
        {name}
      </th>
      <td className={td} colSpan={wide ? 3 : 1}>
        {value}
      </td>
    </>
  );
}

const nameOf = (column: ColumnRecord) =>
  column.field_values?.['col.pname'] || column.field_values?.['col.lname'] || column.no;

const tableName = (table: TableRecord | undefined) =>
  table ? (table.field_values?.['tbl.lname'] ?? table.title ?? table.no) : '휴지통의 테이블';

/** 관계의 FK 컬럼 — 자식 테이블의 컬럼 가운데 가리키는 컬럼이 부모 테이블의 컬럼인 것(컬럼 순서대로) */
function foreignKeys(relation: RelationRecord, columns: readonly ColumnRecord[]) {
  const parent = relation.field_values?.['trl.parent'];
  const child = relation.field_values?.['trl.child'];
  const byId = new Map(columns.map((column) => [column.id, column]));
  return columns
    .filter((column) => {
      const target = byId.get(column.field_values?.['col.fk'] ?? '');
      return (
        column.field_values?.['col.table'] === child &&
        target?.field_values?.['col.table'] === parent
      );
    })
    .sort((a, b) => (a.field_values?.['col.order'] ?? 0) - (b.field_values?.['col.order'] ?? 0));
}

/** 테이블 정의서 한 장 — 머리 칸 · 컬럼 · 키 · 제약 · 외래 키 · 인덱스 */
function TableSheet({
  table,
  tables,
  columns,
}: {
  table: TableRecord;
  tables: readonly TableRecord[];
  columns: readonly ColumnRecord[];
}) {
  const detail = useTableDetail(table.id);
  const values = table.field_values;
  const title = tableName(table);
  const mine = columns
    .filter((column) => column.field_values?.['col.table'] === table.id)
    .sort((a, b) => (a.field_values?.['col.order'] ?? 0) - (b.field_values?.['col.order'] ?? 0));
  const byId = new Map(columns.map((column) => [column.id, column]));
  const constraints = detail.data?.constraints ?? [];
  const indexes = detail.data?.indexes ?? [];
  const primary = new Set(
    constraints
      .filter((item) => item.field_values?.['tcn.kind'] === '기본 키')
      .flatMap((item) => (item.field_values?.tcnc_lines ?? []).map((line) => line['tcc.col'])),
  );
  const references = mine.filter((column) => byId.has(column.field_values?.['col.fk'] ?? ''));
  return (
    <section
      aria-label={'테이블 정의서 — ' + title}
      className="mt-6 flex flex-col gap-3 border-t border-paper-border pt-4"
    >
      <h3 className="text-lg font-bold">
        {title}{' '}
        <code className="text-sm font-normal">{values?.['tbl.pname'] || '물리 이름 미정'}</code>
      </h3>
      <HeadTable
        pairs={[
          ['논리 이름', title],
          ['물리 이름', values?.['tbl.pname'] || '미정'],
          ['코드', table.no],
          ['유형', values?.['tbl.type'] ?? '미정'],
          ['주제 영역', subjectOf(table)],
          ['상태', table.state],
          ['설명', table.description || '—', true],
        ]}
      />
      <h4 className="font-bold">컬럼 {mine.length}</h4>
      <Grid
        label={title + ' 컬럼'}
        head={['#', '논리 이름', '물리 이름', '타입', 'NULL', '기본값', '키', '도메인', '설명']}
        rows={mine.map((column, index) => {
          const v = column.field_values;
          const keys = [primary.has(column.id) ? 'PK' : '', v?.['col.fk'] ? 'FK' : ''];
          return [
            index + 1,
            v?.['col.lname'] ?? column.title ?? column.no,
            v?.['col.pname'] || '미정',
            v?.['col.ptype'] ? v['col.ptype'] + (v['col.len'] ? `(${v['col.len']})` : '') : '미정',
            v?.['col.notnull'] ? 'N' : 'Y',
            v?.['col.default'] || '',
            keys.filter(Boolean).join(' · '),
            (v?.['col.ldomain'] ?? '').replace(/^DOM-/, ''),
            column.description ?? '',
          ];
        })}
      />
      {detail.isError ? (
        <ErrorState
          error={detail.error}
          title="키 · 인덱스를 읽지 못했습니다"
          onRetry={() => void detail.refetch()}
          retrying={detail.isFetching}
        />
      ) : !detail.data ? (
        <div role="status" aria-label="키 · 인덱스를 읽는 중">
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <>
          <h4 className="font-bold">키 · 제약 {constraints.length}</h4>
          {constraints.length ? (
            <Grid
              label={title + ' 키 · 제약'}
              head={['종류', '이름', '컬럼 · 식']}
              rows={constraints.map((item) => [
                item.field_values?.['tcn.kind'] ?? '',
                item.field_values?.['tcn.pname'] || item.title || '—',
                item.field_values?.['tcn.kind'] === 'CHECK'
                  ? (item.field_values?.['tcn.expr'] ?? '')
                  : columnList(
                      (item.field_values?.tcnc_lines ?? []).map((line) => line['tcc.col']),
                      columns,
                    ),
              ])}
            />
          ) : (
            <p className="text-sm">없음</p>
          )}
          <h4 className="font-bold">외래 키 {references.length}</h4>
          {references.length ? (
            <Grid
              label={title + ' 외래 키'}
              head={['컬럼', '부모 테이블', '부모 컬럼']}
              rows={references.map((column) => {
                const target = byId.get(column.field_values!['col.fk']!)!;
                const parent = tables.find(
                  (item) => item.id === target.field_values?.['col.table'],
                );
                return [nameOf(column), tableName(parent), nameOf(target)];
              })}
            />
          ) : (
            <p className="text-sm">없음</p>
          )}
          <h4 className="font-bold">인덱스 {indexes.length}</h4>
          {indexes.length ? (
            <Grid
              label={title + ' 인덱스'}
              head={['이름', '컬럼(순서대로)', '유일', '둔 까닭']}
              rows={indexes.map((item) => [
                item.title ?? item.no,
                columnList(
                  (item.field_values?.idxc_lines ?? []).map((line) => line['idc.col']),
                  columns,
                ),
                item.field_values?.['idx.unique'] ? 'Y' : '',
                item.field_values?.['idx.purpose'] || '미정',
              ])}
            />
          ) : (
            <p className="text-sm">기본 키 · 유일 키가 만드는 인덱스만 있습니다</p>
          )}
        </>
      )}
    </section>
  );
}

/** 인덱스 정의서 — 프로젝트의 인덱스를 서버 양식의 인덱스 절에서 50줄씩 읽는다 */
function IndexSection({ projectId, first }: { projectId: string; first: Section | undefined }) {
  const client = useQueryClient();
  const [extra, setExtra] = useState<{
    rows: NonNullable<Section['rows']>;
    next?: string | null;
  }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const rows = [...(first?.rows ?? []), ...(extra?.rows ?? [])];
  const next = extra ? extra.next : first?.next_cursor;
  const more = async () => {
    if (!first || !next || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      const page = await client.fetchQuery(
        qOptions('Q-0046-01', {
          path: { project_id: projectId, form: FORM },
          query: { section: first.id, cursor: next },
        }),
      );
      const found = page.sections.find((section) => section.id === first.id);
      setExtra({
        rows: [...(extra?.rows ?? []), ...(found?.rows ?? [])],
        next: found?.next_cursor,
      });
    } catch (cause) {
      setFailed(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="인덱스 정의서" className="mt-6 flex flex-col gap-3">
      <h3 className="text-lg font-bold">인덱스 정의서</h3>
      {rows.length ? (
        <Grid
          label="인덱스 정의서"
          head={['테이블', '이름', '컬럼(순서대로)', '유일', '둔 까닭']}
          rows={rows.map((row) => [
            row.cells.table ?? '',
            row.cells.name || '미정',
            row.cells.columns || '미정',
            row.cells.unique === '예' ? 'Y' : '',
            row.cells.purpose || '미정',
          ])}
        />
      ) : (
        <p className="text-sm">기본 키 · 유일 키가 만드는 인덱스만 있습니다</p>
      )}
      {failed ? (
        <p role="alert" className="text-sm text-tone-danger-fg">
          다음 인덱스를 읽지 못했습니다
        </p>
      ) : null}
      {next ? (
        <div className="print:hidden">
          <Button onClick={() => void more()} busy={busy} busyLabel="읽는 중…">
            인덱스 더 보기
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/**
 * 문서 탭 — 왼쪽에서 「넣을 것」을 고르면 오른쪽 종이에 한 권으로 모아 보인다. 화면의 표와 같은 자료에서 뽑는다.
 * 내보내기는 도구 칸(화면 자리가 엮어 넘김)과 브라우저 인쇄만 둔다.
 */
export function DocumentsTab({
  projectId,
  tools,
}: {
  projectId: string;
  /** 내보내기 도구 — 업무 모듈끼리 서로 가져오지 않으므로 화면 자리(라우트)가 만든다 */
  tools?: (projectName: string) => ReactNode;
}) {
  const [include, setInclude] = useState<Record<Option, boolean>>({
    cover: true,
    erd: true,
    tables: true,
    relations: false,
    indexes: false,
  });
  const [shown, setShown] = useState(SHEETS);
  const model = useModel(projectId, undefined, '모두');
  const form = useQ('Q-0046-01', { path: { project_id: projectId, form: FORM } });
  const tables = model.data?.tables ?? [];
  const columns = model.data?.columns ?? [];
  const relations = model.data?.relations ?? [];
  const storeName = useStoreNames(tables.map((table) => table.field_values?.['tbl.store'] ?? ''));
  if (model.isError && !model.data) {
    return (
      <ErrorState
        error={model.error}
        title="문서를 만들지 못했습니다"
        onRetry={() => void model.refetch()}
        retrying={model.isFetching}
      />
    );
  }
  if (!model.data) {
    return (
      <div role="status" aria-label="문서를 만드는 중">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  const base = '/projects/' + encodeURIComponent(projectId);
  const sorted = [...tables].sort(
    (a, b) =>
      subjectOf(a).localeCompare(subjectOf(b), 'ko') ||
      tableName(a).localeCompare(tableName(b), 'ko'),
  );
  const subjects = subjectMap(tables, relations).subjects;
  const physical = tables.filter((table) => table.field_values?.['tbl.pname']).length;
  const stores = [...new Set(tables.map((table) => table.field_values?.['tbl.store'] ?? ''))]
    .filter(Boolean)
    .map(storeName);
  const toc = [
    include.erd ? `주제 영역별 ERD — ${subjects.length}쪽` : '',
    include.tables ? `테이블 정의서 — ${tables.length}장` : '',
    include.relations ? '관계 정의서' : '',
    include.indexes ? '인덱스 정의서' : '',
  ].filter(Boolean);
  const byId = new Map(tables.map((table) => [table.id, table]));
  return (
    <div className="grid items-start gap-4 wide:grid-cols-[15rem_minmax(0,1fr)]">
      <aside aria-label="문서 도구" className="flex flex-col gap-4 print:hidden">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-lg font-bold text-text-strong">넣을 것</legend>
          {OPTIONS.map((option) => (
            <label key={option.id} className="flex items-center gap-2 text-md text-text-default">
              <input
                type="checkbox"
                checked={include[option.id]}
                onChange={(event) => setInclude({ ...include, [option.id]: event.target.checked })}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        <section aria-label="범위">
          <h2 className="text-lg font-bold text-text-strong">범위</h2>
          <p className="text-md text-text-muted">
            테이블 {tables.length}개(물리 테이블 있음 {physical})
          </p>
        </section>
        <div>
          <Button onClick={() => window.print()}>인쇄</Button>
        </div>
        {tools && form.data ? tools(form.data.project_name) : null}
        <p className="text-md text-text-muted">미리 보기는 화면의 표와 같은 자료에서 뽑습니다.</p>
      </aside>
      <article
        aria-label={FORM}
        className="min-w-0 max-w-5xl border border-paper-border bg-paper-bg p-5 text-paper-text shadow-sm tablet:p-8"
      >
        {include.cover ? (
          <section aria-label="표지" className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold">테이블 정의서</h2>
            <HeadTable
              pairs={[
                ['데이터 저장소', stores.length ? stores.join(' · ') : '미정'],
                ['범위', '전체'],
                ['테이블 수', tables.length],
                ['상태', '검토본 — 확정본 아님'],
                ['프로젝트', form.data?.project_name ?? '…'],
                ['버전 · 작성일', '미정'],
              ]}
            />
            <h4 className="font-bold">개정 이력</h4>
            <Grid
              label="개정 이력"
              head={['버전', '날짜', '바꾼 것', '작성', '승인']}
              rows={[['미정', '', '확정본을 발행할 때 채워집니다', '', '']]}
            />
            <h4 className="font-bold">목차</h4>
            <ol aria-label="목차" className="list-inside list-decimal text-sm">
              {toc.map((entry) => (
                <li key={entry}>{entry}</li>
              ))}
            </ol>
          </section>
        ) : null}
        {include.erd ? (
          <section aria-label="주제 영역별 ERD" className="mt-6 flex flex-col gap-2">
            <h3 className="text-lg font-bold">주제 영역별 ERD</h3>
            {subjects.map((subject) => (
              <div
                key={subject.name}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border border-paper-border px-3 py-2 text-sm"
              >
                <b>{subject.name}</b>
                <span>테이블 {subject.tables}개</span>
                <Link
                  to={tabPath(base, 'erd', { area: subject.name })}
                  aria-label={subject.name + ' 그림 보기'}
                  className="ml-auto text-text-link underline print:hidden"
                >
                  그림 보기 ›
                </Link>
              </div>
            ))}
          </section>
        ) : null}
        {include.tables ? (
          <>
            {sorted.slice(0, shown).map((table) => (
              <TableSheet key={table.id} table={table} tables={tables} columns={columns} />
            ))}
            {sorted.length > shown ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm print:hidden">
                <span>
                  미리 보기는 {shown}장까지 — 나머지 {sorted.length - shown}장은 같은
                  양식입니다(인쇄에는 펼친 장만 담깁니다)
                </span>
                <Button onClick={() => setShown(shown + MORE_SHEETS)}>10장 더 보기</Button>
              </div>
            ) : null}
          </>
        ) : null}
        {include.relations ? (
          <section aria-label="관계 정의서" className="mt-6 flex flex-col gap-3">
            <h3 className="text-lg font-bold">관계 정의서</h3>
            {relations.length ? (
              <Grid
                label="관계 정의서"
                head={[
                  '관계 이름',
                  '부모 테이블',
                  '자식 테이블',
                  'FK 컬럼',
                  '카디널리티',
                  '자식의 부모',
                  '식별',
                  '지울 때',
                ]}
                rows={relations.map((relation) => {
                  const v = relation.field_values;
                  const keys = foreignKeys(relation, columns).map(nameOf);
                  return [
                    relation.title ?? relation.no,
                    tableName(byId.get(v?.['trl.parent'] ?? '')),
                    tableName(byId.get(v?.['trl.child'] ?? '')),
                    keys.length ? keys.join(', ') : '미정',
                    v?.['trl.card'] ?? '미정',
                    v?.['trl.optional'] ? '선택' : '필수',
                    v?.['trl.ident'] ? '식별' : '비식별',
                    v?.['trl.on_delete'] ?? '미정',
                  ];
                })}
              />
            ) : (
              <p className="text-sm">관계가 없습니다</p>
            )}
          </section>
        ) : null}
        {include.indexes ? (
          <IndexSection
            key={form.data?.generated_at}
            projectId={projectId}
            first={form.data?.sections.find((section) => section.id === 'indexes')}
          />
        ) : null}
        {!Object.values(include).some(Boolean) ? (
          <p className="text-sm">넣을 것을 하나 이상 고르세요.</p>
        ) : null}
      </article>
    </div>
  );
}
