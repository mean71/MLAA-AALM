import { useState } from 'react';

import { cn } from '../../../shared/lib/cn';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { Tabs } from '../../../shared/ui/base/tabs';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useArchitectureStructure } from '../api/architecture';
import {
  exceptionsOf,
  layerMatrix,
  treeOf,
  visibleRows,
  type Element,
  type Relation,
} from '../model/structure';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const CELL =
  'border-b border-surface-divider px-3 py-2 align-top break-keep [overflow-wrap:anywhere]';
const HEAD =
  'border-b border-surface-border bg-table-header-bg px-3 py-2 text-left font-semibold whitespace-nowrap';
const FIELD = 'rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1';
const PAGE = 50;

const SUB_TABS = ['패키지 구조', '의존 규칙'] as const;
type SubTab = (typeof SUB_TABS)[number];

const DEPTHS = [
  ['모듈까지', 2],
  ['레이어 폴더까지', 3],
  ['파일까지', 99],
] as const;

const ONLY = ['전부', '예외만', '다시 볼 날이 지난 예외', '허용 목록 미정 모듈'] as const;
type Only = (typeof ONLY)[number];

const blank = <span className="text-text-muted">—</span>;

/**
 * 컴포넌트 · 패키지 구조(읽기) — 「패키지 구조」(계산한 나무 · 예외)와 「의존 규칙」(허용 의존 표 · 계층 허용 행렬).
 * 경로 · 행렬은 저장하지 않고 화면에서 계산한다. 긴 표는 50줄씩 나눠 그린다.
 */
