import { useState } from 'react';

import type { RecordView } from '../../../../shared/api/generated/types.gen';
import { canDoIn, useProjectPermissions } from '../../../../shared/api/use-project-permissions';
import { cn } from '../../../../shared/lib/cn';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField } from '../../../../shared/ui/base/field';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { valuesOf } from '../../../foundation/records';
import { useAllRecords } from '../../api/all-records';
import { choicesOf, KindTab } from '../../ui/kind-tab';
import {
  assetScreen,
  boundaryScreen,
  LEVELS,
  measureScreen,
  riskOf,
  SECURITY_VIEWS,
  threatScreen,
  viewOf,
  type Level,
  type SecurityView,
} from '../model/security';
import { useOutgoingLinks, type Link } from '../api/links';
import { LinkSection } from './links';
import { useConditionParams } from '../../../../shared/ui/list-conditions/use-condition-params';

const value = (record: RecordView, key: string) => {
  const found = valuesOf(record)[key];
  return typeof found === 'string' ? found : '';
};

const IMPACT_ORDER: readonly Level[] = ['하', '중', '상'];

/** 위험도 행렬 — 가능성과 영향이 만나는 칸의 위협 수. 칸을 누르면 위협 보기에 그 위협만 남는다 */
function RiskMatrix({
  threats,
  cell,
  onPick,
}: {
  threats: readonly RecordView[];
  cell: string;
  onPick: (cell: string) => void;
}) {
  return (
    <table
      aria-label="위험도 행렬"
      data-design-id="PG-DSN-06:mx-risk"
      className="w-max border-collapse text-md"
    >
      <thead>
        <tr>
          <th scope="col" className="px-3 py-1" />
          {IMPACT_ORDER.map((impact) => (
            <th key={impact} scope="col" className="px-3 py-1 font-semibold text-text-muted">
              영향 {impact}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {LEVELS.map((likely) => (
          <tr key={likely}>
            <th scope="row" className="px-3 py-1 text-left font-semibold text-text-muted">
              가능성 {likely}
            </th>
            {IMPACT_ORDER.map((impact) => {
              const key = likely + '/' + impact;
              const count = threats.filter(
                (threat) =>
                  value(threat, 'thr.likely') === likely && value(threat, 'thr.impact') === impact,
              ).length;
              const risk = riskOf(likely, impact);
              return (
                <td key={impact} className="border border-surface-border p-0">
                  <button
                    type="button"
                    aria-pressed={cell === key}
                    aria-label={`가능성 ${likely} 영향 ${impact} — 위협 ${count}건, 위험도 ${risk}`}
                    disabled={!count && cell !== key}
                    onClick={() => onPick(cell === key ? '' : key)}
                    className={cn(
                      'block w-full px-6 py-2 font-mono',
                      count > 0 && risk === '상' && 'bg-tone-danger-bg text-tone-danger-fg',
                      count > 0 && risk === '중' && 'bg-tone-warning-bg',
                      cell === key && 'outline-2 outline-brand-primary',
                    )}
                  >
                    {count}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 보안 설계 · 위협 모델 — 자산 · 신뢰 경계 · 위협 · 대응책을 적고, 대응책이 없는 위협을 골라낸다.
 * 위협 ↔ 대응책은 「대응」 연결(대응책 → 위협), 경계 안 요소는 「포함」, 그 밖의 가리킴은 「관련」.
 */
export function SecurityDesignPage({ projectId }: { projectId: string }) {
  const [params, setParams] = useConditionParams();
  const view = viewOf(params.get('view'));
  const [only, setOnly] = useState('');
  const [cell, setCell] = useState('');
  const show = (next: SecurityView) => {
    const query = new URLSearchParams(params);
    query.set('view', next);
    setParams(query);
  };
  const permissions = useProjectPermissions(projectId);
  const canWrite = canDoIn(permissions.data, 'P-ARCH-WRITE');

  const assets = useAllRecords(projectId, '자산');
  const boundaries = useAllRecords(projectId, '신뢰 경계');
  const threats = useAllRecords(projectId, '위협');
  const measures = useAllRecords(projectId, '대응책');
  const elements = useAllRecords(projectId, '아키텍처 요소');
  const relations = useAllRecords(projectId, '아키텍처 관계');
  const requirements = useAllRecords(projectId, '요구');
  const decisions = useAllRecords(projectId, '결정');
  const tables = useAllRecords(projectId, '테이블');

  const mitigations = useOutgoingLinks(measures.data, '대응');
  const contained = useOutgoingLinks(view === 'boundary' ? boundaries.data : [], '포함');
  const assetLinks = useOutgoingLinks(view === 'asset' ? assets.data : [], '관련');
  const measureLinks = useOutgoingLinks(view === 'measure' ? measures.data : [], '관련');

  const names = new Map([...choicesOf(assets.data), ...choicesOf(relations.data)]);
  const covered = new Set(mitigations.links.map((link) => link.to));
  const uncovered = threats.data?.filter((threat) => !covered.has(threat.id)).length;

  const linkedText = (links: readonly Link[], id: string, pool: readonly RecordView[]) => {
    const found = links
      .filter((link) => link.from === id)
      .map((link) => pool.find((record) => record.id === link.to)?.title)
      .filter(Boolean);
    return found.length ? found.join(' · ') : '없음';
  };
  const mitigationText = (threatId: string) => {
    if (mitigations.loading) return '…';
    const found = mitigations.links
      .filter((link) => link.to === threatId)
      .map((link) => measures.data?.find((record) => record.id === link.from)?.no)
      .filter(Boolean);
    return found.length ? found.join(' · ') : '없음';
  };

  const common = {
    projectId,
    canWrite,
  };
  const ids = (table: string) => ({
    table,
    add: 'PG-DSN-06:b-new',
    keyword: 'PG-DSN-06:kw',
    bin: 'PG-DSN-06:dead',
    name: 'PG-DSN-06-D1:name',
    save: 'PG-DSN-06-D1:b-save',
    cancel: 'PG-DSN-06-D1:b-cancel',
  });

  return (
    <section data-screen-id="PG-DSN-06" className="flex flex-col gap-3">
      <h2 data-design-id="PG-DSN-06:title" className="text-xl font-bold text-text-strong">
        보안 설계 · 위협 모델
        <span className="ml-3 text-md font-regular text-text-muted">
          위협 {threats.data?.length ?? '…'} · 대응책 {measures.data?.length ?? '…'} · 대응책 없는
          위협 {mitigations.loading || uncovered === undefined ? '…' : uncovered}
        </span>
      </h2>
      <div data-design-id="PG-DSN-06:view">
        <Tabs
          label="보안 설계의 보기"
          items={SECURITY_VIEWS.map((item) => ({ id: item.id, label: item.label }))}
          value={view}
          onChange={(next) => {
            setCell('');
            show(next);
          }}
        >
          <div className="flex flex-col gap-3 pt-3">
            {view === 'threat' ? (
              <>
                {cell ? (
                  <p className="flex items-center gap-2 text-md">
                    행렬에서 고른 칸: 가능성 {cell.split('/')[0]} · 영향 {cell.split('/')[1]}
                    <Button onClick={() => setCell('')}>칸 풀기</Button>
                  </p>
                ) : null}
                <div className="w-max" data-design-id="PG-DSN-06:only">
                  <SelectField
                    label="빠진 것만"
                    value={only}
                    onChange={(event) => setOnly(event.target.value)}
                  >
                    <option value="">전부</option>
                    <option value="uncovered">대응책 없는 위협</option>
                    <option value="residual">잔여 위험이 높은 위협</option>
                  </SelectField>
                </div>
                <KindTab
                  {...common}
                  screen={threatScreen(names)}
                  records={threats}
                  choices={{
                    'thr.asset': choicesOf(assets.data),
                    'thr.rel': choicesOf(relations.data),
                  }}
                  only={(threat) =>
                    (!cell ||
                      cell === value(threat, 'thr.likely') + '/' + value(threat, 'thr.impact')) &&
                    (only !== 'uncovered' || (!mitigations.loading && !covered.has(threat.id))) &&
                    (only !== 'residual' || value(threat, 'thr.residual') === '상')
                  }
                  columns={[
                    { key: 'stride', header: '분류', cell: (r) => value(r, 'thr.stride') },
                    {
                      key: 'scenario',
                      header: '시나리오',
                      cell: (r) => value(r, 'thr.scenario'),
                    },
                    {
                      key: 'asset',
                      header: '자산',
                      cell: (r) => names.get(value(r, 'thr.asset')) ?? '미정',
                    },
                    {
                      key: 'likely',
                      header: '가능성',
                      cell: (r) => value(r, 'thr.likely') || '미정',
                    },
                    {
                      key: 'impact',
                      header: '영향',
                      cell: (r) => value(r, 'thr.impact') || '미정',
                    },
                    {
                      key: 'risk',
                      header: '위험도',
                      cell: (r) => riskOf(value(r, 'thr.likely'), value(r, 'thr.impact')) ?? '미정',
                    },
                    { key: 'ctm', header: '대응책', cell: (r) => mitigationText(r.id) },
                    {
                      key: 'residual',
                      header: '잔여 위험',
                      cell: (r) => value(r, 'thr.residual') || '미정',
                    },
                  ]}
                  emptyText="위협이 아직 없습니다 — 자산을 노리는 시나리오를 적습니다"
                  extra={(record) => (
                    <LinkSection
                      title="대응책"
                      record={record}
                      kind="대응"
                      reverse
                      links={mitigations.links}
                      others={measures.data ?? []}
                      canWrite={canWrite}
                      emptyText="이은 대응책 없음"
                      designId="PG-DSN-06-D1:ctrl"
                    />
                  )}
                  designIds={ids('PG-DSN-06:t-threat')}
                />
              </>
            ) : view === 'matrix' ? (
              <RiskMatrix
                threats={threats.data ?? []}
                cell={cell}
                onPick={(next) => {
                  setCell(next);
                  if (next) show('threat');
                }}
              />
            ) : view === 'asset' ? (
              <KindTab
                {...common}
                screen={assetScreen()}
                records={assets}
                columns={[
                  { key: 'kind', header: '종류', cell: (r) => value(r, 'ast.kind') },
                  { key: 'sens', header: '민감도', cell: (r) => value(r, 'ast.sens') },
                  {
                    key: 'rel',
                    header: '관련 테이블 · 요소',
                    cell: (r) =>
                      linkedText(assetLinks.links, r.id, [
                        ...(tables.data ?? []),
                        ...(elements.data ?? []),
                      ]),
                  },
                ]}
                emptyText="자산이 아직 없습니다 — 지켜야 할 것부터 적습니다"
                extra={(record) => (
                  <LinkSection
                    title="관련 테이블 · 요소"
                    record={record}
                    kind="관련"
                    links={assetLinks.links}
                    others={[...(tables.data ?? []), ...(elements.data ?? [])]}
                    canWrite={canWrite}
                    emptyText="이은 테이블 · 요소 없음"
                    designId="PG-DSN-06-D1:acol"
                  />
                )}
                designIds={ids('PG-DSN-06:t-asset')}
              />
            ) : view === 'boundary' ? (
              <KindTab
                {...common}
                screen={boundaryScreen()}
                records={boundaries}
                columns={[
                  {
                    key: 'inside',
                    header: '안 요소',
                    cell: (r) => linkedText(contained.links, r.id, elements.data ?? []),
                  },
                ]}
                emptyText="신뢰 경계가 아직 없습니다 — 믿는 정도가 달라지는 선을 적습니다"
                extra={(record) => (
                  <LinkSection
                    title="경계 안 요소"
                    record={record}
                    kind="포함"
                    links={contained.links}
                    others={elements.data ?? []}
                    canWrite={canWrite}
                    emptyText="안에 든 요소 없음"
                    designId="PG-DSN-06-D1:inside"
                  />
                )}
                designIds={ids('PG-DSN-06:t-bound')}
              />
            ) : (
              <KindTab
                {...common}
                screen={measureScreen()}
                records={measures}
                columns={[
                  { key: 'kind', header: '종류', cell: (r) => value(r, 'ctm.kind') },
                  {
                    key: 'threats',
                    header: '줄이는 위협',
                    cell: (r) => linkedText(mitigations.links, r.id, threats.data ?? []),
                  },
                  {
                    key: 'rel',
                    header: '관련 요구 · 결정',
                    cell: (r) =>
                      linkedText(measureLinks.links, r.id, [
                        ...(requirements.data ?? []),
                        ...(decisions.data ?? []),
                      ]),
                  },
                ]}
                emptyText="대응책이 아직 없습니다 — 위협을 줄이는 방법을 적습니다"
                extra={(record) => (
                  <>
                    <LinkSection
                      title="줄이는 위협"
                      record={record}
                      kind="대응"
                      links={mitigations.links}
                      others={threats.data ?? []}
                      canWrite={canWrite}
                      emptyText="이은 위협 없음"
                    />
                    <LinkSection
                      title="관련 요구 · 결정"
                      record={record}
                      kind="관련"
                      links={measureLinks.links}
                      others={[...(requirements.data ?? []), ...(decisions.data ?? [])]}
                      canWrite={canWrite}
                      emptyText="이은 요구 · 결정 없음"
                      designId="PG-DSN-06-D1:rel"
                    />
                  </>
                )}
                designIds={ids('PG-DSN-06:t-ctrl')}
              />
            )}
          </div>
        </Tabs>
      </div>
    </section>
  );
}
