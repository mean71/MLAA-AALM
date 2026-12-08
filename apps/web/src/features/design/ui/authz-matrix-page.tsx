import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { formatWhen } from '../../../shared/lib/when';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { Tabs } from '../../../shared/ui/base/tabs';
import {
  MatrixGrid,
  type MatrixColumn,
  type MatrixRow,
} from '../../../shared/ui/matrix/matrix-grid';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { ErrorState, NotFoundState, StatePanel } from '../../../shared/ui/state/state-panel';
import { HttpError } from '../../../shared/api/http-error';
import { useAuthzMatrix } from '../api/design';
import {
  ACTION_FILTERS,
  AGENT_COLUMN,
  agentMark,
  cellIndex,
  cellMark,
  columnGroups,
  filterActions,
  type ActionFilter,
  type AuthzRole,
} from '../model/authz-matrix';

const SELECT =
  'rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-md text-text-default';

type Tab = 'matrix' | 'roles';

/** 펼친 칸 · 줄의 글 — 이름표와 글 */
function Lines({ lines }: { lines: { label: string; text: string }[] }) {
  return lines.length ? (
    <dl className="grid grid-cols-[4rem_1fr] gap-x-3 gap-y-1 text-md">
      {lines.map((line) => (
        <div key={line.label + line.text} className="contents">
          <dt className="text-text-muted">{line.label}</dt>
          <dd className="break-keep whitespace-pre-line text-text-default">{line.text}</dd>
        </div>
      ))}
    </dl>
  ) : null;
}

/**
 * 권한 매트릭스 — 그 프로젝트가 설계한 권한 설계 기록 하나를 줄 = 행위 · 열 = 역할(범위로 묶음) + 에이전트로 보인다. 이 서비스의 권한 설정을 읽지
 * 않는다(권한 설계 기록만). 칸은 기호 + 글, 조건 칸을 누르면 조건 글이 그 줄 아래에 펼쳐진다. 첫 판은 읽기만.
 */
