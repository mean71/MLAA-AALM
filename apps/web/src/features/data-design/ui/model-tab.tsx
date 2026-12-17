import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { Button } from '../../../shared/ui/base/button';
import { SelectField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { RelationGraph, type GraphCluster } from '../../../shared/ui/relation-graph';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { TrashConfirm, trashSummary } from '../../foundation/records';
import { cn } from '../../../shared/lib/cn';
import { useModel, useStoreNames } from '../api/data-design';
import { canWriteDesign, newValues } from '../model/forms';
import { DesignWritePanel } from './design-write';
import { erdNotation } from './erd-notation';
import {
  ERD_HUB,
  ErdBoxBody,
  ErdBoxHead,
  erdBoxLayout,
  erdRows,
  type ErdHead,
  type ErdLayout,
} from './erd-box';
import { scopeToOpenAreas } from '../model/erd-scope';
import { areaColor, tableTypeColor } from '../model/area-color';
import { erdChecks, ruleSummary, RULE_TOTAL } from '../model/erd-checks';
import { AreaMap } from './area-map';
import { TableEditPanel } from './table-edit-panel';
import {
  columnDetail,
  columnName,
  erdGraph,
  pairFinder,
  LEVEL_LABEL,
  LEVEL_NOTE,
  levelOf,
  LEVELS,
  nameModeOf,
  openingLevel,
  parentNeed,
  storeBands,
  storeSummary,
  subjectMap,
  subjectOf,
  tableName,
  tablePath,
  tabPath,
  toggleNameMode,
  shows,
  type ErdLine,
  type NameMode,
  type RelationRecord,
  type SubjectLink,
  type TableRecord,
} from '../model/data-design';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

interface RelationRow {
  id: string;
  number: number;
  relation: RelationRecord;
}

/**
 * 관계 모델 — 보기(ERD · 관계 표) · 읽는 이름([논리] [물리], 함께 켤 수 있음) · 자세함 넷(영역 · 이름만 · 키 · 전체).
 * 「주제 영역」은 주제 영역 지도(영역마다 상자 하나 · 테이블 수 · 영역 안 관계 수 · 건너는 관계 수), 지도에서 영역을 여럿 고르면 나머지 수준에서
 * 그 영역의 테이블(진하게)과 관계로 이어진 이웃 테이블(흐리게)을 ERD와 관계 표(같은 번호)으로 본다.
 * 조회: 지도 · 이름만은 컬럼 없는 ERD 한 번(지도 요약은 화면이 셈), 키 · 전체는 연 영역이 하나면 그 영역만 · 여럿이면 전체를 컬럼과 함께 한 번 더.
 * 그림 면(크게 · 맞춤 · 고름 · 강조)과 배치는 공통 관계 그림 부품이 하고, 이 화면은 ERD 표기와 지도 · 자세함 · 이름 · 찾기만 한다.
 */
/** 색 기준 — 상자 위 띠(유형 · 주제 영역) 또는 선의 색(식별 · 비식별) */
const COLOR_BY = ['유형', '주제 영역', '식별 · 비식별'] as const;
type ColorBy = (typeof COLOR_BY)[number];

export function ModelTab({ projectId }: { projectId: string }) {
  const [search, setSearch] = useConditionParams();
  const base = '/projects/' + encodeURIComponent(projectId);
  const areas = search.getAll('area');
  const areaKey = areas.join('\u0000');
  const level = levelOf(search.get('lv'));
  const mode: NameMode = nameModeOf(search.get('nm'));
  const asTable = search.get('view') === '표';
  const selected = search.get('sel');
  /** 그림 옆에서 편집으로 연 테이블 — 상자를 두 번 눌러 연다 */
  const editTable = search.get('edit');
  /** 보기 옵션 — 색 기준(유형 · 주제 영역 · 식별 · 비식별), 관계 이름 보이기, 허브 접기(처음 켬), 중심 보기 */
  const colorBy: ColorBy = COLOR_BY.find((value) => value === search.get('color')) ?? '유형';
  const relationNames = search.get('rname') === '1';
  const hubOn = search.get('hub') !== '0';
  const focusId = search.get('focus');
  const [optionsOpen, setOptionsOpen] = useState(false);
  /** 규칙 걸림 목록 — 한 줄 요약으로 접어 두고, 규칙을 고른 주소로 오면 펼침 */
  const [rulesOpen, setRulesOpen] = useState(() => Boolean(search.get('rule')));
  const keyword = (search.get('q') ?? '').trim();
  const change = (apply: (next: URLSearchParams) => void, replace = false) => {
    const next = new URLSearchParams(search);
    apply(next);
    setSearch(next, { replace });
  };
  const set = (name: string, value: string) =>
    change((next) => {
      if (value) next.set(name, value);
      else next.delete(name);
    }, name === 'q');
  const toggleArea = (name: string) =>
    change((next) => {
      const list = next.getAll('area');
      next.delete('area');
      next.delete('sel');
      for (const item of list.includes(name) ? list.filter((a) => a !== name) : [...list, name])
        next.append('area', item);
    });
  const whole = useModel(projectId);
  const canWrite = canWriteDesign(useProjectPermissions(projectId).data);
  /** 연 관계 편집 — 새로(null id) · 고침(그 관계) */
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const [removing, setRemoving] = useState<RelationRecord | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const columnsMode = level === '키' ? '키' : level === '전체' ? '모두' : '없음';
  const detailed = useModel(
    projectId,
    areas.length === 1 ? areas[0] : undefined,
    columnsMode,
    columnsMode !== '없음' && areas.length > 0,
  );
  // 관계 표의 FK 컬럼 — 짝은 서버가 주고, 이름을 보이려고 영역 하나면 그 영역과 이웃 테이블의 컬럼, 아니면 프로젝트의 컬럼을 읽는다
  const relationTable = areas.length > 0 || asTable;
  const keyColumns = useModel(
    projectId,
    areas.length === 1 ? areas[0] : undefined,
    '모두',
    relationTable,
  );
  const findKeys = useMemo(
    () => (keyColumns.data ? pairFinder(keyColumns.data.columns) : undefined),
    [keyColumns.data],
  );
  const tables = useMemo(() => whole.data?.tables ?? [], [whole.data]);
  const relations = useMemo(() => whole.data?.relations ?? [], [whole.data]);
  const map = useMemo(() => subjectMap(tables, relations), [tables, relations]);
  const names = useMemo(() => new Map(tables.map((table) => [table.id, table])), [tables]);
  const stores = useMemo(() => storeBands(tables), [tables]);
  const storeName = useStoreNames(stores.bands.map((band) => band.storeId));
  // 상자 둘째 줄의 컬럼 요약 — 전체 수준의 「컬럼 n」만(키 컬럼은 상자 줄로 보이므로 둘째 줄에 되풀이하지 않음)
  const detail = useMemo(
    () =>
      level !== '전체' || !detailed.data
        ? undefined
        : columnDetail(detailed.data.columns, level, mode),
    [detailed.data, level, mode],
  );
  const graph = useMemo(
    () =>
      erdGraph(tables, relations, areaKey ? areaKey.split('\u0000') : [], {
        mode,
        ...(detail ? { detail } : {}),
      }),
    [tables, relations, areaKey, mode, detail],
  );
  const rows = useMemo(
    () =>
      columnsMode === '없음' || !detailed.data ? undefined : erdRows(detailed.data.columns, level),
    [columnsMode, detailed.data, level],
  );
  // 그림에는 연 영역의 테이블만 — 영역 밖과의 관계는 상자 꼬리표로(관계 표 · 고른 테이블 패널은 graph 그대로)
  const drawn = useMemo(() => scopeToOpenAreas(graph), [graph]);
  // 설계 규칙 걸림 · 차이 — 그린 테이블에서 화면이 센다. 컬럼이 드는 규칙은 컬럼을 다 읽었을 때만(아니면 셀 수 없음)
  const checks = useMemo(
    () =>
      erdChecks({
        scope: new Set(drawn.boxes.map((box) => box.id)),
        tables,
        columns: keyColumns.data?.columns,
        relations: keyColumns.data?.relations ?? relations,
      }),
    [drawn.boxes, tables, keyColumns.data, relations],
  );
  /** 테이블마다 걸린 규칙 이름 — 상자 머리의 점 */
  const rulesOf = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const rule of checks.rules)
      for (const id of rule.tables ?? []) out.set(id, [...(out.get(id) ?? []), rule.name]);
    return out;
  }, [checks]);
  const areaNames = useMemo(() => map.subjects.map((s) => s.name), [map.subjects]);
  const curve = search.get('line') !== '직각';
  const diff = search.get('diff') === '1';
  const ruleName = search.get('rule');
  const emphasis = useMemo(() => {
    if (diff) {
      const lines = drawn.lines.filter((line) => checks.noKeyLines.has(line.relation.id));
      if (!lines.length && !checks.looseKeyTables.size) return undefined;
      return {
        nodes: new Set([
          ...checks.looseKeyTables,
          ...lines.flatMap((line) => [line.from, line.to]),
        ]),
        edges: new Set(lines.map((line) => line.id)),
      };
    }
    const rule = checks.rules.find((item) => item.name === ruleName);
    return rule?.tables ? { nodes: rule.tables } : undefined;
  }, [diff, ruleName, checks, drawn.lines]);
  const edges = useMemo(
    () =>
      drawn.lines.map((line) => ({
        ...line,
        ...(checks.noKeyLines.has(line.relation.id) ? { warn: true } : {}),
        ...(relationNames && line.relation.title ? { short: line.relation.title } : {}),
        ...(colorBy === '식별 · 비식별'
          ? {
              color: line.relation.field_values?.['trl.ident']
                ? 'var(--mlaa-color-chart-progress)'
                : 'var(--mlaa-color-chart-review)',
            }
          : {}),
      })),
    [drawn.lines, checks, relationNames, colorBy],
  );
  // 상자마다 칸 폭 · 크기 — 같은 자료면 같은 크기(배치가 바뀌지 않음)
  const heads = useMemo(
    () =>
      new Map<string, ErdHead>(
        drawn.boxes.map((box) => {
          const table = names.get(box.id);
          return [
            box.id,
            {
              logical: table ? tableName(table, '논리') : box.label,
              physical: table ? tableName(table, '물리') : '',
              ...(table?.field_values?.['tbl.view'] === '논리만'
                ? { missing: '물리에 없음' as const }
                : table?.field_values?.['tbl.view'] === '물리만'
                  ? { missing: '논리에 없음' as const }
                  : {}),
              ...(rulesOf.get(box.id) ? { rules: rulesOf.get(box.id)! } : {}),
            },
          ];
        }),
      ),
    [drawn.boxes, names, rulesOf],
  );
  const layouts = useMemo(
    () =>
      new Map<string, ErdLayout>(
        drawn.boxes.map((box) => [
          box.id,
          erdBoxLayout(box, heads.get(box.id)!, rows?.get(box.id), mode, level),
        ]),
      ),
    [drawn.boxes, heads, rows, mode, level],
  );
  // 무리 배치 — 무리 = 연 주제 영역, 허브는 꼬리표로, 상자 크기는 자세함 · 이름 모드로
  const cluster = useMemo<GraphCluster>(
    () => ({
      groups: (areaKey ? areaKey.split('\u0000') : []).map((id) => ({
        id,
        label: id,
        open: true,
        color: areaColor(id, areaNames),
      })),
      policy: { hub: hubOn ? ERD_HUB : Number.POSITIVE_INFINITY },
      ...(focusId && names.has(focusId) ? { focus: focusId } : {}),
      size: (node) => layouts.get(node.id) ?? { w: 184, h: 40 },
    }),
    [areaKey, layouts, areaNames, hubOn, focusId, names],
  );
  /** 중심 보기의 이웃 수 — 중심이 부모이거나 자식인 관계의 반대쪽 테이블(겹치지 않게) */
  const focusNeighbors = useMemo(() => {
    if (!focusId) return 0;
    const other = new Set<string>();
    for (const line of drawn.lines) {
      if (line.from === focusId && line.to !== focusId) other.add(line.to);
      if (line.to === focusId && line.from !== focusId) other.add(line.from);
    }
    return other.size;
  }, [drawn.lines, focusId]);
  /** 그린 상자 가운데 한쪽 모델에만 있는 수 — 규칙 줄 앞의 셈 */
  const missingCount = useMemo(() => {
    let physical = 0;
    let logical = 0;
    for (const head of heads.values()) {
      if (head.missing === '물리에 없음') physical += 1;
      else if (head.missing === '논리에 없음') logical += 1;
    }
    return { physical, logical };
  }, [heads]);
  // 상자 꼴 — 위 띠 = 테이블 유형 색, 한쪽 모델에만 있으면 바깥 점선 고리
  const boxes = useMemo(
    () =>
      drawn.boxes.map((box) => {
        const table = names.get(box.id);
        return {
          ...box,
          stripe:
            colorBy === '주제 영역'
              ? areaColor(table ? subjectOf(table) : '', areaNames)
              : tableTypeColor(table?.field_values?.['tbl.type']),
          ...(heads.get(box.id)?.missing ? { ring: 'var(--mlaa-color-tone-review-fg)' } : {}),
        };
      }),
    [drawn.boxes, names, heads, colorBy, areaNames],
  );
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
  const hit = (table: TableRecord) =>
    !keyword ||
    `${table.no} ${table.title ?? ''} ${table.field_values?.['tbl.pname'] ?? ''}`
      .toLowerCase()
      .includes(keyword.toLowerCase());
  const hits = tables.filter(hit);
  const hitAreas = new Set(hits.map(subjectOf));
  const shownHits = keyword
    ? new Set(
        graph.boxes
          .filter((box) => {
            const table = names.get(box.id);
            return table ? hit(table) : false;
          })
          .map((box) => box.id),
      )
    : undefined;
  const linked = new Map<string, number>();
  for (const link of map.links) {
    if (areas.includes(link.from)) linked.set(link.to, (linked.get(link.to) ?? 0) + link.count);
    if (areas.includes(link.to)) linked.set(link.from, (linked.get(link.from) ?? 0) + link.count);
  }
  const drawing = level !== '영역' && areas.length > 0;
  const chosen = selected ? names.get(selected) : undefined;
  const tableCell = (id: string | undefined) => {
    const table = id ? names.get(id) : undefined;
    if (!table) return <span className="text-text-muted">볼 수 없는 테이블</span>;
    const outside = areas.length > 0 && !areas.includes(subjectOf(table));
    return (
      <Link
        to={tablePath(base, table.id)}
        className={cn('underline', outside ? 'text-text-muted' : 'text-text-link')}
      >
        {tableName(table, mode) || <span className="text-text-muted">물리 이름 미정</span>}
        {outside ? <span className="ml-1 text-sm">({subjectOf(table)})</span> : null}
      </Link>
    );
  };
  const relationRows: RelationRow[] | undefined = !whole.data
    ? undefined
    : areas.length
      ? graph.lines.map((line) => ({
          id: line.id,
          number: line.number,
          relation: line.relation,
        }))
      : relations
          .filter((relation) => {
            if (!keyword) return true;
            const parent = names.get(relation.field_values?.['trl.parent'] ?? '');
            const child = names.get(relation.field_values?.['trl.child'] ?? '');
            return (parent && hit(parent)) || (child && hit(child));
          })
          .slice(0, 100)
          .map((relation, index) => ({ id: relation.id, number: index + 1, relation }));
  const areaLabel = areas.join(' · ');
  const pill = (on: boolean) =>
    cn(
      'border border-surface-border-strong px-3 py-1 text-md first:rounded-l-md last:rounded-r-md',
      on
        ? 'bg-state-selected font-semibold text-text-strong'
        : 'bg-surface-raised text-text-muted hover:bg-state-hover',
    );
  return (
    <div data-screen-id="PG-DSN-20">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 data-design-id="PG-DSN-20:title" className="text-xl font-bold text-text-strong">
          관계 모델
        </h2>
        <span className="text-md text-text-muted">
          주제 영역 {map.subjects.length} · 테이블 {tables.length} · 관계 {relations.length} ·{' '}
          <span data-design-id="PG-DSN-20:store">{storeSummary(stores, storeName)}</span>
        </span>
        <span className="ml-auto">
          <LinkButton data-design-id="PG-DSN-20:l-doc" to={tabPath(base, 'documents')}>
            문서로 보기
          </LinkButton>
        </span>
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <span data-design-id="PG-DSN-20:view" role="group" aria-label="보기" className="flex pb-1">
          {(['ERD', '표'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={asTable === (value === '표')}
              onClick={() => set('view', value === '표' ? '표' : '')}
              className={pill(asTable === (value === '표'))}
            >
              {value === 'ERD' ? 'ERD' : '관계 표'}
            </button>
          ))}
        </span>
        <span data-design-id="PG-DSN-20:lv" role="group" aria-label="자세함" className="flex pb-1">
          {LEVELS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={level === value}
              title={LEVEL_NOTE[value]}
              onClick={() => set('lv', value === '영역' ? '' : value)}
              className={pill(level === value)}
            >
              {LEVEL_LABEL[value]}
            </button>
          ))}
        </span>
        <span
          data-design-id="PG-DSN-20:nm"
          role="group"
          aria-label="읽는 이름 — 논리 · 물리를 함께 켤 수 있음"
          className="flex pb-1"
        >
          {(['논리', '물리'] as const).map((side) => {
            const on = shows(mode, side);
            const next = toggleNameMode(mode, side);
            return (
              <button
                key={side}
                type="button"
                aria-pressed={on}
                aria-disabled={next === mode ? true : undefined}
                title={next === mode ? '하나는 켜 두어야 합니다' : undefined}
                onClick={() => {
                  if (next !== mode) set('nm', next === '논리' ? '' : next);
                }}
                className={pill(on)}
              >
                {side}
              </button>
            );
          })}
        </span>
        {level !== '영역' && !asTable ? (
          <>
            <span
              data-design-id="PG-DSN-20:line"
              role="radiogroup"
              aria-label="선 모양"
              className="flex pb-1"
            >
              {(['곡선', '직각'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={curve === (value === '곡선')}
                  onClick={() => set('line', value === '곡선' ? '' : value)}
                  className={pill(curve === (value === '곡선'))}
                >
                  {value}
                </button>
              ))}
            </span>
            <span className="pb-1">
              <button
                type="button"
                data-design-id="PG-DSN-20:b-diff"
                aria-pressed={diff}
                title="논리 관계와 물리 외래 키가 어긋난 것(외래 키 없는 관계 · 관계 없는 외래 키)을 강조하고 나머지를 흐립니다"
                onClick={() =>
                  change((next) => {
                    next.delete('rule');
                    if (diff) next.delete('diff');
                    else next.set('diff', '1');
                  })
                }
                className={pill(diff)}
              >
                차이 보기
              </button>
            </span>
          </>
        ) : null}
        {level !== '영역' && !asTable ? (
          <span className="relative mb-1">
            <button
              type="button"
              data-design-id="PG-DSN-20:b-vopt"
              aria-expanded={optionsOpen}
              onClick={() => setOptionsOpen((on) => !on)}
              className={pill(optionsOpen)}
            >
              보기 {optionsOpen ? '▴' : '▾'}
            </button>
            {optionsOpen ? (
              <span
                role="group"
                aria-label="보기 옵션"
                className="absolute top-full left-0 z-10 mt-1 flex w-72 flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-3 text-md shadow-sm"
              >
                <label className="flex items-center justify-between gap-2">
                  색 기준
                  <select
                    data-design-id="PG-DSN-20:color"
                    value={colorBy}
                    onChange={(event) =>
                      set('color', event.target.value === '유형' ? '' : event.target.value)
                    }
                    className="input rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
                  >
                    {COLOR_BY.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    data-design-id="PG-DSN-20:rname"
                    type="checkbox"
                    checked={relationNames}
                    onChange={(event) => set('rname', event.target.checked ? '1' : '')}
                  />
                  관계 이름 보이기
                </label>
                <label className="flex items-center gap-2">
                  <input
                    data-design-id="PG-DSN-20:hub"
                    type="checkbox"
                    checked={hubOn}
                    onChange={(event) => set('hub', event.target.checked ? '' : '0')}
                  />
                  허브 접기(자식 관계 {ERD_HUB}개 이상인 테이블의 선을 꼬리표로)
                </label>
              </span>
            ) : null}
          </span>
        ) : null}
        <LinkButton data-design-id="PG-DSN-20:l-cmp" to={tabPath(base, 'compare')} className="mb-1">
          설계 ↔ 실제 DB ›
        </LinkButton>
        <div className="w-56" data-design-id="PG-DSN-20:subj">
          <SelectField
            label="주제 영역 더하기"
            value=""
            onChange={(event) => {
              if (event.target.value) toggleArea(event.target.value);
            }}
          >
            <option value="">{areas.length ? `연 영역 ${areas.length}` : '연 영역 없음'}</option>
            {map.subjects
              .filter((subject) => !areas.includes(subject.name))
              .map((subject) => (
                <option key={subject.name} value={subject.name}>
                  {subject.name} ({subject.tables})
                </option>
              ))}
          </SelectField>
        </div>
        {areas.length ? (
          <ul className="mb-1 flex flex-wrap items-center gap-1" aria-label="연 주제 영역">
            {areas.map((name) => (
              <li key={name}>
                <span className="inline-flex items-center gap-1 rounded-full border border-brand-primary bg-state-selected py-0.5 pr-1 pl-2 text-md">
                  {name}
                  <button
                    type="button"
                    aria-label={`${name} 닫기`}
                    onClick={() => toggleArea(name)}
                    className="rounded-full px-1 leading-none text-text-muted hover:bg-state-hover hover:text-text-strong"
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
            {level === '영역' ? (
              <li>
                <button
                  type="button"
                  data-design-id="PG-DSN-20:b-open"
                  onClick={() => set('lv', openingLevel(tables, areas))}
                  className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-0.5 text-md font-semibold hover:bg-state-hover"
                >
                  연 영역을 ERD로 보기
                </button>
              </li>
            ) : null}
          </ul>
        ) : null}
        <input
          data-design-id="PG-DSN-20:kw"
          type="search"
          aria-label="테이블 찾기"
          placeholder="이름 · 코드로 찾기"
          value={search.get('q') ?? ''}
          maxLength={200}
          onChange={(event) => set('q', event.target.value)}
          className="input mb-1 w-48 rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-md text-text-default"
        />
        <p role="status" data-design-id="PG-DSN-20:n-hit" className="pb-2 text-md text-text-muted">
          {keyword ? `찾은 테이블 ${hits.length} / ${tables.length} · 영역 ${hitAreas.size}` : ''}
        </p>
      </div>
      <details
        data-design-id="PG-DSN-20:d-legend"
        hidden={level === '영역'}
        className="mb-3 text-md text-text-muted"
      >
        <summary className="cursor-pointer select-none">범례</summary>
        {level === '영역'
          ? '상자 = 주제 영역(테이블 수 · 영역 안 관계 수 · 다른 영역과 잇는 관계 수)'
          : '상자 = 연 영역의 테이블 · 「→ 영역 이름」 = 영역 밖과 이어진 관계(이어진 영역마다 한 줄) · 경고 색 점선 = 외래 키 없는 관계 · 선 끝: 한 줄 = 하나 · 갈래 = 여럿 · 빈 동그라미 = 부모 없이 있을 수 있음 · 점선 = 비식별 · 상자 오른쪽 고리 = 자기 참조 · 「← 상위 유형 이름」 = 하위 유형 · 선의 번호 = 아래 관계 표의 번호'}
      </details>
      {level === '영역' && !asTable ? (
        <section aria-label="주제 영역 지도" data-design-id="PG-DSN-20:d-map">
          {!whole.data ? (
            <p role="status" className="text-md text-text-muted">
              그리는 중…
            </p>
          ) : (
            <AreaMap
              subjects={map.subjects}
              links={map.links}
              opened={areas}
              {...(keyword ? { hits: hitAreas } : {})}
              onToggle={toggleArea}
              onOpen={(name) =>
                change((next) => {
                  next.delete('area');
                  next.delete('sel');
                  next.append('area', name);
                  next.set('lv', openingLevel(tables, [name]));
                })
              }
            />
          )}
        </section>
      ) : null}
      {level !== '영역' && !areas.length ? (
        <p role="status" className="mb-3 rounded-card border border-surface-border p-3 text-md">
          그릴 주제 영역을 고릅니다 — 「주제 영역 더하기」에서 고르거나 자세함 「영역」의 지도에서
          상자를 누릅니다(여럿 고를 수 있음)
        </p>
      ) : null}
      {drawing && !asTable ? (
        <div
          className={`grid gap-3 ${editTable ? 'desktop:grid-cols-[minmax(0,1fr)_32rem]' : 'desktop:grid-cols-[minmax(0,1fr)_18rem]'}`}
        >
          <section aria-label={`${areaLabel} ERD`} className="min-w-0">
            <div
              data-design-id="PG-DSN-20:n-rule"
              role="group"
              aria-label="설계 규칙 걸림"
              className="mb-2 flex flex-wrap items-center gap-1 text-md"
            >
              <span className="text-text-muted">
                엔티티 {drawn.boxes.length} · 선 {edges.length}
              </span>
              {missingCount.physical ? (
                <span className="rounded-sm border border-tone-review-border bg-tone-review-bg px-1.5 text-sm font-bold text-tone-review-fg">
                  물리에 없음 {missingCount.physical}
                </span>
              ) : null}
              {missingCount.logical ? (
                <span className="rounded-sm border border-tone-review-border bg-tone-review-bg px-1.5 text-sm font-bold text-tone-review-fg">
                  논리에 없음 {missingCount.logical}
                </span>
              ) : null}
              <button
                type="button"
                aria-expanded={rulesOpen}
                onClick={() => setRulesOpen((on) => !on)}
                className={cn(
                  'rounded-md px-1 font-bold hover:bg-state-hover',
                  checks.noKeyLines.size || checks.rules.some((r) => r.tables?.size)
                    ? 'text-tone-warning-fg'
                    : 'text-text-muted',
                )}
              >
                {ruleSummary(checks)} {rulesOpen ? '▴' : '▾'}
              </button>
              {rulesOpen &&
                checks.rules.map((rule) =>
                  rule.tables === null ? (
                    <span
                      key={rule.name}
                      className="rounded-sm border border-dashed border-surface-border px-1.5 text-sm text-text-muted"
                      title="응답에 이 규칙을 셀 칸(인덱스 · 유일 제약)이 없어 세지 않습니다 — 0이 아닙니다"
                    >
                      {rule.name} · 셀 수 없음
                    </span>
                  ) : rule.tables.size ? (
                    <button
                      key={rule.name}
                      type="button"
                      aria-pressed={ruleName === rule.name}
                      title="걸린 상자만 강조하고 나머지를 흐립니다 — 다시 누르면 풂 · 고치는 곳: 테이블 정의서"
                      onClick={() =>
                        change((next) => {
                          next.delete('diff');
                          if (ruleName === rule.name) next.delete('rule');
                          else next.set('rule', rule.name);
                        })
                      }
                      className={pill(ruleName === rule.name)}
                    >
                      {rule.name} {rule.tables.size}
                      {rule.partial ? ' 이상' : ''}
                    </button>
                  ) : null,
                )}
              {diff && !emphasis ? (
                <span role="status" className="text-sm text-text-muted">
                  · 논리 관계와 물리 외래 키가 어긋난 것 없음
                </span>
              ) : null}
              <span className="sr-only">설계 규칙 {RULE_TOTAL}개 가운데 걸린 것만 보입니다</span>
            </div>
            {focusId && names.has(focusId) ? (
              <p
                role="status"
                data-design-id="PG-DSN-20:d-focus"
                className="mb-2 flex items-center gap-2 text-md"
              >
                <b className="text-text-strong">
                  중심: {tableName(names.get(focusId)!, mode === '물리' ? '물리' : '논리')} · 이웃{' '}
                  {focusNeighbors}
                </b>
                <button
                  type="button"
                  data-design-id="PG-DSN-20:b-focusx"
                  onClick={() => set('focus', '')}
                  className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-0.5 hover:bg-state-hover"
                >
                  중심 보기 끝내기 ×
                </button>
              </p>
            ) : null}
            <RelationGraph
              designId="PG-DSN-20:d-erd"
              title={`${areaLabel} ERD`}
              nodes={boxes}
              edges={edges}
              cluster={cluster}
              curve={curve}
              {...(emphasis ? { emphasis } : {})}
              renderHead={(node) => (
                <ErdBoxHead
                  node={node}
                  head={heads.get(node.id)!}
                  layout={layouts.get(node.id)!}
                  mode={mode}
                />
              )}
              renderBody={(node, detailLevel) => (
                <ErdBoxBody
                  node={node}
                  layout={layouts.get(node.id)!}
                  mode={mode}
                  detail={detailLevel}
                  missing={heads.get(node.id)?.missing}
                />
              )}
              notation={erdNotation}
              openAt={1}
              minimap
              toolIds={{ fit: 'PG-DSN-20:b-fit', zin: 'PG-DSN-20:b-zin', zout: 'PG-DSN-20:b-zout' }}
              selected={selected && drawn.boxes.some((b) => b.id === selected) ? selected : null}
              onSelect={(id) => set('sel', id ?? '')}
              // 두 번 누름(고른 상자에서 Enter) — 그림 옆에 그 테이블 카드를 편집으로 연다
              onOpen={(id) =>
                change((next) => {
                  next.set('sel', id);
                  next.set('edit', id);
                })
              }
              {...(shownHits ? { highlight: shownHits } : {})}
            />
          </section>
          {editTable && names.has(editTable) ? (
            <TableEditPanel
              projectId={projectId}
              tableId={editTable}
              onClose={() => set('edit', '')}
            />
          ) : (
            <aside
              aria-label="고른 테이블"
              className="rounded-card border border-surface-border bg-surface-raised p-3 text-md"
            >
              {chosen ? (
                <ChosenTable
                  table={chosen}
                  lines={graph.lines}
                  names={names}
                  mode={mode}
                  href={tablePath(base, chosen.id)}
                  onFocusView={() => set('focus', chosen.id)}
                />
              ) : (
                <p className="text-text-muted">
                  상자를 누르거나 화살표로 옮겨 Enter를 누르면 그 테이블의 관계를, 두 번 누르면
                  테이블 카드 편집을 여기서 봅니다
                </p>
              )}
            </aside>
          )}
        </div>
      ) : null}
      <section aria-label="관계 표" className="mt-4" data-design-id="PG-DSN-20:t-rel">
        {canWrite ? (
          <div className="mb-2 flex flex-col gap-2">
            <span>
              <Button
                data-design-id="PG-DSN-20:b-rel"
                disabled={editing !== null}
                onClick={() => {
                  setRemoving(null);
                  setNotice(null);
                  setEditing({ id: null });
                }}
              >
                관계 더하기
              </Button>
            </span>
            {editing ? (
              <DesignWritePanel
                projectId={projectId}
                kind="relation"
                recordId={editing.id ?? undefined}
                title={editing.id ? '관계 편집' : '관계 더하기'}
                initialValues={newValues('relation')}
                onSaved={() => setEditing(null)}
                onClose={() => setEditing(null)}
              />
            ) : null}
            {removing ? (
              <TrashConfirm
                projectId={projectId}
                targets={[
                  {
                    id: removing.id,
                    no: removing.no,
                    title: removing.title ?? '',
                    version: removing.version,
                  },
                ]}
                onDone={(results) => {
                  setRemoving(null);
                  const summary = trashSummary(results);
                  setNotice(
                    summary.failed
                      ? { ok: false, text: summary.failed }
                      : { ok: true, text: summary.done ?? '' },
                  );
                }}
                onCancel={() => setRemoving(null)}
              />
            ) : null}
            {notice ? (
              <p
                role={notice.ok ? 'status' : 'alert'}
                className={notice.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
              >
                {notice.text}
              </p>
            ) : null}
          </div>
        ) : null}
        {areas.length || asTable ? (
          <DataTable<RelationRow>
            label={areas.length ? `${areaLabel} 영역의 관계 표` : '관계 표'}
            rows={relationRows}
            rowKey={(row) => row.id}
            emptyText="맞는 관계가 없습니다 — 영역을 바꾸거나 찾기를 비웁니다"
            emptyDesignId="PG-DSN-20:empty"
            stack
            columns={[
              {
                key: 'no',
                header: '번호',
                className: 'text-right font-mono',
                cell: (row) => String(row.number),
              },
              {
                key: 'name',
                header: '관계 이름',
                className: 'min-w-40',
                cell: (row) => row.relation.title ?? '',
              },
              {
                key: 'parent',
                header: '부모 테이블',
                cell: (row) => tableCell(row.relation.field_values?.['trl.parent']),
              },
              {
                key: 'child',
                header: '자식 테이블',
                cell: (row) => tableCell(row.relation.field_values?.['trl.child']),
              },
              {
                key: 'fk',
                header: 'FK 컬럼',
                className: 'min-w-32',
                cell: (row) => {
                  if (!findKeys)
                    return keyColumns.isError ? (
                      <span className="text-text-muted">읽지 못함</span>
                    ) : (
                      <span className="text-text-muted">읽는 중…</span>
                    );
                  const pairs = findKeys(row.relation);
                  return pairs.children.length ? (
                    <>
                      {pairs.children
                        .map((key) => columnName(key, mode) || '(물리 이름 미정)')
                        .join(', ')}
                      {pairs.computed && (
                        <span
                          className="ml-1 text-text-muted"
                          title="관계에 적힌 짝이 없어 자식 컬럼의 「참조 컬럼」에서 계산했습니다"
                        >
                          (계산)
                        </span>
                      )}
                    </>
                  ) : (
                    <span
                      className="text-text-muted"
                      title="자식 테이블의 컬럼에 「참조 컬럼」을 적으면 보입니다"
                    >
                      컬럼 짝 없음
                    </span>
                  );
                },
              },
              {
                key: 'card',
                header: '카디널리티',
                className: 'font-mono',
                cell: (row) => row.relation.field_values?.['trl.card'] ?? '',
              },
              {
                key: 'opt',
                header: '선택성(부모 쪽)',
                cell: (row) => parentNeed(row.relation.field_values),
              },
              {
                key: 'ident',
                header: '식별 여부',
                // 「비식별」이 「비식 / 별」로 끊기지 않게
                className: 'whitespace-nowrap',
                cell: (row) => (row.relation.field_values?.['trl.ident'] ? '식별' : '비식별'),
              },
              {
                key: 'state',
                header: '상태',
                cell: (row) => (
                  <StatusBadge tone={row.relation.state === '승인' ? 'success' : 'progress'}>
                    {row.relation.state}
                  </StatusBadge>
                ),
              },
              ...(canWrite
                ? [
                    {
                      key: 'act',
                      header: '고치기',
                      cell: (row: RelationRow) => {
                        const name = row.relation.title ?? row.relation.no;
                        return (
                          <span className="flex gap-1">
                            <Button
                              aria-label={`${name} 편집`}
                              data-design-id="PG-DSN-20:b-redit"
                              disabled={editing !== null}
                              onClick={() => {
                                setRemoving(null);
                                setEditing({ id: row.relation.id });
                              }}
                            >
                              편집
                            </Button>
                            <Button
                              aria-label={`${name} 삭제`}
                              data-design-id="PG-DSN-20:b-rdel"
                              onClick={() => {
                                setNotice(null);
                                setRemoving(row.relation);
                              }}
                            >
                              삭제
                            </Button>
                          </span>
                        );
                      },
                    },
                  ]
                : []),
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
                    onClick={() => toggleArea(row.from)}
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
                    onClick={() => toggleArea(row.to)}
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
        {!areas.length && asTable && relations.length > 100 ? (
          <p className="mt-2 text-md text-text-muted">
            관계가 많아 처음 100줄만 보입니다 — 주제 영역을 열거나 테이블을 찾아 좁힙니다
          </p>
        ) : null}
      </section>
    </div>
  );
}

/** 옆 패널 — 고른 테이블의 영역 · 유형 · 상위 유형과 ERD에 보이는 관계(번호 = 관계 표) */
function ChosenTable({
  table,
  lines,
  names,
  mode,
  href,
  onFocusView,
}: {
  table: TableRecord;
  lines: readonly ErdLine[];
  names: ReadonlyMap<string, TableRecord>;
  mode: NameMode;
  href: string;
  /** 이 테이블 중심 보기로 */
  onFocusView: () => void;
}) {
  const values = table.field_values;
  const parent = values?.['tbl.super'] ? names.get(values['tbl.super']) : undefined;
  const mine = lines.filter((line) => line.from === table.id || line.to === table.id);
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-lg font-semibold text-text-strong">
        {tableName(table, mode) || `${table.no} (물리 이름 미정)`}
      </h3>
      <button
        type="button"
        onClick={onFocusView}
        className="self-start rounded-md border border-surface-border-strong bg-surface-raised px-2 py-0.5 text-md hover:bg-state-hover"
      >
        이 테이블 중심으로 보기
      </button>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-text-muted">주제 영역</dt>
        <dd>{subjectOf(table)}</dd>
        <dt className="text-text-muted">유형</dt>
        <dd>{values?.['tbl.type'] ?? '미정'}</dd>
        <dt className="text-text-muted">상위 유형</dt>
        <dd>{parent ? tableName(parent, mode) || parent.no : '없음'}</dd>
        <dt className="text-text-muted">ERD의 관계</dt>
        <dd>{mine.length}</dd>
      </dl>
      {mine.length ? (
        <ul className="flex flex-col gap-1" aria-label="이 테이블의 관계">
          {mine.map((line) => {
            const self = line.from === line.to;
            const target = names.get(line.from === table.id ? line.to : line.from);
            return (
              <li key={line.id}>
                <span className="font-mono">{line.number}</span>{' '}
                {self ? '자기 참조' : line.from === table.id ? '자식' : '부모'}
                {!self && target ? ' ' + (tableName(target, mode) || target.no) : ''}
              </li>
            );
          })}
        </ul>
      ) : null}
      <Link to={href} className="text-text-link underline">
        테이블 상세 열기
      </Link>
    </div>
  );
}
