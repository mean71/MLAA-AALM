import { useRequirementRefresh } from '../api/refresh';
import { useAreas } from '../api/areas';
import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { useRecord } from '../../../shared/api/use-record';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button, IconButton } from '../../../shared/ui/base/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import {
  isProjectArchived,
  useProjectPermissions,
} from '../../../shared/api/use-project-permissions';
import { Checkbox, SelectField, TextField } from '../../../shared/ui/base/field';
import { type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import {
  criteriaCount,
  fieldValuesOf,
  isApprovedState,
  readFieldValues,
  ORDER_FILTER_CHOICES,
  REQUIREMENT_STATE_TONE,
  requirementState,
  toFieldValues,
  type RequirementRow,
} from '../model/requirements';
import { saveRequirementVersion } from '../api/requirements';
import { readAreaValues, type AreaItem } from '../model/areas';
import { useMemberNames } from '../api/assignment';
import { APPLICABLE_FIELDS, matchPlaces } from '../model/requirements';

import {
  linesOf,
  RecordLinesTable,
  RecordListFrame,
  RecordPeek,
  valuesOf,
} from '../../foundation/records';
import { REQUIREMENT_SCREEN } from '../model/requirement-screen';

import { AreaEditor } from './area-editor';
import { RequirementEditor } from './requirement-editor';
import { ApprovalTodoBand, ApprovalTodoPanel } from './approval-todo';
import { TrashConfirm, TrashList, trashSummary, type TrashTarget } from './trash';
import { QuickRequirementRow } from './quick-requirement-row';
import {
  GROUPINGS,
  groupedSort,
  groupFilter,
  groupKey,
  groupName,
  readGrouping,
  type Grouping,
} from '../model/requirement-groups';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

const PANEL = 'new-requirement';
const AREA_PANEL = 'new-area';
const TODO_PANEL = 'approval-requests';

function RequirementPeek({
  projectId,
  recordId,
  canWrite,
  onClose,
  onEdit,
}: {
  projectId: string;
  recordId: string;
  canWrite: boolean;
  onClose: () => void;
  onEdit: (row: RecordView) => void;
}) {
  const navigate = useNavigate();
  const record = useRecord({ path: { record_id: recordId } });
  const areas = useAreas(projectId);
  return (
    <RecordPeek
      screen={REQUIREMENT_SCREEN}
      label="고른 요구"
      screenId="PG-REQ-01-peek"
      designId="PG-REQ-01:d-peek"
      record={record}
      onClose={onClose}
      display={(key, values) =>
        key === 'req.status' && record.data
          ? requirementState(record.data)
          : key === 'req.group'
            ? (areas.data?.find((a) => a.id === values['req.group'])?.title ??
              (values['req.group'] as string | undefined) ??
              '미정')
            : undefined
      }
      actions={
        <>
          <Button
            data-design-id="PG-REQ-01:b-full"
            onClick={() =>
              void navigate(
                `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(recordId)}`,
              )
            }
          >
            자세히
          </Button>
          {canWrite && record.data ? (
            <Button onClick={() => onEdit(record.data!)}>
              {isApprovedState(record.data.state) ? t('req.propose') : '편집'}
            </Button>
          ) : null}
        </>
      }
    />
  );
}

function InlineRequirementField({
  row,
  field,
  label,
  areas,
  onSaved,
  onClose,
}: {
  row: RequirementRow;
  field: 'title' | 'req.class' | 'req.group' | 'req.status';
  label: string;
  areas: AreaItem[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const record = useRecord({ path: { record_id: row.id } });
  const [value, setValue] = useState(
    field === 'title'
      ? (row.title ?? '')
      : String(readFieldValues(fieldValuesOf(row))[field] ?? ''),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [requestKey] = useState(() => crypto.randomUUID());
  const guard = useEditGuard(
    value !==
      (field === 'title'
        ? (row.title ?? '')
        : String(readFieldValues(fieldValuesOf(row))[field] ?? '')),
  );
  const values = readFieldValues(record.data ? fieldValuesOf(record.data) : undefined);
  const stale = record.data && record.data.version !== row.version;
  const save = async () => {
    // 분류는 비워 둘 수 있다(미정)
    if (field !== 'req.class' && !value.trim()) {
      setFailure('값을 적거나 골라 주세요');
      return;
    }
    if (!record.data || stale || !values['req.group'] || !values['req.status']) return;
    setBusy(true);
    setFailure(null);
    try {
      const next = { ...values, ...(field === 'title' ? {} : { [field]: value }) };
      await saveRequirementVersion(
        row.id,
        row.version,
        field === 'title' ? value : (row.title ?? ''),
        toFieldValues(
          {
            title: row.title ?? '',
            kind: next['req.class'] ?? '',
            areaId: next['req.group']!,
            status: next['req.status']!,
            solution: next['req.solution'] ?? '',
            memo: next['req.memo'] ?? '',
          },
          next,
        ),
        requestKey,
      );
      onSaved();
    } catch (error) {
      setFailure(
        error instanceof HttpError && error.status === 409
          ? t('req.edit.stale')
          : t('req.edit.failed'),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      aria-label={label + ' 제자리 편집'}
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {field === 'title' ? (
        <TextField
          label={label}
          value={value}
          autoFocus
          maxLength={200}
          onChange={(event) => setValue(event.target.value)}
        />
      ) : (
        <SelectField
          label={label}
          value={value}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
        >
          {(field === 'req.class'
            ? ['기능', '비기능', '']
            : field === 'req.status'
              ? ['후보', '보류', '폐기']
              : areas.map((area) => area.id)
          ).map((option) => (
            <option key={option} value={option}>
              {field === 'req.group'
                ? (areas.find((area) => area.id === option)?.title ?? option)
                : option || '미정'}
            </option>
          ))}
        </SelectField>
      )}
      {record.isError ? (
        <ErrorState
          error={record.error}
          onRetry={() => void record.refetch()}
          retrying={record.isFetching}
        />
      ) : null}
      {stale ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {t('req.edit.stale')}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" busy={busy} disabled={!record.data || !!stale || record.isError}>
          저장
        </Button>
        <Button disabled={busy} onClick={() => guard.leave(onClose)}>
          취소
        </Button>
      </div>
    </form>
  );
}

/** 요구 목록은 유지하고 고른 요구를 옆에서 읽고 편집한다. */
export function RequirementsPage({
  projectId,
  canWrite,
}: {
  projectId: string;
  canWrite: boolean | null;
}) {
  const [search, setSearch, following, changed] = useConditionParams();
  const navigate = useNavigate();
  const refresh = useRequirementRefresh(projectId);
  const rawPage = Number(search.get('page'));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const rawSize = Number(search.get('size'));
  const size: 25 | 50 | 100 = rawSize === 25 || rawSize === 100 ? rawSize : 50;
  const keyword = search.get('q') ?? '';
  const kind = search.get('class') ?? '';
  const shown = search.get('state') ?? search.get('shown') ?? '';
  const release = search.get('release') ?? '';
  const moscow = search.get('moscow') ?? '';
  const only = search.get('only') ?? '';
  const sort = search.get('sort') ?? 'no';
  // 묶기 — 줄 차례와 묶음 머리만 바꾼다(소속은 그대로)
  const grouping = readGrouping(search.get('group'));
  const includeDiscarded = search.get('include_discarded') === 'true';
  const state = (['초안', '승인', '폐기'] as const).find((value) => value === shown);
  const gap = (['검증 방법 없음', '시험 케이스 없음', '받은 설계 없음'] as const).find(
    (value) => value === only,
  );
  const field = APPLICABLE_FIELDS.find((value) => value === search.get('field'));
  const parentFilter = search.get('parent') ?? '';
  // 목차 마디의 [그 마디만 보기] — 지금 버전이 그 기능 영역에 든 요구만 남긴다
  const areaFilter = search.get('area') ?? '';
  // 목차에 폐기한 기능 영역도 보일지 — 켜면 흐리게
  const withDiscardedAreas = search.get('arch') === '1';
  const [inline, setInline] = useState<{
    id: string;
    field: 'title' | 'req.class' | 'req.group' | 'req.status';
  } | null>(null);
  const [more, setMore] = useState(false);
  const [tocOpen, setTocOpen] = useState(true);
  const [optionalColumns, setOptionalColumns] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [selectedArea, setSelectedArea] = useState('');
  // 접은 묶음 열쇠 — 묶기를 바꾸면 비운다
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [quickOpen, setQuickOpen] = useState(false);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  // 목차 안 찾기 — 기능 영역 이름 · 약칭으로 마디를 좁힌다(화면 안에서)
  const [tocFind, setTocFind] = useState('');
  const [areaSaved, setAreaSaved] = useState(false);
  const [editingRecord, setEditingRecord] = useState<RequirementRow | null>(null);
  const [editingArea, setEditingArea] = useState<AreaItem | null>(null);
  // 결재할 일에서 연 기능 영역 승인의 결재 요청
  const [areaRequest, setAreaRequest] = useState<string | null>(null);
  // 휴지통으로 옮길 요구 — 줄 앞 확인란으로 여럿을 고르고 확인은 한 번
  const [picked, setPicked] = useState<TrashTarget[]>([]);
  const [confirmingTrash, setConfirmingTrash] = useState(false);
  const [trashNote, setTrashNote] = useState<{ done: string | null; failed: string | null } | null>(
    null,
  );
  const trash = search.get('trash') === '1';
  const blocked = canWrite === false;
  // 쓰기 권한 없이 승인 권한만 있으면 기능 영역 패널을 읽기 전용으로 열어 승인한다(패널 설계의 권한: 승인 권한 — 보이는 것 전부 · 승인)
  const permissions = useProjectPermissions(projectId);
  const canApproveArea =
    !permissions.isError && (permissions.data?.actions ?? []).includes('P-BASELINE-CHANGE');
  const areaPanelAllowed = !blocked || canApproveArea;
  const archived = isProjectArchived(permissions.data);
  const update = (key: string, value: string, resetPage = true) => {
    const next = new URLSearchParams(search);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'state') next.delete('shown');
    if (resetPage) next.delete('page');
    setSearch(next, { replace: key === 'q' });
  };
  const listQuery = {
    ...(keyword ? { q: keyword } : {}),
    ...(kind ? { class: kind } : {}),
    ...(release ? { release } : {}),
    ...(moscow ? { moscow } : {}),
    ...(state ? { state } : {}),
    ...(gap ? { only: gap } : {}),
    ...(field ? { rqa_area: [field] } : {}),
    ...(parentFilter ? { parent_id: parentFilter } : {}),
    ...(areaFilter ? { area_id: areaFilter } : {}),
    include_discarded: includeDiscarded,
  };
  // 쪽을 나눠 받으므로 묶음끼리 붙도록 서버 정렬의 앞에 묶음 열을 둔다
  const listSort = groupedSort(grouping, sort);
  const requirements = useQ('Q-0023-08', {
    path: { project_id: projectId },
    // 줄(수용 기준 · 업무 규칙)은 싣지 않는다 — 표는 줄 수만 쓰고, 줄은 누른 요구만 따로 읽는다
    query: { ...listQuery, sort: listSort, page, size },
  });
  // 앞 쪽의 끝 줄 — 이 쪽 첫 묶음이 앞 쪽에서 이어지는지 본다
  const previous = useQ(
    'Q-0023-08',
    {
      path: { project_id: projectId },
      query: { ...listQuery, sort: listSort, page: page - 1, size },
    },
    { enabled: page > 1 && !trash },
  );
  const areas = useAreas(projectId);
  const editing = search.get('panel') === PANEL;
  const addingArea = search.get('panel') === AREA_PANEL;
  const todoOpen = search.get('panel') === TODO_PANEL;
  const peekId = search.get('selected');
  const rows = requirements.data?.items;
  // 옆 패널(엿보기 · 편집 · 결재할 일)이 열리면 표가 좁아진다 — 담당 · 골라 더 본 열을 접고 이름을 줄여 상태 열이 잘리지 않게 한다
  const sideOpen = !!(peekId || editing || addingArea || todoOpen);
  const members = useMemberNames(projectId);
  const filterCount = [
    kind,
    shown,
    release,
    moscow,
    only,
    includeDiscarded,
    field,
    parentFilter,
    areaFilter,
  ].filter(Boolean).length;
  // 거르기가 걸렸을 때만 전체 수를 따로 센다(가장 작은 쪽 하나)
  const narrowed = !!(keyword || filterCount);
  const all = useQ(
    'Q-0023-08',
    { path: { project_id: projectId }, query: { page: 1, size: 25 } },
    { enabled: narrowed },
  );
  const setPanel = (open: boolean) => {
    const next = new URLSearchParams(search);
    if (open) {
      next.set('panel', PANEL);
      next.delete('selected');
    } else next.delete('panel');
    setSearch(next, { replace: !open });
    if (!open) {
      setEditingRecord(null);
      setEditingArea(null);
    }
  };
  const openPeek = (row: RequirementRow) => {
    const next = new URLSearchParams(search);
    next.delete('panel');
    if (peekId === row.id) next.delete('selected');
    else next.set('selected', row.id);
    setSearch(next);
  };
  const openEdit = (row: RequirementRow) => {
    setEditingRecord(row);
    update('panel', PANEL, false);
  };
  const reload = () => void refresh();
  const clearFilters = () => {
    const next = new URLSearchParams(search);
    [
      'q',
      'class',
      'shown',
      'state',
      'release',
      'moscow',
      'include_discarded',
      'only',
      'sort',
      'area',
      'field',
      'parent',
      'page',
    ].forEach((key) => next.delete(key));
    setSearch(next);
  };
  // 제자리 편집 — 칸을 두 번 누르면 그 칸만 고르기 · 입력으로 바뀐다(단추는 줄 끝 [편집] 하나)
  const inlineEditable = (row: RequirementRow) => !blocked && !isApprovedState(row.state);
  const editCell = (
    row: RequirementRow,
    field: 'title' | 'req.class' | 'req.group' | 'req.status',
    label: string,
  ) =>
    inline?.id === row.id && inline.field === field ? (
      <InlineRequirementField
        key={row.id + field}
        row={row}
        field={field}
        label={label}
        areas={areas.data ?? []}
        onClose={() => setInline(null)}
        onSaved={() => {
          setInline(null);
          reload();
        }}
      />
    ) : null;
  const inlineHint = '두 번 누르면 이 칸만 고칩니다';
  // 승인된 적이 없는 요구만 휴지통으로 간다 — 승인된 적이 있으면 상태를 폐기로 바꿔 범위에서 뺀다
  const trashable = (row: RequirementRow) => !blocked && row.approved_version == null;
  const togglePick = (row: RequirementRow) => {
    setTrashNote(null);
    setConfirmingTrash(false);
    setPicked((old) =>
      old.some((item) => item.id === row.id)
        ? old.filter((item) => item.id !== row.id)
        : [...old, { id: row.id, no: row.no, title: row.title ?? '', version: row.version }],
    );
  };
  const cols: Column<RequirementRow>[] = [
    ...(blocked
      ? []
      : [
          {
            key: 'pick',
            header: '',
            className: 'w-8',
            cell: (row: RequirementRow) =>
              trashable(row) ? (
                <input
                  type="checkbox"
                  className="checkbox size-4"
                  aria-label={t('trash.select', { no: row.no })}
                  checked={picked.some((item) => item.id === row.id)}
                  onClick={(event) => event.stopPropagation()}
                  onChange={() => togglePick(row)}
                />
              ) : null,
          },
        ]),
    {
      key: 'no',
      header: '번호',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <button
          type="button"
          className="rounded-sm font-mono text-md text-text-link underline"
          aria-expanded={peekId === row.id}
          onClick={() => openPeek(row)}
        >
          {row.no}
        </button>
      ),
    },
    {
      key: 'title',
      header: '이름',
      className: sideOpen ? 'max-w-40' : 'max-w-96',
      cell: (row) =>
        inline?.id === row.id && inline.field === 'title' ? (
          editCell(row, 'title', '이름')
        ) : (
          // 이름은 한 줄 — 넘치면 줄임표로 자르고 전체는 올렸을 때 보인다
          <div
            className="flex min-w-0 items-center gap-2"
            title={inlineEditable(row) ? inlineHint : undefined}
            onDoubleClick={
              inlineEditable(row) ? () => setInline({ id: row.id, field: 'title' }) : undefined
            }
          >
            <button
              type="button"
              title={row.title}
              className="min-w-0 truncate rounded-sm font-semibold text-text-link"
              onClick={() => openPeek(row)}
            >
              {row.title}
            </button>
            {keyword && row.matches?.length ? (
              <span
                className="shrink-0 whitespace-nowrap text-md text-text-muted"
                data-field-id="hit-place"
                data-design-id="PG-REQ-01:n-achit"
              >
                찾은 곳: {matchPlaces(row.matches)}
              </span>
            ) : null}
            {criteriaCount(row) > 0 && !sideOpen ? (
              <button
                type="button"
                data-design-id="PG-REQ-01:n-srs"
                aria-label={`${row.no} 수용 기준 · 규칙 펴기`}
                aria-expanded={expanded.includes(row.id)}
                className="shrink-0 whitespace-nowrap rounded-sm text-md text-text-muted"
                onClick={() =>
                  setExpanded((old) =>
                    old.includes(row.id) ? old.filter((id) => id !== row.id) : [...old, row.id],
                  )
                }
              >
                {expanded.includes(row.id) ? '▾' : '▸'} 수용 기준 {criteriaCount(row)}
              </button>
            ) : null}
          </div>
        ),
    },
    {
      key: 'class',
      header: '분류',
      className: 'whitespace-nowrap',
      cell: (row) =>
        inline?.id === row.id && inline.field === 'req.class' ? (
          editCell(row, 'req.class', '분류')
        ) : (
          <span
            title={inlineEditable(row) ? inlineHint : undefined}
            onDoubleClick={
              inlineEditable(row) ? () => setInline({ id: row.id, field: 'req.class' }) : undefined
            }
          >
            {readFieldValues(fieldValuesOf(row))['req.class'] ?? '미정'}
          </span>
        ),
    },
    {
      key: 'priority',
      header: '중요도',
      className: 'whitespace-nowrap',
      cell: (row) => (
        <span title="필수 > 권장 > 선택 > 제외. 요구의 중요도는 수용 기준 줄 가운데 가장 높은 값입니다">
          {row.derived?.['req.moscow'] ?? ''}
        </span>
      ),
    },
    {
      key: 'state',
      header: '상태',
      className: 'whitespace-nowrap',
      cell: (row) => {
        const value = requirementState(row);
        return <StatusBadge tone={REQUIREMENT_STATE_TONE[value]}>{value}</StatusBadge>;
      },
    },
    ...(sideOpen
      ? []
      : [
          {
            key: 'owner',
            header: '담당',
            className: 'whitespace-nowrap',
            cell: (row: RequirementRow) =>
              row.shown_assignee ? (
                <span className={row.shown_assignee.inherited ? 'text-text-subtle' : undefined}>
                  {members.names.get(row.shown_assignee.member_id) ||
                    t('assign.member', { id: row.shown_assignee.member_id.slice(0, 8) })}
                  {row.shown_assignee.inherited ? ' · 물려받음' : ''}
                </span>
              ) : (
                t('assign.none')
              ),
          },
        ]),
  ];
  const extra: Column<RequirementRow>[] = [
    {
      key: 'parent',
      header: '상위 요구',
      cell: (row) =>
        row.parent_id ? (
          <ParentRequirement
            projectId={projectId}
            parentId={row.parent_id}
            onPage={rows?.find((item) => item.id === row.parent_id)}
          />
        ) : (
          '없음'
        ),
    },
    {
      key: 'area',
      header: '기능 영역',
      cell: (row) => {
        const id = readFieldValues(fieldValuesOf(row))['req.group'];
        return areas.data?.find((a) => a.id === id)?.title ?? id ?? '미정';
      },
    },
    { key: 'version', header: '버전', cell: (row) => row.version },
    { key: 'criteria', header: '수용 기준 · 규칙 수', cell: (row) => criteriaCount(row) },
    {
      key: 'order',
      header: '순서',
      cell: (row) => readFieldValues(fieldValuesOf(row))['req.order'] ?? '미정',
    },
    {
      key: 'solution',
      header: '해결 방안',
      cell: (row) => readFieldValues(fieldValuesOf(row))['req.solution'] || '해당 없음',
    },
    {
      key: 'memo',
      header: '비고',
      cell: (row) => readFieldValues(fieldValuesOf(row))['req.memo'] || '해당 없음',
    },
  ];
  if (!sideOpen) cols.push(...extra.filter((col) => optionalColumns.includes(col.key)));
  if (!blocked)
    cols.push({
      key: 'actions',
      header: '',
      className: 'w-8 whitespace-nowrap',
      cell: (row) => {
        const label = (isApprovedState(row.state) ? t('req.propose') : '편집') + ' — ' + row.no;
        return (
          // 줄 높이를 표 기본(40px)에 맞추는 작은 단추 — 아이콘만, 이름은 읽어 주기와 올리면 보이는 풀이
          <button
            type="button"
            aria-label={label}
            title={label}
            className="inline-flex size-6 items-center justify-center rounded-sm text-text-muted hover:bg-state-hover hover:text-text-strong"
            onClick={() => openEdit(row)}
          >
            <Icon name="pen" size="sm" />
          </button>
        );
      },
    });
  if (requirements.isError && !requirements.data) {
    if (
      requirements.error instanceof HttpError &&
      ['not-found', 'action-blocked'].includes(problemShape(requirements.error))
    )
      return <NotFoundState onHome={() => navigate('/')} />;
    return (
      <ErrorState
        error={requirements.error}
        onRetry={() => void requirements.refetch()}
        retrying={requirements.isFetching}
      />
    );
  }
  // 기능 영역은 평면이다 — 「공통」을 맨 위에 두고 나머지는 받은 차례대로
  const areaNode = (area: AreaItem): React.ReactNode => {
    return (
      <li key={area.id} className={area.display_status === '폐기' ? 'opacity-60' : undefined}>
        <div className="flex items-center gap-1 py-0.5">
          <button
            type="button"
            className="min-w-0 flex-1 truncate rounded-sm text-left text-md text-text-link"
            title={area.title ?? area.no}
            onClick={() =>
              document
                .getElementById(
                  'requirement-' +
                    rows?.find(
                      (row) => readFieldValues(fieldValuesOf(row))['req.group'] === area.id,
                    )?.id,
                )
                ?.scrollIntoView({ block: 'nearest' })
            }
          >
            {area.title ?? area.no}
            {readAreaValues(area)['rg.abbr'] ? ` (${readAreaValues(area)['rg.abbr']})` : ''}
          </button>
          <span
            className="shrink-0 text-md text-text-muted tabular-nums"
            title={`${area.title ?? ''}의 요구 수`}
          >
            {area.requirement_count ?? 0}
          </span>
          {area.display_status && area.display_status !== '후보' ? (
            <span className="shrink-0 text-sm text-text-muted">{area.display_status}</span>
          ) : null}
          {/* 마디 옆 작은 단추 — 그 마디만 보기(거르기) · 기능 영역 편집(펜) */}
          <IconButton
            label={t('area.only', { name: area.title ?? area.no ?? '' })}
            aria-pressed={areaFilter === area.id}
            className={areaFilter === area.id ? 'bg-state-selected text-text-strong' : undefined}
            onClick={() => {
              setSelectedArea(area.id);
              update('area', areaFilter === area.id ? '' : area.id);
            }}
          >
            <Icon name="filter" size="sm" />
          </IconButton>
          {blocked && canApproveArea ? (
            <IconButton
              label={t('area.view', { name: area.title ?? area.no ?? '' })}
              onClick={() => {
                setEditingArea(area);
                update('panel', AREA_PANEL, false);
              }}
            >
              <Icon name="document" size="sm" />
            </IconButton>
          ) : null}
          {blocked ? null : (
            <IconButton
              label={`기능 영역 편집 — ${area.title}`}
              onClick={() => {
                setEditingArea(area);
                update('panel', AREA_PANEL, false);
              }}
            >
              <Icon name="pen" size="sm" />
            </IconButton>
          )}
        </div>
      </li>
    );
  };
  // 휴지통 보기 스위치 — 켜면 목록 자리에 휴지통에 든 요구를 보인다
  const trashToggle = (
    <button
      type="button"
      role="switch"
      aria-checked={trash}
      title={t('trash.toggle.hint')}
      data-design-id="PG-COM-12:f-bin"
      className={
        'inline-flex h-10 items-center gap-2 rounded-md border px-3 text-md font-semibold ' +
        (trash
          ? 'border-state-selected-border bg-state-selected text-text-strong'
          : 'border-surface-border-strong bg-surface-raised text-text-default')
      }
      onClick={() => {
        setPicked([]);
        setConfirmingTrash(false);
        setTrashNote(null);
        const next = new URLSearchParams(search);
        if (trash) next.delete('trash');
        else next.set('trash', '1');
        next.delete('page');
        next.delete('selected');
        next.delete('panel');
        setSearch(next);
      }}
    >
      <span
        aria-hidden="true"
        className={
          'inline-block h-4 w-7 rounded-full border border-surface-border-strong p-px ' +
          (trash ? 'bg-state-selected-border' : 'bg-surface-sunken')
        }
      >
        <span
          className={
            'block size-3 rounded-full bg-surface-raised transition-transform ' +
            (trash ? 'translate-x-3' : '')
          }
        />
      </span>
      {t('trash.toggle')}
    </button>
  );
  const trashSwitch = <span data-design-id="PG-REQ-01:trash">{trashToggle}</span>;
  const tocToggle = (
    <Button
      data-design-id="PG-REQ-01:tocon"
      aria-pressed={tocOpen}
      onClick={() => setTocOpen(!tocOpen)}
    >
      분류 목차
    </Button>
  );
  const toc = tocOpen ? (
    <section
      aria-label={t('area.toc')}
      data-design-id="PG-REQ-01:d-toc"
      className="w-full shrink-0 rounded-card border border-surface-border bg-surface-raised p-3 "
    >
      <div className="mb-2 flex flex-col gap-2">
        <h2 className="font-semibold text-text-strong">분류 목차</h2>
        <input
          type="search"
          aria-label="목차 찾기"
          placeholder="기능 영역 찾기"
          maxLength={100}
          value={tocFind}
          onChange={(event) => setTocFind(event.target.value)}
          className="input h-8 w-full rounded-md border border-surface-border-strong bg-surface-raised px-2 text-md text-text-strong"
        />
      </div>
      {areas.isError ? (
        <ErrorState
          error={areas.error}
          onRetry={() => void areas.refetch()}
          retrying={areas.isFetching}
        />
      ) : areas.data ? (
        <>
          <div className="flex items-center gap-1">
            <span className="text-md font-semibold text-text-strong">
              기능{' '}
              <span className="font-regular text-text-muted">
                {
                  areas.data.filter((area) => withDiscardedAreas || area.display_status !== '폐기')
                    .length
                }
              </span>
            </span>
            {blocked ? null : (
              // 기능 묶음 옆 ＋ — 그 묶음에 기능 영역을 더한다(비기능은 기능 영역이 없다)
              <IconButton
                label={t('area.add')}
                className="ml-auto"
                onClick={() => {
                  setEditingArea(null);
                  setAreaSaved(false);
                  update('panel', AREA_PANEL, false);
                }}
              >
                <span aria-hidden="true">＋</span>
              </IconButton>
            )}
          </div>
          <details open>
            <summary className="sr-only">기능 영역</summary>
            {areas.data.length ? (
              <ul>
                {[
                  ...areas.data.filter((area) => area.is_common),
                  ...areas.data.filter((area) => !area.is_common),
                ]
                  .filter((area) => withDiscardedAreas || area.display_status !== '폐기')
                  .filter((area) => {
                    const find = tocFind.trim().toLowerCase();
                    return (
                      !find ||
                      `${area.title ?? ''} ${readAreaValues(area)['rg.abbr'] ?? ''}`
                        .toLowerCase()
                        .includes(find)
                    );
                  })
                  .map((area) => areaNode(area))}
              </ul>
            ) : (
              <p className="text-md text-text-muted">{t('area.empty')}</p>
            )}
          </details>
          <button
            type="button"
            className="mt-2 rounded-sm text-md font-semibold text-text-link"
            onClick={() => update('class', '비기능')}
          >
            비기능
          </button>
        </>
      ) : (
        <p role="status">{t('common.loading')}</p>
      )}
    </section>
  ) : null;
  const conditions = (
    <>
      <SelectField
        data-design-id="PG-REQ-01:kindf"
        label="분류"
        value={kind}
        onChange={(e) => update('class', e.target.value)}
      >
        <option value="">전부</option>
        <option>기능</option>
        <option>비기능</option>
      </SelectField>
      <SelectField
        label="기록 상태"
        value={shown}
        onChange={(e) => update('state', e.target.value)}
      >
        <option value="">전부</option>
        <option>초안</option>
        <option>승인</option>
        <option>폐기</option>
      </SelectField>
      <SelectField
        data-design-id="PG-REQ-01:relf"
        label="우선순위"
        title="그 우선순위의 줄이 든 요구"
        value={release}
        onChange={(e) => update('release', e.target.value)}
      >
        <option value="">전부</option>
        {ORDER_FILTER_CHOICES.map((value) => (
          <option key={value}>{value}</option>
        ))}
      </SelectField>
      <SelectField
        data-design-id="PG-REQ-01:prif"
        label="중요도"
        title="그 중요도의 줄이 든 요구"
        value={moscow}
        onChange={(e) => update('moscow', e.target.value)}
      >
        <option value="">전부</option>
        {['필수', '권장', '선택', '제외'].map((value) => (
          <option key={value}>{value}</option>
        ))}
      </SelectField>
      <SelectField
        data-design-id="PG-REQ-01:areaf"
        label="적용 분야"
        value={field ?? ''}
        onChange={(e) => update('field', e.target.value)}
      >
        <option value="">전부</option>
        {APPLICABLE_FIELDS.map((value) => (
          <option key={value}>{value}</option>
        ))}
      </SelectField>
      <ParentFilter
        projectId={projectId}
        value={parentFilter}
        onChange={(id) => update('parent', id)}
      />
      <Checkbox
        data-design-id="PG-REQ-01:arch"
        label="폐기한 기능 영역 포함"
        checked={withDiscardedAreas}
        onChange={(e) => update('arch', e.target.checked ? '1' : '', false)}
      />
      <Checkbox
        label="폐기 포함"
        checked={includeDiscarded}
        onChange={(e) => update('include_discarded', String(e.target.checked))}
      />
      <SelectField
        data-design-id="PG-REQ-01:only"
        label="빠진 것만"
        value={only}
        onChange={(e) => update('only', e.target.value)}
      >
        <option value="">전부</option>
        {['검증 방법 없음', '시험 케이스 없음', '받은 설계 없음'].map((value) => (
          <option key={value}>{value}</option>
        ))}
      </SelectField>
    </>
  );
  // 묶음 — 이 쪽에 보이는 묶음 열쇠(머리 줄 차례)
  const keyOfRow = (row: RequirementRow) => groupKey(grouping, readFieldValues(fieldValuesOf(row)));
  const pageGroups = [...new Set((rows ?? []).map(keyOfRow))];
  const allFolded = pageGroups.length > 0 && pageGroups.every((key) => collapsed.includes(key));
  const lastBefore = previous.data?.items?.at(-1);
  const groupTools = (
    <>
      <SelectField
        data-design-id="PG-REQ-01:grpby"
        label="묶기"
        value={grouping}
        onChange={(e) => {
          setCollapsed([]);
          update('group', e.target.value === 'toc' ? '' : (e.target.value as Grouping));
        }}
      >
        {GROUPINGS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <Button
        data-design-id="PG-REQ-01:b-fold"
        disabled={!pageGroups.length}
        onClick={() => setCollapsed(allFolded ? [] : pageGroups)}
      >
        {allFolded ? '모두 펴기' : '모두 접기'}
      </Button>
      {blocked ? null : (
        <Button
          data-design-id="PG-REQ-01:b-quick"
          aria-expanded={quickOpen}
          onClick={() => setQuickOpen(!quickOpen)}
        >
          <span aria-hidden="true">＋</span>
          빠른 줄 더하기
        </Button>
      )}
    </>
  );
  // 빠진 것 수 — 도구 줄 안의 칩(따로 띠를 두지 않는다)
  const gapChips = requirements.data?.gaps ? (
    <span aria-label="빠진 것 수" role="group" className="flex flex-wrap items-center gap-2">
      {Object.entries(requirements.data.gaps).map(([name, count]) => (
        <Button
          key={name}
          aria-pressed={only === name}
          onClick={() => update('only', only === name ? '' : name)}
        >
          {name} {count}
        </Button>
      ))}
    </span>
  ) : null;
  const bands = (
    <>
      <ApprovalTodoBand
        projectId={projectId}
        open={todoOpen}
        onToggle={() => update('panel', todoOpen ? '' : TODO_PANEL, false)}
      />
      {areaSaved ? (
        <p role="status" className="mb-3 text-tone-success-fg">
          {t('area.saved')}
        </p>
      ) : null}
      {trashNote?.done ? (
        <p role="status" className="mb-3 flex flex-wrap items-center gap-2 text-tone-success-fg">
          {trashNote.done}
          <Button onClick={() => update('trash', '1')}>{t('trash.toList')}</Button>
        </p>
      ) : null}
      {trashNote?.failed ? (
        <p role="alert" className="mb-3 text-tone-danger-fg">
          {trashNote.failed}
        </p>
      ) : null}
      {!trash && picked.length ? (
        <div className="mb-3 flex flex-col gap-2">
          {confirmingTrash ? (
            <TrashConfirm
              projectId={projectId}
              targets={picked}
              onCancel={() => setConfirmingTrash(false)}
              onDone={(results) => {
                setConfirmingTrash(false);
                setPicked((old) =>
                  old.filter((item) => !results.some((r) => r.ok && r.id === item.id)),
                );
                setTrashNote(trashSummary(results));
                if (peekId && results.some((r) => r.ok && r.id === peekId))
                  update('selected', '', false);
                reload();
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span data-design-id="PG-REQ-01:n-rsel" className="text-md text-text-strong">
                고른 요구 {picked.length}
              </span>
              <Button
                variant="danger"
                onClick={() => {
                  setTrashNote(null);
                  setConfirmingTrash(true);
                }}
              >
                {t('trash.delete.selected', { n: picked.length })}
              </Button>
              <Button onClick={() => setPicked([])}>{t('common.cancel')}</Button>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
  const side = (
    <>
      {todoOpen ? (
        <ApprovalTodoPanel
          projectId={projectId}
          onClose={() => setPanel(false)}
          onOpenArea={(areaId, requestId) => {
            const area = areas.data?.find((item) => item.id === areaId);
            if (!area) return;
            setEditingArea(area);
            setAreaRequest(requestId);
            update('panel', AREA_PANEL, false);
          }}
        />
      ) : null}
      {peekId && !editing && !addingArea && !todoOpen ? (
        <RequirementPeek
          key={peekId}
          projectId={projectId}
          recordId={peekId}
          canWrite={!blocked}
          onClose={() => update('selected', '', false)}
          onEdit={openEdit}
        />
      ) : null}
      {addingArea && areaPanelAllowed && (!blocked || editingArea) ? (
        <AreaEditor
          key={editingArea?.id ?? 'new'}
          projectId={projectId}
          editing={editingArea}
          readOnly={blocked}
          approvalRequestId={areaRequest}
          onClose={() => {
            setAreaRequest(null);
            setPanel(false);
          }}
          onSaved={(id) => {
            setSelectedArea(id);
            setAreaSaved(true);
            setPanel(false);
            void refresh();
          }}
        />
      ) : null}
      {editing && !blocked ? (
        <RequirementEditor
          key={editingRecord?.id ?? 'new'}
          projectId={projectId}
          editing={
            editingRecord
              ? {
                  id: editingRecord.id,
                  no: editingRecord.no,
                  version: editingRecord.version,
                  title: editingRecord.title ?? '',
                  fieldValues: readFieldValues(fieldValuesOf(editingRecord)),
                  gitLink: (editingRecord as { git_link?: string }).git_link,
                  description: (editingRecord as { description?: string }).description,
                }
              : null
          }
          propose={editingRecord ? isApprovedState(editingRecord.state) : false}
          initialAreaId={selectedArea}
          onClose={() => setPanel(false)}
          onSaved={(id) => {
            const proposed = editingRecord && isApprovedState(editingRecord.state);
            setPanel(false);
            reload();
            void navigate(
              proposed
                ? `/projects/${projectId}/changes/${id}`
                : `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(id)}`,
            );
          }}
        />
      ) : null}
    </>
  );
  return (
    <RecordListFrame
      screenId="PG-REQ-01"
      title={t('page.requirements.title')}
      titleDesignId="PG-REQ-01:title"
      titleNote={
        requirements.data && !trash ? (
          <span
            data-design-id="PG-REQ-01:n-hit"
            title={narrowed ? '찾은 요구 / 전체 요구' : '전체 요구'}
          >
            {narrowed
              ? `찾음 ${requirements.data.total} / 전체 ${all.data?.total ?? '…'}`
              : `전체 ${requirements.data.total}`}
          </span>
        ) : null
      }
      headActions={
        <>
          <Button
            data-design-id="PG-REQ-01:b-doc"
            onClick={() =>
              void navigate(`/projects/${encodeURIComponent(projectId)}/documents/requirements`)
            }
          >
            문서로 보기
          </Button>
          {blocked ? (
            <span id="req-new-why" className="text-md text-text-muted">
              {archived ? t('project.archived.blocked') : t('req.new.blocked')}
            </span>
          ) : null}
          <Button
            data-design-id="PG-REQ-01:b-new"
            variant="primary"
            aria-disabled={blocked || undefined}
            aria-describedby={blocked ? 'req-new-why' : undefined}
            onClick={() => {
              if (!blocked) {
                setEditingRecord(null);
                setPanel(true);
              }
            }}
          >
            {t('req.new')}
          </Button>
        </>
      }
      search={{
        applying: following || (changed && requirements.isLoading),
        label: '요구 찾기',
        keyword,
        onKeyword: (value) => update('q', value),
        keywordDesignId: 'PG-REQ-01:kw',
        moreOpen: more,
        onMore: () => setMore(!more),
        moreDesignId: 'PG-REQ-01:b-more',
        filterCount,
        onClear: clearFilters,
      }}
      conditions={conditions}
      conditionsDesignId="PG-REQ-01:q"
      toolbarStart={
        <>
          {trashSwitch}
          {tocToggle}
          {groupTools}
          {gapChips}
        </>
      }
      pageSize={{
        value: size,
        options: [25, 50, 100],
        onChange: (value) => update('size', value),
        designId: 'PG-REQ-01:pg-size',
      }}
      sort={{ value: sort, options: SORTS, onChange: (value) => update('sort', value) }}
      optional={{
        columns: extra,
        chosen: optionalColumns,
        onToggle: (key) =>
          setOptionalColumns((old) =>
            old.includes(key) ? old.filter((item) => item !== key) : [...old, key],
          ),
      }}
      bands={bands}
      body={
        trash ? (
          <TrashList
            projectId={projectId}
            canWrite={!blocked}
            page={page}
            size={size}
            onPage={(n) => update('page', String(n), false)}
          />
        ) : undefined
      }
      toc={toc}
      table={{
        designId: 'PG-REQ-01:t-list',
        label: t('req.table'),
        emptyDesignId: 'PG-REQ-01:empty',
        columns: cols,
        rows,
        rowKey: (row) => row.id,
        rowId: (row) => 'requirement-' + row.id,
        onRowClick: openPeek,
        selectedKey: peekId ?? justAdded ?? undefined,
        groups: {
          keyOf: keyOfRow,
          designId: 'PG-REQ-01:g-sec',
          header: (key) => (
            <>
              <span>
                {groupName(
                  key,
                  (id) => areas.data?.find((area) => area.id === id)?.title ?? undefined,
                )}
              </span>{' '}
              <GroupCount
                projectId={projectId}
                query={listQuery}
                groupKey={key}
                total={requirements.data?.total}
              />
            </>
          ),
          collapsed,
          onToggle: (key) =>
            setCollapsed((old) =>
              old.includes(key) ? old.filter((item) => item !== key) : [...old, key],
            ),
          continuesFromPrevious:
            page > 1 && !!lastBefore && !!rows?.[0] && keyOfRow(lastBefore) === keyOfRow(rows[0]),
        },
        leadRow:
          quickOpen && !blocked ? (
            <QuickRequirementRow
              projectId={projectId}
              initialAreaId={areaFilter || selectedArea}
              onAdded={(id) => {
                setJustAdded(id);
                reload();
              }}
            />
          ) : undefined,
        expandedRow: (row) =>
          expanded.includes(row.id) ? <RequirementLines recordId={row.id} /> : null,
        emptyText:
          keyword || filterCount
            ? '거른 조건에 맞는 것이 없습니다 — 거르기 풀기를 눌러 주세요'
            : t('req.empty'),
        paging: requirements.data
          ? {
              page,
              size,
              total: requirements.data.total,
              showRange: true,
              onPage: (n) => update('page', String(n), false),
              designIds: { nav: 'PG-REQ-01:pg-nav' },
            }
          : undefined,
      }}
      side={side}
      selection={{
        rows,
        selectedId: peekId,
        idOf: (row) => row.id,
        onSelect: (id) => update('selected', id, false),
      }}
    />
  );
}

/** 묶음 머리의 수 — 목록 조건에 그 묶음의 거르기를 더해 센다(분류가 빈 묶음은 전체에서 기능 · 비기능을 뺀다) */
function GroupCount({
  projectId,
  query,
  groupKey: key,
  total,
}: {
  projectId: string;
  query: Record<string, unknown>;
  groupKey: string;
  total: number | undefined;
}) {
  const filter = groupFilter(key);
  const unclassified = filter === 'unclassified';
  const first = useQ('Q-0023-08', {
    path: { project_id: projectId },
    query: { ...query, ...(unclassified ? { class: '기능' } : filter), page: 1, size: 25 },
  });
  const second = useQ(
    'Q-0023-08',
    { path: { project_id: projectId }, query: { ...query, class: '비기능', page: 1, size: 25 } },
    { enabled: unclassified },
  );
  const count = unclassified
    ? first.data && second.data && total !== undefined
      ? total - first.data.total - second.data.total
      : undefined
    : first.data?.total;
  return (
    <span className="font-regular text-text-muted tabular-nums" title="이 묶음에 드는 요구 수">
      {count ?? '…'}
    </span>
  );
}

/** 정렬 — 값 · 이름 */
const SORTS = [
  ['no', '번호 오름차순'],
  ['-no', '번호 내림차순'],
  ['title', '이름 오름차순'],
  ['-title', '이름 내림차순'],
  ['state,no', '상태 · 번호 오름차순'],
  ['version', '버전 오름차순'],
  ['-version', '버전 내림차순'],
  ['req.class,no', '분류 · 번호 오름차순'],
  ['req.status,no', '요구 상태 · 번호 오름차순'],
  ['req.order,no', '순서 · 번호 오름차순'],
  ['-record_version_at', '최근 편집순'],
] as const;

function RequirementLines({ recordId }: { recordId: string }) {
  const record = useRecord({ path: { record_id: recordId } });
  const array = REQUIREMENT_SCREEN.lineArrays[0]!;
  return record.isError ? (
    <ErrorState
      error={record.error}
      onRetry={() => void record.refetch()}
      retrying={record.isFetching}
    />
  ) : (
    <RecordLinesTable
      label={array.label}
      columns={array.columns}
      lines={record.data ? linesOf(valuesOf(record.data), array.name) : undefined}
      emptyText="수용 기준 · 업무 규칙이 없습니다"
    />
  );
}

/** 상위 요구 칸 — 같은 쪽에 있으면 그 줄을, 없으면 그 기록을 읽어 번호와 이름을 보인다 */
function ParentRequirement({
  projectId,
  parentId,
  onPage,
}: {
  projectId: string;
  parentId: string;
  onPage: RequirementRow | undefined;
}) {
  const record = useRecord({ path: { record_id: parentId } }, { enabled: !onPage });
  const found = onPage ?? record.data;
  return (
    <Link
      to={`/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(parentId)}`}
      className="rounded-sm text-text-link underline"
    >
      {found ? `${found.no ?? ''} ${found.title ?? ''}`.trim() : parentId.slice(0, 8)}
    </Link>
  );
}

/** 상위 요구로 거르기 — 번호 · 이름으로 찾아 하나를 고른다 */
function ParentFilter({
  projectId,
  value,
  onChange,
}: {
  projectId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const found = useQ(
    'Q-0023-08',
    {
      path: { project_id: projectId },
      query: { ...(keyword.trim() ? { q: keyword.trim() } : {}), page: 1, size: 25 },
    },
    { retry: false },
  );
  const picked = useRecord({ path: { record_id: value } }, { enabled: !!value });
  const choices = found.data?.items ?? [];
  return (
    <div className="flex flex-wrap items-end gap-2" role="group" aria-label="상위 요구로 거르기">
      <TextField
        label="상위 요구 찾기"
        optional
        type="search"
        maxLength={200}
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
      />
      <SelectField label="상위 요구" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">전부</option>
        {value && !choices.some((row) => row.id === value) ? (
          <option value={value}>
            {picked.data ? `${picked.data.no} ${picked.data.title ?? ''}`.trim() : value}
          </option>
        ) : null}
        {choices.map((row) => (
          <option key={row.id} value={row.id}>
            {`${row.no} ${row.title ?? ''}`.trim()}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