export function ArchitectureStructurePage({ projectId }: { projectId: string }) {
  const [params, setParams] = useConditionParams();
  const tab: SubTab = params.get('view') === '의존 규칙' ? '의존 규칙' : '패키지 구조';
  const query = useArchitectureStructure(projectId);
  const data = query.data;
  const elements = data?.elements ?? [];
  const relations = data?.relations ?? [];
  const roots = elements.filter(
    (element) => element.kind === '컨테이너' || element.kind === '공유 코드',
  );
  const chosen = params.get('cont');
  const root = roots.find((element) => element.id === chosen) ?? roots[0];
  const [keyword, setKeyword] = useState('');
  const [only, setOnly] = useState<Only>('전부');
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(name, value);
    setParams(next, { replace: true });
  };

  return (
    <div data-screen-id="PG-DSN-03">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 data-design-id="PG-DSN-03:title" className="text-xl font-bold text-text-strong">
          컴포넌트 · 패키지 구조
          {root ? <span className="ml-2 text-md font-normal">{root.title}</span> : null}
        </h2>
        <label className="flex items-center gap-2 text-md text-text-muted">
          컨테이너
          <select
            data-design-id="PG-DSN-03:cont"
            className={FIELD + ' text-text-default'}
            value={root?.id ?? ''}
            onChange={(event) => set('cont', event.target.value)}
          >
            {roots.map((element) => (
              <option key={element.id} value={element.id}>
                {element.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-md text-text-muted">
          빠진 것만
          <select
            data-design-id="PG-DSN-03:only"
            className={FIELD + ' text-text-default'}
            value={only}
            onChange={(event) => setOnly(event.target.value as Only)}
          >
            {ONLY.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-md text-text-muted">
          찾기
          <input
            data-design-id="PG-DSN-03:kw"
            className={FIELD + ' text-text-default'}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </label>
        {/* 구조에서 정할 것이 생기면 결정 요청으로 올린다 — 결정 상세의 같은 단추와 같은 곳(결정 요청 새로 쓰기) */}
        <LinkButton
          data-design-id="PG-DSN-03:b-dq"
          className="ml-auto"
          to={'/projects/' + encodeURIComponent(projectId) + '/decision-requests?new=1'}
        >
          결정 요청 올리기
        </LinkButton>
      </div>
      {query.isError && !data ? (
        <ErrorState
          error={query.error}
          title="코드 구조를 불러오지 못했습니다"
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : !data ? (
        <div role="status" aria-label="불러오는 중">
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !root ? (
        <p className="rounded-card border border-surface-border bg-surface-raised p-6 text-text-default">
          컨테이너가 아직 없습니다 — 아키텍처 뷰에서 컨테이너를 더하면 그 안의 구조가 여기에
          보입니다
        </p>
      ) : (
        <div data-design-id="PG-DSN-03:tabs">
          <Tabs
            label="코드 구조 보기"
            items={SUB_TABS.map((item) => ({ id: item, label: item }))}
            value={tab}
            onChange={(next) => set('view', next)}
          >
            {tab === '패키지 구조' ? (
              <TreeView elements={elements} root={root} keyword={keyword} only={only} />
            ) : (
              <RulesView elements={elements} relations={relations} keyword={keyword} />
            )}
          </Tabs>
        </div>
      )}
    </div>
  );
}

function TreeView({
  elements,
  root,
  keyword,
  only,
}: {
  elements: readonly Element[];
  root: Element;
  keyword: string;
  only: Only;
}) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [depth, setDepth] = useState<number>(99);
  const all = treeOf(elements, root.id);
  const today = new Date().toISOString().slice(0, 10);
  const q = keyword.trim().toLowerCase();
  const filtered = only !== '전부' || !!q;
  const rows = (filtered ? all : visibleRows(all, folded, depth)).filter((row) => {
    const e = row.element;
    if (q && !`${e.title} ${e.folder ?? ''} ${row.path}`.toLowerCase().includes(q)) return false;
    if (only === '예외만') return !!e.exc_kind;
    if (only === '다시 볼 날이 지난 예외') return !!e.review_on && e.review_on < today;
    if (only === '허용 목록 미정 모듈') return e.allow_state === '미정';
    return true;
  });
  const frame = elements.find((element) => element.id === root.frame_id);
  const exceptions = exceptionsOf(all);
  return (
    <div className="flex flex-col gap-4">
      <dl
        data-design-id="PG-DSN-03-T1:rule"
        className="grid grid-cols-[max-content_1fr] gap-x-3 text-md"
      >
        <dt className="text-text-muted">코드 뿌리</dt>
        <dd>{root.code_root ?? <span className="text-text-muted">미정</span>}</dd>
        <dt className="text-text-muted">배치 방식</dt>
        <dd>{root.layout ?? <span className="text-text-muted">미정</span>}</dd>
        <dt className="text-text-muted">따르는 규칙 틀</dt>
        <dd>
          {frame ? (
            `${frame.title}${root.frame_ver ? ` v${root.frame_ver}` : ''}`
          ) : (
            <span className="text-text-muted">미정</span>
          )}
        </dd>
      </dl>
      <p data-design-id="PG-DSN-03-T1:root" className="text-md text-text-muted">
        경로는 코드 뿌리 아래로 폴더 이름(없으면 이름)을 이어 계산합니다
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label
          data-design-id="PG-DSN-03-T1:depth"
          className="flex items-center gap-2 text-md text-text-muted"
        >
          깊이
          <select
            className={FIELD + ' text-text-default'}
            value={depth}
            onChange={(event) => setDepth(Number(event.target.value))}
          >
            {DEPTHS.map(([name, value]) => (
              <option key={name} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          data-design-id="PG-DSN-03-T1:b-unfold"
          className={FIELD + ' text-md hover:bg-state-hover'}
          onClick={() => setFolded(new Set())}
        >
          모두 펴기
        </button>
        <button
          type="button"
          data-design-id="PG-DSN-03-T1:b-fold"
          className={FIELD + ' text-md hover:bg-state-hover'}
          onClick={() =>
            setFolded(
              new Set(
                all.filter((row) => row.element.comp_kind === '묶음 폴더').map((r) => r.element.id),
              ),
            )
          }
        >
          묶음까지 접기
        </button>
        <span className="text-md text-text-muted" role="status">
          {rows.length}줄 / 전체 {all.length}
        </span>
      </div>
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table
          aria-label="패키지 구조 트리"
          data-design-id="PG-DSN-03-T1:t-tree"
          className="w-full border-collapse text-md"
        >
          <thead>
            <tr>
              {['이름', '종류', '역할 종류', '책임', '공개', '이름에서 계산한 경로', '예외'].map(
                (name) => (
                  <th key={name} scope="col" className={HEAD}>
                    {name}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.element.id}>
                <td className={CELL} style={{ paddingLeft: 12 + row.depth * 16 }}>
                  {row.hasChildren && !filtered ? (
                    <button
                      type="button"
                      aria-expanded={!folded.has(row.element.id)}
                      aria-label={`${row.element.title} ${folded.has(row.element.id) ? '펴기' : '접기'}`}
                      className="mr-1 text-text-muted"
                      onClick={() => {
                        const next = new Set(folded);
                        if (!next.delete(row.element.id)) next.add(row.element.id);
                        setFolded(next);
                      }}
                    >
                      {folded.has(row.element.id) ? '▸' : '▾'}
                    </button>
                  ) : null}
                  {row.element.title}
                </td>
                <td className={CELL}>{row.element.kind}</td>
                <td className={CELL}>{row.element.comp_kind ?? blank}</td>
                <td className={CELL}>{row.element.description ?? blank}</td>
                <td className={CELL}>{row.element.public ?? blank}</td>
                <td className={cn(CELL, 'font-mono')}>{row.path || blank}</td>
                <td className={CELL}>{row.element.exc_kind ?? blank}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table
          aria-label="예외 표"
          data-design-id="PG-DSN-03-T1:t-exc"
          className="w-full border-collapse text-md"
        >
          <thead>
            <tr>
              {['경로', '예외 종류', '벗어난 규칙', '이유', '다시 볼 날'].map((name) => (
                <th key={name} scope="col" className={HEAD}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {exceptions.length ? (
              exceptions.map((row) => (
                <tr key={row.element.id}>
                  <td className={cn(CELL, 'font-mono')}>{row.path || row.element.title}</td>
                  <td className={CELL}>{row.element.exc_kind}</td>
                  <td className={CELL}>{row.element.exc_rule ?? blank}</td>
                  <td className={CELL}>{row.element.exc_reason ?? blank}</td>
                  <td className={CELL}>{row.element.review_on ?? blank}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className={CELL + ' text-text-muted'}>
                  규칙을 벗어난 폴더가 없습니다
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RulesView({
  elements,
  relations,
  keyword,
}: {
  elements: readonly Element[];
  relations: readonly Relation[];
  keyword: string;
}) {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const name = (id: string) => byId.get(id)?.title ?? '이름을 모르는 요소';
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const q = keyword.trim().toLowerCase();
  const rows = relations.filter(
    (relation) =>
      (!from || relation.from_id === from) &&
      (!to || relation.to_id === to) &&
      (!q || `${name(relation.from_id)} ${name(relation.to_id)}`.toLowerCase().includes(q)),
  );
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages);
  const matrix = layerMatrix(elements, relations);
  const ends = (key: 'from_id' | 'to_id') =>
    [...new Set(relations.map((relation) => relation[key]))].sort((a, b) =>
      name(a).localeCompare(name(b), 'ko'),
    );
  const pick = (label: string, value: string, change: (v: string) => void, ids: string[]) => (
    <label className="flex items-center gap-2 text-md text-text-muted">
      {label}
      <select
        className={FIELD + ' text-text-default'}
        value={value}
        onChange={(event) => {
          change(event.target.value);
          setPage(1);
        }}
      >
        <option value="">전체</option>
        {ids.map((id) => (
          <option key={id} value={id}>
            {name(id)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {pick('출발', from, setFrom, ends('from_id'))}
        {pick('도착', to, setTo, ends('to_id'))}
        <span className="text-md text-text-muted" role="status">
          허용 의존 {rows.length}건 / 전체 {relations.length}
        </span>
      </div>
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table
          aria-label="허용 의존 표"
          data-design-id="PG-DSN-03-T3:t-allow"
          className="w-full border-collapse text-md"
        >
          <thead>
            <tr>
              {['관계 종류', '출발', '도착', '허용 범위', '예외 이유', '다시 볼 날'].map((head) => (
                <th key={head} scope="col" className={HEAD}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.slice((at - 1) * PAGE, at * PAGE).map((relation) => (
                <tr key={relation.id}>
                  <td className={CELL}>허용 의존</td>
                  <td className={CELL}>{name(relation.from_id)}</td>
                  <td className={CELL}>{name(relation.to_id)}</td>
                  <td className={CELL}>{relation.scope ?? '어디서나'}</td>
                  <td className={CELL}>{relation.exc_reason ?? blank}</td>
                  <td className={CELL}>{relation.review_on ?? blank}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className={CELL + ' text-text-muted'}>
                  {relations.length
                    ? '조건에 맞는 허용 의존이 없습니다'
                    : '허용 의존이 아직 없습니다'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <nav aria-label="허용 의존 쪽" className="flex items-center gap-3 text-md">
          <button
            type="button"
            className={FIELD}
            disabled={at <= 1}
            onClick={() => setPage(at - 1)}
          >
            이전
          </button>
          <span>
            {at} / {pages}쪽
          </span>
          <button
            type="button"
            className={FIELD}
            disabled={at >= pages}
            onClick={() => setPage(at + 1)}
          >
            다음
          </button>
        </nav>
      ) : null}
      {matrix.layers.length ? (
        <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
          <table
            aria-label="레이어 허용 행렬"
            data-design-id="PG-DSN-03-T3:t-layer"
            className="border-collapse text-md"
          >
            <thead>
              <tr>
                <th scope="col" className={HEAD}>
                  출발 ＼ 도착
                </th>
                {matrix.layers.map((layer) => (
                  <th key={layer.id} scope="col" className={HEAD}>
                    {layer.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.layers.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className={CELL + ' text-left whitespace-nowrap'}>
                    {row.title}
                  </th>
                  {matrix.layers.map((column) => {
                    const value = row.id === column.id ? null : matrix.cell(row.id, column.id);
                    return (
                      <td
                        key={column.id}
                        className={cn(CELL, value === '안 됨' && 'text-text-muted')}
                      >
                        {value ?? '·'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
