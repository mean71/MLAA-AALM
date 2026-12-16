import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import type {
  ArchitectureConstraint,
  ArchitectureLinked,
  ArchitectureScenario,
} from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { Tabs } from '../../../shared/ui/base/tabs';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { TrashConfirm, TrashList, trashSummary } from '../../foundation/records';
import { useArchitectureDrivers } from '../api/architecture';
import { useCanWriteArchitecture } from '../api/write';
import { DriverWritePanel, type DriverKind } from './driver-write';
import { NoticeLine, trashNotice, type TrashNotice } from './trash-undo';
import { DRIVER_TABS, type DriverTab } from '../model/architecture';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const CELL =
  'border-b border-surface-divider px-3 py-2 align-top break-keep [overflow-wrap:anywhere]';
const HEAD =
  'border-b border-surface-border bg-table-header-bg px-3 py-2 text-left font-semibold whitespace-nowrap';

const ONLY = [
  '전부',
  '다루는 결정이 없는 드라이버',
  '근거가 가설인 목표치',
  '검증 방법 없는 시나리오',
] as const;
type Only = (typeof ONLY)[number];

type Picked =
  | { kind: 'scenario'; row: ArchitectureScenario }
  | { kind: 'constraint'; row: ArchitectureConstraint };

function measure(row: ArchitectureScenario): string | null {
  const v = row.field_values;
  if (!v['qas.target']) return null;
  return v['qas.unit'] ? `${v['qas.target']} ${v['qas.unit']}` : v['qas.target'];
}

function keepScenario(only: Only, row: ArchitectureScenario): boolean {
  if (only === '다루는 결정이 없는 드라이버')
    return row.field_values['qas.driver'] && !row.decisions.length;
  if (only === '근거가 가설인 목표치') return row.field_values['qas.basis'] === '실측 전 가설';
  if (only === '검증 방법 없는 시나리오') return !(row.field_values['qas.verify'] ?? []).length;
  return true;
}

