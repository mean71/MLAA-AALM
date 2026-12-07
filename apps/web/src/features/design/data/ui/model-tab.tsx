import { Link, useSearchParams } from 'react-router';

import { SelectField, TextField } from '../../../../shared/ui/base/field';
import { LinkButton } from '../../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { DataTable } from '../../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { cn } from '../../../../shared/lib/cn';
import { useModel } from '../api/data-design';
import {
  parentNeed,
  subjectMap,
  subjectOf,
  tablePath,
  tabPath,
  type RelationRecord,
  type SubjectLink,
  type TableRecord,
} from '../model/data-design';

/**
 * 관계 모델 — 처음에는 주제 영역 지도(영역마다 상자 하나 · 테이블 수 · 영역 안 관계 수 · 영역을 건너는 관계 수)와 영역 사이 관계 표. 영역을 열면 그
 * 영역의 테이블과 관계로 이어진 이웃 테이블(흐리게), 그 영역에 닿는 관계를 표로 본다. 조회는 지도 한 번(컬럼 없이) · 영역을 열면 그 영역 한 번.
 */
export function ModelTab({ projectId }: { projectId: string }) {
  const [search, setSearch] = useSearchParams();
  const base = '/projects/' + encodeURIComponent(projectId);
  const area = search.get('area') ?? '';
  const focus = search.get('focus') ?? '';
  const view = search.get('view') === '표' ? '표' : '지도';
  const keyword = (search.get('q') ?? '').trim();
  const update = (name: string, value: string) => {
    const next = new URLSearchParams(search);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name === 'area') next.delete('focus');
    setSearch(next, { replace: name === 'q' });
  };
  const whole = useModel(projectId);
  const opened = useModel(projectId, area || undefined);
  if (whole.isError && !whole.data) {
    return (
      <ErrorState
        error={whole.error}
        title="관계 모델을 불러오지 못했습니다"
        onRetry={() => void whole.refetch()}
        retrying={whole.isFetching}
      />
    );
  }
  const tables = whole.data?.tables ?? [];
  const relations = whole.data?.relations ?? [];
  const map = subjectMap(tables, relations);
  const names = new Map(tables.map((table) => [table.id, table]));
  const hit = (table: TableRecord) =>
    !keyword ||
    `${table.no} ${table.title ?? ''} ${table.field_values?.['tbl.pname'] ?? ''}`
      .toLowerCase()
      .includes(keyword.toLowerCase());
  const hits = tables.filter(hit);
  const hitAreas = new Set(hits.map(subjectOf));
  const areaTables = area ? (opened.data?.tables ?? []) : [];
  const areaRelations = area ? (opened.data?.relations ?? []) : [];
  const linked = new Map<string, number>();
  if (area) {
    for (const link of map.links) {
      if (link.from === area) linked.set(link.to, (linked.get(link.to) ?? 0) + link.count);
      if (link.to === area) linked.set(link.from, (linked.get(link.from) ?? 0) + link.count);
    }
  }
  const tableCell = (id: string | undefined) => {
    const table = id ? names.get(id) : undefined;
    if (!table) return <span className="text-text-muted">볼 수 없는 테이블</span>;
    const outside = area && subjectOf(table) !== area;
    return (
      <Link
        to={tablePath(base, table.id)}
        className={cn('underline', outside ? 'text-text-muted' : 'text-text-link')}
      >
        {table.title}
        {outside ? <span className="ml-1 text-sm">({subjectOf(table)})</span> : null}
      </Link>
    );
  };
  return (
    <div data-screen-id="PG-DSN-20">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 data-design-id="PG-DSN-20:title" className="text-xl font-bold text-text-strong">
          관계 모델
        </h2>
        <span className="text-md text-text-muted">
          주제 영역 {map.subjects.length} · 테이블 {tables.length} · 관계 {relations.length} ·{' '}
          <span data-design-id="PG-DSN-20:model">모델 목표</span> ·{' '}
          <span data-design-id="PG-DSN-20:store">저장 위치 미정</span>
        </span>
        <span className="ml-auto">
          <LinkButton data-design-id="PG-DSN-20:l-doc" to={tabPath(base, 'documents')}>
            문서로 보기
          </LinkButton>
        </span>
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <span data-design-id="PG-DSN-20:view" role="group" aria-label="보기" className="flex pb-1">
          {(['지도', '표'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => update('view', value === '지도' ? '' : value)}
              className={cn(
                'border border-surface-border-strong px-3 py-1 text-md first:rounded-l-md last:rounded-r-md',
                view === value
                  ? 'bg-state-selected font-semibold text-text-strong'
                  : 'bg-surface-raised text-text-muted hover:bg-state-hover',
              )}
            >
              {value === '지도' ? '주제 영역 지도' : '관계 표'}
            </button>
          ))}
        </span>
        <div className="w-56" data-design-id="PG-DSN-20:subj">
          <SelectField
            label="주제 영역 열기"
            value={area}
            onChange={(event) => update('area', event.target.value)}
          >
            <option value="">열지 않음 — 지도 전체</option>
            {map.subjects.map((subject) => (
              <option key={subject.name} value={subject.name}>
                {subject.name}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-64" data-design-id="PG-DSN-20:kw">
          <TextField
            label="테이블 찾기"
            value={search.get('q') ?? ''}
            maxLength={200}
            onChange={(event) => update('q', event.target.value)}
          />
        </div>
        <p role="status" data-design-id="PG-DSN-20:n-hit" className="pb-2 text-md text-text-muted">
          {keyword ? `찾은 테이블 ${hits.length} / ${tables.length} · 영역 ${hitAreas.size}` : ''}
        </p>
      </div>
      <p data-design-id="PG-DSN-20:d-legend" className="mb-3 text-md text-text-muted">
        상자 = 주제 영역(테이블 수 · 영역 안 관계 수) · 「건넘」 = 다른 영역과 잇는 관계 수 · 영역을
        열면 관계로 이어진 이웃 영역의 상자에 그 관계 수가 보입니다
      </p>
      {view === '지도' ? (
        <section aria-label="주제 영역 지도" data-design-id="PG-DSN-20:d-map">
          {!whole.data ? (
            <p role="status" className="text-md text-text-muted">
              그리는 중…
            </p>
          ) : (
            <ul className="grid gap-3 tablet:grid-cols-2 desktop:grid-cols-4">
              {map.subjects.map((subject) => {
                const selected = subject.name === area;
                const neighbor = linked.get(subject.name);
                const dim =
                  (area && !selected && !neighbor) || (keyword && !hitAreas.has(subject.name));
                return (
                  <li key={subject.name}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={`${subject.name} — 테이블 ${subject.tables} · 영역 안 관계 ${subject.inner} · 건너는 관계 ${subject.cross}${neighbor ? ` · 연 영역과 관계 ${neighbor}` : ''}`}
                      onClick={() => update('area', selected ? '' : subject.name)}
                      className={cn(
                        'flex w-full flex-col gap-1 rounded-card border-2 bg-surface-raised p-3 text-left transition-opacity hover:bg-state-hover',
                        selected ? 'border-brand-primary' : 'border-surface-border',
                        dim && 'opacity-40',
                      )}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <b className="min-w-0 text-lg text-text-strong">{subject.name}</b>
                        <b className="font-mono text-xl text-text-strong">{subject.tables}</b>
                      </span>
                      <span className="text-md text-text-muted">
                        영역 안 관계 {subject.inner} · 건넘 {subject.cross}
                      </span>
                      {neighbor ? (
                        <span className="text-md font-semibold text-tone-info-fg">
                          연 영역과 관계 {neighbor}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}
      {area ? (
        <section aria-label={`${area} 영역`} className="mt-4">
          <h3 className="mb-2 text-lg font-semibold">
            {area} — 테이블 {areaTables.filter((t) => subjectOf(t) === area).length} · 이웃{' '}
            {areaTables.filter((t) => subjectOf(t) !== area).length} · 관계 {areaRelations.length}
          </h3>
          <ul className="mb-3 flex flex-wrap gap-2" aria-label="영역의 테이블">
            {areaTables.map((table) => {
              const outside = subjectOf(table) !== area;
              return (
                <li key={table.id}>
                  <Link
                    to={tablePath(base, table.id)}
                    aria-current={table.id === focus ? 'true' : undefined}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-md hover:bg-state-hover',
                      outside
                        ? 'border-dashed border-surface-border text-text-muted'
                        : 'border-surface-border-strong bg-surface-raised text-text-strong',
                      table.id === focus && 'border-brand-primary font-semibold',
                      keyword && hit(table) && 'bg-state-selected',
                    )}
                  >
                    {table.title}
                    {outside ? <span className="text-sm">· {subjectOf(table)}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <section aria-label="관계 표" className="mt-4" data-design-id="PG-DSN-20:t-rel">
        {area || view === '표' ? (
          <DataTable<RelationRecord>
            label={area ? `${area} 영역의 관계 표` : '관계 표'}
            rows={
              area
                ? opened.data
                  ? areaRelations
                  : undefined
                : relations
                    .filter((relation) => {
                      if (!keyword) return true;
                      const parent = names.get(relation.field_values?.['trl.parent'] ?? '');
                      const child = names.get(relation.field_values?.['trl.child'] ?? '');
                      return (parent && hit(parent)) || (child && hit(child));
                    })
                    .slice(0, 100)
            }
            rowKey={(row) => row.id}
            emptyText="맞는 관계가 없습니다 — 영역을 바꾸거나 찾기를 비웁니다"
            emptyDesignId="PG-DSN-20:empty"
            stack
            columns={[
              {
                key: 'name',
                header: '관계 이름',
                className: 'min-w-40',
                cell: (row) => row.title ?? '',
              },
              {
                key: 'parent',
                header: '부모 테이블',
                cell: (row) => tableCell(row.field_values?.['trl.parent']),
              },
              {
                key: 'child',
                header: '자식 테이블',
                cell: (row) => tableCell(row.field_values?.['trl.child']),
              },
              {
                key: 'card',
                header: '카디널리티',
                className: 'font-mono',
                cell: (row) => row.field_values?.['trl.card'] ?? '',
              },
              { key: 'opt', header: '자식의 부모', cell: (row) => parentNeed(row.field_values) },
              {
                key: 'ident',
                header: '식별',
                cell: (row) => (row.field_values?.['trl.ident'] ? '식별' : '비식별'),
              },
              {
                key: 'state',
                header: '상태',
                cell: (row) => (
                  <StatusBadge tone={row.state === '승인' ? 'success' : 'progress'}>
                    {row.state}
                  </StatusBadge>
                ),
              },
            ]}
          />
        ) : (
          <DataTable<SubjectLink>
            label="영역 사이 관계"
            rows={whole.data ? map.links : undefined}
            rowKey={(row) => row.from + '→' + row.to}
            emptyText="영역을 건너는 관계가 없습니다"
            columns={[
              {
                key: 'from',
                header: '부모 영역',
                cell: (row) => (
                  <button
                    type="button"
                    onClick={() => update('area', row.from)}
                    className="text-text-link underline"
                  >
                    {row.from}
                  </button>
                ),
              },
              { key: 'arrow', header: '', cell: () => '→' },
              {
                key: 'to',
                header: '자식 영역',
                cell: (row) => (
                  <button
                    type="button"
                    onClick={() => update('area', row.to)}
                    className="text-text-link underline"
                  >
                    {row.to}
                  </button>
                ),
              },
              {
                key: 'count',
                header: '관계 수',
                className: 'text-right font-mono',
                cell: (row) => String(row.count),
              },
            ]}
          />
        )}
        {!area && view === '표' && relations.length > 100 ? (
          <p className="mt-2 text-md text-text-muted">
            관계가 많아 처음 100줄만 보입니다 — 주제 영역을 열거나 테이블을 찾아 좁힙니다
          </p>
        ) : null}
      </section>
    </div>
  );
}