export function AuthzMatrixPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [recordId, setRecordId] = useState('');
  const [tab, setTab] = useState<Tab>('matrix');
  const [role, setRole] = useState('');
  const [filter, setFilter] = useState<ActionFilter>('all');
  const [keyword, setKeyword] = useState('');
  const query = useAuthzMatrix(projectId, recordId);
  const data = query.data;

  const find = useMemo(() => cellIndex(data?.cells ?? []), [data]);
  const actions = useMemo(
    () => filterActions(data?.actions ?? [], data?.cells ?? [], filter, keyword),
    [data, filter, keyword],
  );
  const groups = useMemo(() => columnGroups(data?.roles ?? [], role), [data, role]);
  const byId = useMemo(() => new Map((data?.actions ?? []).map((a) => [a.action_id, a])), [data]);

  if (query.isError) {
    if (query.error instanceof HttpError && query.error.status === 404) {
      return <NotFoundState onHome={() => void navigate('/')} />;
    }
    return (
      <ErrorState
        error={query.error}
        title="권한 매트릭스를 불러오지 못했습니다"
        onRetry={() => void query.refetch()}
      />
    );
  }

  const head = data?.design;
  const counts = data?.counts;
  const rows: MatrixRow[] = actions.map((action) => ({
    key: action.action_id,
    header: action.name,
    sub: action.action_id,
    badges: [action.human_only ? '사람만' : '', action.no_role ? '역할 없음' : ''].filter(Boolean),
  }));
  const mark = (row: MatrixRow, column: MatrixColumn) => {
    const action = byId.get(row.key);
    const m =
      column.key === AGENT_COLUMN && action
        ? agentMark(action)
        : cellMark(find(row.key, column.key));
    return { ...m, detail: m.lines.length ? <Lines lines={m.lines} /> : undefined };
  };
  const rowDetail = (row: MatrixRow) => {
    const action = byId.get(row.key);
    if (!action) return null;
    const lines = [
      { label: '사람만', text: action.human_only ? '예 — 에이전트 연결로는 하지 못함' : '아니오' },
      {
        label: '에이전트',
        text: action.agent + (action.agent_rule ? ' — ' + action.agent_rule : ''),
      },
      ...(action.basis ? [{ label: '근거', text: action.basis }] : []),
    ];
    return (
      <div className="flex flex-col gap-2">
        <p className="font-semibold text-text-strong">
          {action.name}{' '}
          <span className="font-mono text-sm text-text-muted">{action.action_id}</span>
        </p>
        <Lines lines={lines} />
      </div>
    );
  };

  const tiles: { label: string; value: number | undefined }[] = [
    { label: '역할', value: counts?.roles },
    { label: '행위', value: counts?.actions },
    { label: '예 셀', value: counts?.yes },
    { label: '조건 셀', value: counts?.conditional },
    { label: '아니오 셀', value: counts?.no },
    { label: '역할 없는 행위', value: counts?.no_role },
  ];

  return (
    <div data-screen-id="PG-DSN-41">
      <PageHead
        title="권한 매트릭스"
        titleDesignId="PG-DSN-41:title"
        note={counts ? `역할 ${counts.roles} · 행위 ${counts.actions}` : undefined}
      />
      {query.isPending ? (
        <Skeleton className="h-96" />
      ) : !head ? (
        <StatePanel
          role="status"
          title="권한 설계 기록이 없습니다"
          message="이 프로젝트에 권한 설계 기록이 없습니다 — 권한 설계 기록이 실리면 여기에 역할 × 행위 행렬이 보입니다"
        />
      ) : (
        <>
          <section
            aria-label="권한 설계 기록"
            data-design-id="PG-DSN-41:asof"
            className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-surface-border bg-surface-raised px-4 py-2 text-md"
          >
            <span className="text-text-muted">권한 정의서</span>
            {data.designs.length > 1 ? (
              <label className="flex items-center gap-2">
                <span className="sr-only">권한 설계 고르기</span>
                <select
                  className={SELECT}
                  value={head.id}
                  onChange={(e) => setRecordId(e.target.value)}
                >
                  {data.designs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.no} {d.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <b className="text-text-strong">
                {head.no} {head.title}
              </b>
            )}
            <span>대상 시스템 {head.system || '미정'}</span>
            <span className="rounded-full border border-surface-border-strong px-2 text-sm">
              {head.state}
            </span>
            <span className="text-text-muted">
              버전 {head.version} · {formatWhen(head.record_version_at)} 저장
            </span>
          </section>
          <dl
            data-design-id="PG-DSN-41:d-sum"
            className="mb-4 grid grid-cols-2 gap-2 tablet:grid-cols-3 desktop:grid-cols-6"
          >
            {tiles.map((tile) => (
              <div
                key={tile.label}
                className="rounded-card border border-surface-border bg-surface-raised px-3 py-2"
              >
                <dt className="text-sm text-text-muted">{tile.label}</dt>
                <dd className="text-xl font-bold text-text-strong">{tile.value ?? 0}</dd>
              </div>
            ))}
          </dl>
          <div data-design-id="PG-DSN-41:tabs">
            <Tabs
              label="권한 매트릭스의 보기"
              items={[
                { id: 'matrix', label: '역할 × 행위' },
                { id: 'roles', label: '역할', count: counts?.roles },
              ]}
              value={tab}
              onChange={setTab}
            >
              {tab === 'matrix' ? (
                <div className="flex flex-col gap-3">
                  <div
                    data-design-id="PG-DSN-41:q"
                    className="flex flex-wrap items-center gap-x-4 gap-y-2"
                  >
                    <label className="flex items-center gap-2">
                      <span aria-hidden="true" className="text-md text-text-muted">
                        행위 찾기
                      </span>
                      <input
                        type="search"
                        aria-label="행위 찾기"
                        placeholder="이름이나 행위 ID"
                        maxLength={100}
                        className={SELECT + ' w-48'}
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span aria-hidden="true" className="text-md text-text-muted">
                        역할
                      </span>
                      <select
                        aria-label="역할"
                        className={SELECT}
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      >
                        <option value="">모든 역할</option>
                        {data.roles.map((r) => (
                          <option key={r.role_id} value={r.role_id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-2">
                      <span aria-hidden="true" className="text-md text-text-muted">
                        보기
                      </span>
                      <select
                        aria-label="보기"
                        className={SELECT}
                        value={filter}
                        onChange={(e) => setFilter(e.target.value as ActionFilter)}
                      >
                        {ACTION_FILTERS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span
                      role="status"
                      aria-live="polite"
                      className="ml-auto text-md text-text-muted"
                    >
                      행위 {actions.length} / {data.actions.length}
                    </span>
                  </div>
                  <p
                    className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted"
                    aria-label="범례"
                  >
                    <span>
                      <span className="text-tone-success-fg">●</span> 예
                    </span>
                    <span>
                      <span className="text-tone-warning-fg">◐</span> 조건 — 눌러 조건 글을 본다
                    </span>
                    <span>– 아니오 — 이유가 적힌 칸은 눌러 본다</span>
                    <span>빈 칸 = 그 역할에 행위 없음(기본 거부)</span>
                  </p>
                  {rows.length ? (
                    <MatrixGrid
                      label="역할 × 행위 표"
                      rowHeader="행위"
                      rows={rows}
                      groups={groups}
                      mark={mark}
                      rowDetail={rowDetail}
                      designId="PG-DSN-41:d-mx"
                    />
                  ) : (
                    <p
                      role="status"
                      className="rounded-card border border-surface-border px-4 py-6 text-center"
                    >
                      조건에 맞는 행위가 없습니다 — 보기를 「전체 행위」로 바꿔 모두 봅니다
                    </p>
                  )}
                </div>
              ) : (
                <div data-design-id="PG-DSN-41:t-role">
                  <DataTable<AuthzRole>
                    label="역할 표"
                    stack
                    columns={[
                      {
                        key: 'name',
                        header: '역할',
                        cell: (r) => (
                          <button
                            type="button"
                            className="font-semibold text-text-link underline-offset-2 hover:underline"
                            onClick={() => {
                              setRole(r.role_id);
                              setTab('matrix');
                            }}
                          >
                            {r.name}
                          </button>
                        ),
                      },
                      { key: 'scope', header: '범위', cell: (r) => r.scope || '미정' },
                      {
                        key: 'holder',
                        header: '붙는 계정',
                        cell: (r) => r.holder || '미정',
                        phone: false,
                      },
                      {
                        key: 'duty',
                        header: '하는 일',
                        cell: (r) => r.duty || '미정',
                        phone: false,
                      },
                      { key: 'yes', header: '예 수', cell: (r) => r.yes },
                      { key: 'conditional', header: '조건 수', cell: (r) => r.conditional },
                    ]}
                    rows={data.roles}
                    rowKey={(r) => r.role_id}
                    emptyText="적힌 역할이 없습니다"
                  />
                </div>
              )}
            </Tabs>
          </div>
        </>
      )}
    </div>
  );
}