/** 이어진 기록 — 결정이면 결정 상세로, 요구면 요구 상세로 */
function Links({
  items,
  to,
  empty,
}: {
  items: readonly ArchitectureLinked[];
  to: (id: string) => string;
  empty: string;
}) {
  if (!items.length) return <span className="text-text-muted">{empty}</span>;
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.id}>
          <Link to={to(item.id)} className="text-text-link underline">
            <span className="font-mono text-sm">{item.no}</span> {item.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * 드라이버 · 결정 · 위험 — 구조를 정하게 만든 품질 속성 시나리오와 제약, 그 드라이버 · 요소에 이은 결정과 위험. 줄을 고르면 옆 상세에서 이은 요구 ·
 * 결정으로 건너간다. 쓰기 권한이 있으면 시나리오 · 제약 줄마다 [편집] · [삭제](휴지통)가 있다.
 * 옮긴 직후에는 알림의 [되돌리기]로, 그 뒤에는 [휴지통]에서 그 탭 종류의 기록을 복원한다(뷰 탭의 요소 · 관계와 같은 휴지통 보기).
 */
export function ArchitectureDriversPage({ projectId }: { projectId: string }) {
  const [params, setParams] = useConditionParams();
  const tab = (DRIVER_TABS as readonly string[]).includes(params.get('view') ?? '')
    ? (params.get('view') as DriverTab)
    : '품질 시나리오';
  const [attr, setAttr] = useState('');
  const [only, setOnly] = useState<Only>('전부');
  const [picked, setPicked] = useState<Picked | null>(null);
  const canWrite = useCanWriteArchitecture(projectId);
  const [writing, setWriting] = useState<{ kind: DriverKind; id?: string } | null>(null);
  const [removing, setRemoving] = useState<{
    id: string;
    no: string;
    title: string;
    version: number;
  } | null>(null);
  const [notice, setNotice] = useState<TrashNotice | null>(null);
  // 휴지통 보기 — 주소에 남아 새로 고침 · 뒤로 가기에 그대로다(뷰 탭과 같음)
  const bin = params.get('bin') === '1';
  const setBin = (on: boolean) => {
    const p = new URLSearchParams(params);
    if (on) p.set('bin', '1');
    else p.delete('bin');
    setParams(p, { replace: true });
  };
  /** 새 패널을 열 때 앞 저장의 알림을 지운다 */
  const openWriting = (next: { kind: DriverKind; id?: string }) => {
    setNotice(null);
    setWriting(next);
  };
  const query = useArchitectureDrivers(projectId);
  const data = query.data;
  const base = '/projects/' + encodeURIComponent(projectId);
  const toDecision = (id: string) => base + '/decisions/' + encodeURIComponent(id);
  const toRequirement = (id: string) => base + '/requirements/' + encodeURIComponent(id);
  const attrs = useMemo(
    () => [...new Set((data?.scenarios ?? []).map((s) => s.field_values['qas.attr']))],
    [data],
  );
  const scenarios = useMemo(
    () =>
      (data?.scenarios ?? []).filter(
        (s) => (!attr || s.field_values['qas.attr'] === attr) && keepScenario(only, s),
      ),
    [data, attr, only],
  );
  const constraints = useMemo(
    () =>
      (data?.constraints ?? []).filter(
        (c) =>
          only === '전부' ||
          (only === '다루는 결정이 없는 드라이버' &&
            c.field_values['cns.driver'] &&
            !c.decisions.length),
      ),
    [data, only],
  );
  const rowActions: RowActions | undefined = canWrite
    ? {
        edit: (next) => {
          setRemoving(null);
          setPicked(null);
          openWriting({ kind: next.kind, id: next.row.id });
        },
        remove: (next) => {
          setWriting(null);
          setNotice(null);
          setRemoving({
            id: next.row.id,
            no: next.row.no,
            title: next.row.title,
            version: next.row.version,
          });
        },
      }
    : undefined;
  const setTab = (next: DriverTab) => {
    const p = new URLSearchParams(params);
    if (next === '품질 시나리오') p.delete('view');
    else p.set('view', next);
    if (next !== '품질 시나리오' && next !== '제약') p.delete('bin');
    setParams(p, { replace: true });
    setPicked(null);
  };

  const counts = data
    ? `시나리오 ${data.scenarios.length} · 제약 ${data.constraints.length} · 결정 ${data.decisions.length} · 위험 ${data.risks.length}`
    : '…';

  return (
    <div data-screen-id="PG-DSN-09">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 data-design-id="PG-DSN-09:title" className="text-xl font-bold text-text-strong">
          드라이버 · 결정 · 위험
        </h2>
        <span className="text-md text-text-muted">{counts}</span>
      </div>
      <div data-design-id="PG-DSN-09:view">
        <Tabs
          label="드라이버 보기"
          items={DRIVER_TABS.map((item) => ({ id: item, label: item }))}
          value={tab}
          onChange={setTab}
        >
          {tab === '품질 시나리오' || tab === '제약' ? (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              {tab === '품질 시나리오' ? (
                <label className="flex items-center gap-2 text-md text-text-muted">
                  품질 속성
                  <select
                    data-design-id="PG-DSN-09:q"
                    value={attr}
                    onChange={(event) => setAttr(event.target.value)}
                    className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
                  >
                    <option value="">전체</option>
                    {attrs.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="flex items-center gap-2 text-md text-text-muted">
                빠진 것만
                <select
                  data-design-id="PG-DSN-09:only"
                  value={only}
                  onChange={(event) => setOnly(event.target.value as Only)}
                  className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
                >
                  {(tab === '제약' ? ONLY.slice(0, 2) : ONLY).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
          {canWrite && (tab === '품질 시나리오' || tab === '제약') ? (
            <div className="mb-3">
              <button
                type="button"
                data-design-id="PG-DSN-09:b-new"
                onClick={() => {
                  setRemoving(null);
                  openWriting({ kind: tab === '제약' ? 'constraint' : 'scenario' });
                }}
                className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md hover:bg-state-hover"
              >
                시나리오 · 제약 더하기
              </button>
              <button
                type="button"
                data-design-id="PG-DSN-09:b-bin"
                aria-pressed={bin}
                onClick={() => {
                  setWriting(null);
                  setRemoving(null);
                  setPicked(null);
                  // 휴지통 보기에서 복원할 수 있으니 앞 알림의 [되돌리기]는 거둔다(같은 기록을 두 번 꺼내지 않게)
                  setNotice(null);
                  setBin(!bin);
                }}
                className={cn(
                  'ml-2 rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md hover:bg-state-hover',
                  bin && 'bg-state-selected',
                )}
              >
                휴지통{bin ? ' 닫기' : ''}
              </button>
            </div>
          ) : null}
          <NoticeLine projectId={projectId} notice={notice} onChange={setNotice} />
          {removing ? (
            <div className="mb-3">
              <TrashConfirm
                projectId={projectId}
                targets={[removing]}
                onCancel={() => setRemoving(null)}
                onDone={(results) => {
                  setRemoving(null);
                  setPicked(null);
                  setNotice(trashNotice(trashSummary(results), results, [removing]));
                }}
              />
            </div>
          ) : null}
          {query.isError && !data ? (
            <ErrorState
              error={query.error}
              title="드라이버를 불러오지 못했습니다"
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : bin && (tab === '품질 시나리오' || tab === '제약') ? (
            <TrashList
              key={tab}
              projectId={projectId}
              designId="PG-DSN-09:t-bin"
              kind={tab === '제약' ? '제약' : '품질 속성 시나리오'}
              label={tab === '제약' ? '휴지통의 제약' : '휴지통의 품질 속성 시나리오'}
              canWrite={canWrite}
              page={1}
              size={25}
              onPage={() => undefined}
            />
          ) : !data ? (
            <div role="status" aria-label="불러오는 중">
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <div
              className={cn(
                'grid gap-4',
                (picked || writing) &&
                  (tab === '품질 시나리오' || tab === '제약') &&
                  'desktop:grid-cols-[minmax(0,1fr)_22rem]',
              )}
            >
              <div className="min-w-0">
                {tab === '품질 시나리오' ? (
                  <ScenarioTable
                    rows={scenarios}
                    picked={picked}
                    onPick={setPicked}
                    actions={rowActions}
                  />
                ) : tab === '유틸리티 트리' ? (
                  <UtilityTree rows={data.scenarios} />
                ) : tab === '제약' ? (
                  <ConstraintTable
                    rows={constraints}
                    picked={picked}
                    onPick={setPicked}
                    actions={rowActions}
                  />
                ) : tab === '결정' ? (
                  <Table
                    designId="PG-DSN-09:t-dec"
                    label="결정 표"
                    heads={['번호', '제목', '상태', '닿는 요소', '정한 날']}
                    empty="이 프로젝트의 아키텍처 결정이 아직 없습니다 — 결정을 요소나 드라이버에 이으면 여기에 보입니다"
                    rows={data.decisions.map((d) => ({
                      key: d.id,
                      cells: [
                        <span key="n" className="font-mono">
                          {d.no}
                        </span>,
                        <Link key="t" to={toDecision(d.id)} className="text-text-link underline">
                          {d.title}
                        </Link>,
                        <StatusBadge
                          key="s"
                          tone={
                            d.state === '승인' ? 'success' : d.state === '제안' ? 'info' : 'neutral'
                          }
                        >
                          {d.state}
                        </StatusBadge>,
                        d.targets.map((t) => t.title).join(', '),
                        d.date ?? '미정',
                      ],
                    }))}
                  />
                ) : (
                  <Table
                    designId="PG-DSN-09:t-rsk"
                    label="위험 표"
                    heads={['번호', '설명', '종류', '닿는 요소']}
                    empty="아키텍처에 걸린 위험이 없습니다"
                    rows={data.risks.map((r) => ({
                      key: r.id,
                      cells: [
                        <span key="n" className="font-mono">
                          {r.no}
                        </span>,
                        r.title,
                        r.kind,
                        r.targets.map((t) => t.title).join(', '),
                      ],
                    }))}
                  />
                )}
              </div>
              {writing && (tab === '품질 시나리오' || tab === '제약') ? (
                <DriverWritePanel
                  key={writing.id ?? 'new'}
                  projectId={projectId}
                  kind={writing.kind}
                  recordId={writing.id}
                  onKind={(kind) => setWriting({ kind })}
                  onClose={() => setWriting(null)}
                  onSaved={() => {
                    setWriting((current) => (current === writing ? null : current));
                    setPicked(null);
                    setNotice({ ok: true, text: '저장했습니다' });
                  }}
                />
              ) : picked && (tab === '품질 시나리오' || tab === '제약') ? (
                <aside
                  data-design-id="PG-DSN-09:p-pick"
                  aria-labelledby="driver-picked"
                  className="flex min-w-0 flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
                >
                  <div className="flex items-start gap-2">
                    <h3 id="driver-picked" className="text-lg font-bold text-text-strong">
                      <span className="mr-1 font-mono text-md text-text-muted">
                        {picked.row.no}
                      </span>
                      {picked.row.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setPicked(null)}
                      className="ml-auto rounded-md border border-surface-border px-2 text-md text-text-muted hover:bg-state-hover"
                    >
                      닫기
                    </button>
                  </div>
                  {canWrite ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRemoving(null);
                          openWriting({ kind: picked.kind, id: picked.row.id });
                        }}
                        className="rounded-md border border-surface-border-strong px-3 py-1 text-md hover:bg-state-hover"
                      >
                        편집
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWriting(null);
                          setRemoving({
                            id: picked.row.id,
                            no: picked.row.no,
                            title: picked.row.title,
                            version: picked.row.version,
                          });
                        }}
                        className="rounded-md border border-surface-border-strong px-3 py-1 text-md hover:bg-state-hover"
                      >
                        삭제
                      </button>
                    </div>
                  ) : null}
                  <Detail picked={picked} />
                  <section
                    data-design-id="PG-DSN-09:b-more"
                    className="flex flex-col gap-2 text-md"
                  >
                    <h4 className="font-semibold text-text-strong">다루는 결정</h4>
                    <Links
                      items={picked.row.decisions}
                      to={toDecision}
                      empty="다루는 결정이 없습니다"
                    />
                    <h4 className="font-semibold text-text-strong">이은 요구</h4>
                    <Links
                      items={picked.row.requirements}
                      to={toRequirement}
                      empty="이은 요구가 없습니다"
                    />
                  </section>
                </aside>
              ) : null}
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}

function Detail({ picked }: { picked: Picked }) {
  const pairs: Array<[string, string | null | undefined]> =
    picked.kind === 'scenario'
      ? [
          ['품질 속성', picked.row.field_values['qas.attr']],
          ['세부 속성', picked.row.field_values['qas.sub']],
          ['자극원', picked.row.field_values['qas.source']],
          ['자극', picked.row.field_values['qas.stimulus']],
          ['환경', picked.row.field_values['qas.env']],
          ['대상', picked.row.field_values['qas.artifact']],
          ['응답', picked.row.field_values['qas.response']],
          ['응답 측정', measure(picked.row)],
          ['목표치 근거', picked.row.field_values['qas.basis']],
          ['기준선 실측값', picked.row.field_values['qas.baseline']],
          [
            '중요도 · 난이도',
            `${picked.row.field_values['qas.importance']} · ${picked.row.field_values['qas.difficulty']}`,
          ],
          ['검증 방법', (picked.row.field_values['qas.verify'] ?? []).join(', ')],
        ]
      : [
          ['종류', picked.row.field_values['cns.kind']],
          ['출처', picked.row.field_values['cns.source']],
          ['설명', picked.row.description],
        ];
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-md">
      {pairs.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-text-muted">{name}</dt>
          <dd className="break-keep [overflow-wrap:anywhere]">
            {value ? value : <span className="text-text-muted">미정</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function rowProps(on: boolean, pick: () => void) {
  return {
    tabIndex: 0,
    'aria-current': on ? ('true' as const) : undefined,
    onClick: pick,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        pick();
      }
    },
    className: cn('cursor-pointer hover:bg-state-hover', on && 'bg-state-selected'),
  };
}

interface RowActions {
  edit: (target: Picked) => void;
  remove: (target: Picked) => void;
}

/** 줄의 [편집] · [삭제] — 줄 누르기(옆에서 보기)와 겹치지 않게 사건을 여기서 멈춘다 */
function RowButtons({ target, actions }: { target: Picked; actions: RowActions }) {
  return (
    <td className={CELL + ' whitespace-nowrap'}>
      {(['편집', '삭제'] as const).map((name) => (
        <button
          key={name}
          type="button"
          aria-label={`${target.row.title} ${name}`}
          className="mr-2 text-md text-text-link underline"
          onKeyDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            if (name === '편집') actions.edit(target);
            else actions.remove(target);
          }}
        >
          {name}
        </button>
      ))}
    </td>
  );
}

function ScenarioTable({
  rows,
  picked,
  onPick,
  actions,
}: {
  actions?: RowActions;
  rows: readonly ArchitectureScenario[];
  picked: Picked | null;
  onPick: (p: Picked) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
      <table
        data-design-id="PG-DSN-09:t-qs"
        className="w-full min-w-[60rem] border-collapse text-md"
      >
        <caption className="sr-only">품질 시나리오 표 — 줄을 고르면 옆에 상세</caption>
        <thead>
          <tr>
            <th scope="col" className={HEAD + ' w-44'}>
              번호 · 제목
            </th>
            <th scope="col" className={HEAD + ' w-28'}>
              품질 속성
            </th>
            <th scope="col" className={HEAD}>
              자극
            </th>
            <th scope="col" className={HEAD}>
              응답
            </th>
            <th scope="col" className={HEAD + ' w-40'}>
              응답 측정
            </th>
            <th scope="col" className={HEAD + ' w-24'}>
              목표치 근거
            </th>
            <th scope="col" className={HEAD + ' w-16'}>
              중요도
            </th>
            <th scope="col" className={HEAD + ' w-16'}>
              난이도
            </th>
            <th scope="col" className={HEAD + ' w-24'}>
              검증 방법
            </th>
            <th scope="col" className={HEAD + ' w-20'}>
              드라이버
            </th>
            {actions ? (
              <th scope="col" className={HEAD + ' w-24'}>
                <span className="sr-only">줄 동작</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((s) => {
              const on = picked?.kind === 'scenario' && picked.row.id === s.id;
              const v = s.field_values;
              return (
                <tr key={s.id} {...rowProps(on, () => onPick({ kind: 'scenario', row: s }))}>
                  <td className={CELL}>
                    <span className="block font-mono text-sm text-text-muted">{s.no}</span>
                    <b className="text-text-strong">{s.title}</b>
                  </td>
                  <td className={CELL}>
                    {v['qas.attr']}
                    {v['qas.sub'] ? (
                      <small className="block text-text-muted">{v['qas.sub']}</small>
                    ) : null}
                  </td>
                  <td className={CELL}>
                    {v['qas.stimulus'] ?? <span className="text-text-muted">미정</span>}
                  </td>
                  <td className={CELL}>
                    {v['qas.response'] ?? <span className="text-text-muted">미정</span>}
                  </td>
                  <td className={CELL}>
                    {measure(s) ?? <span className="text-text-muted">미정</span>}
                  </td>
                  <td className={CELL}>
                    {v['qas.basis'] ?? <span className="text-text-muted">미정</span>}
                  </td>
                  <td className={CELL}>{v['qas.importance']}</td>
                  <td className={CELL}>{v['qas.difficulty']}</td>
                  <td className={CELL}>
                    {(v['qas.verify'] ?? []).join(', ') || (
                      <span className="text-text-muted">없음</span>
                    )}
                  </td>
                  <td className={CELL}>
                    {v['qas.driver'] ? (
                      <StatusBadge tone={s.decisions.length ? 'success' : 'warning'}>
                        {s.decisions.length ? `결정 ${s.decisions.length}` : '결정 없음'}
                      </StatusBadge>
                    ) : (
                      '아님'
                    )}
                  </td>
                  {actions ? (
                    <RowButtons target={{ kind: 'scenario', row: s }} actions={actions} />
                  ) : null}
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={actions ? 11 : 10} className={CELL + ' py-4 text-text-muted'}>
                품질 시나리오가 아직 없습니다
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ConstraintTable({
  rows,
  picked,
  onPick,
  actions,
}: {
  actions?: RowActions;
  rows: readonly ArchitectureConstraint[];
  picked: Picked | null;
  onPick: (p: Picked) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
      <table data-design-id="PG-DSN-09:t-con" className="w-full border-collapse text-md">
        <caption className="sr-only">제약 표 — 줄을 고르면 옆에 상세</caption>
        <thead>
          <tr>
            {['번호', '종류', '설명', '출처', '드라이버', '이은 요구'].map((name) => (
              <th key={name} scope="col" className={HEAD}>
                {name}
              </th>
            ))}
            {actions ? (
              <th scope="col" className={HEAD}>
                <span className="sr-only">줄 동작</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((c) => {
              const on = picked?.kind === 'constraint' && picked.row.id === c.id;
              return (
                <tr key={c.id} {...rowProps(on, () => onPick({ kind: 'constraint', row: c }))}>
                  <td className={CELL + ' font-mono'}>{c.no}</td>
                  <td className={CELL}>{c.field_values['cns.kind']}</td>
                  <td className={CELL}>{c.title}</td>
                  <td className={CELL}>{c.field_values['cns.source'] ?? '—'}</td>
                  <td className={CELL}>{c.field_values['cns.driver'] ? '예' : '아니오'}</td>
                  <td className={CELL}>{c.requirements.length}</td>
                  {actions ? (
                    <RowButtons target={{ kind: 'constraint', row: c }} actions={actions} />
                  ) : null}
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={actions ? 7 : 6} className={CELL + ' py-4 text-text-muted'}>
                제약이 아직 없습니다
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** 유틸리티 트리 — 품질 속성 › 세부 속성 › 시나리오(중요도 · 난이도). 같은 내용은 품질 시나리오 표 */
function UtilityTree({ rows }: { rows: readonly ArchitectureScenario[] }) {
  const groups = new Map<string, Map<string, ArchitectureScenario[]>>();
  for (const s of rows) {
    const attr = s.field_values['qas.attr'];
    const sub = s.field_values['qas.sub'] ?? '세부 속성 미정';
    const inner = groups.get(attr) ?? new Map<string, ArchitectureScenario[]>();
    inner.set(sub, [...(inner.get(sub) ?? []), s]);
    groups.set(attr, inner);
  }
  const subs = [...groups.values()].reduce((n, g) => n + g.size, 0);
  if (!rows.length)
    return (
      <p className="rounded-card border border-surface-border bg-surface-raised p-6">
        품질 시나리오가 아직 없습니다
      </p>
    );
  return (
    <section
      data-design-id="PG-DSN-09:d-tree"
      aria-label={`유틸리티 트리 — 품질 속성 ${groups.size} · 세부 속성 ${subs} · 시나리오 ${rows.length}`}
      className="rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <ul className="flex flex-col gap-3">
        {[...groups.entries()].map(([attr, inner]) => (
          <li key={attr} className="grid gap-2 desktop:grid-cols-[10rem_minmax(0,1fr)]">
            <b className="rounded-md bg-state-selected px-3 py-2 text-text-strong">{attr}</b>
            <ul className="flex flex-col gap-2">
              {[...inner.entries()].map(([sub, list]) => (
                <li key={sub} className="grid gap-2 tablet:grid-cols-[12rem_minmax(0,1fr)]">
                  <span className="rounded-md border border-surface-border px-3 py-2 text-text-default">
                    {sub}
                  </span>
                  <ul className="flex flex-col gap-1">
                    {list.map((s) => (
                      <li
                        key={s.id}

                        className={cn(
                          'flex flex-wrap items-baseline gap-x-2 rounded-md border px-3 py-2',
                          s.field_values['qas.importance'] === '상'
                            ? 'border-tone-attention-border bg-tone-attention-bg'
                            : 'border-surface-border',
                        )}
                      >
                        <span className="font-mono text-sm text-text-muted">{s.no}</span>
                        <b className="text-text-strong">{s.title}</b>
                        <small className="text-text-muted">
                          중요도 {s.field_values['qas.importance']} · 난이도{' '}
                          {s.field_values['qas.difficulty']}
                        </small>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 단순 읽기 표 */
function Table({
  designId,
  label,
  heads,
  rows,
  empty,
}: {
  designId: string;
  label: string;
  heads: readonly string[];
  rows: ReadonlyArray<{ key: string; cells: React.ReactNode[] }>;
  empty: string;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
      <table data-design-id={designId} className="w-full border-collapse text-md">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            {heads.map((name) => (
              <th key={name} scope="col" className={HEAD}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((row) => (
              <tr key={row.key}>
                {row.cells.map((cell, i) => (
                  <td key={i} className={CELL}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={heads.length} className={CELL + ' py-4 text-text-muted'}>
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
