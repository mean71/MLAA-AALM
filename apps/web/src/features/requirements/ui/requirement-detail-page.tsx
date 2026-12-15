import { useRequirementRefresh } from '../api/refresh';
import { useAreas } from '../api/areas';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';

import { approveWithPasskey } from '../../foundation/auth';
import { TraceLinksPanel } from '../../trace';
import { RecordHistoryPanel } from '../../overview';
import { proposeChange, useRechecks, useResubmitValues } from '../../change';
import { applyFormErrors } from '../../../shared/api/form-errors';
import { useRecord } from '../../../shared/api/use-record';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { formatWhen } from '../../../shared/lib/when';
import { Button, IconButton } from '../../../shared/ui/base/button';
import { Checkbox, SelectField, TextField, TextareaField } from '../../../shared/ui/base/field';
import { Icon } from '../../../shared/ui/icon/icon';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState, NotFoundState } from '../../../shared/ui/state/state-panel';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';
import {
  fieldValuesOf,
  isApprovedState,
  lineOrderChoices,
  orderText,
  newCriteriaLine,
  PRIORITY_EMPTY,
  type Priority,
  PRIORITY_ORDER,
  readFieldValues,
  REQUIREMENT_STATE_TONE,
  requirementPriority,
  requirementState,
  toFieldValues,
  VERIFY_METHODS,
  type CriteriaLine,
} from '../model/requirements';
import { saveRequirementVersion } from '../api/requirements';
import { AssignmentField } from './assignment-field';
import { RequirementEditor } from './requirement-editor';
import { RequirementFamily } from './requirement-family';
import { ApprovalRequestAction, requestedWhen } from './approval-request-action';
import { TrashConfirm, trashSummary } from './trash';
import { deleteRecords, restoreRecord, useTrashRefresh } from '../api/trash';
import { useQ } from '../../../shared/api/queries.generated';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { useApprovalRequests } from '../api/approval-requests';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import {
  APPROVE_ACTION,
  canDoIn,
  canWriteKind,
  useProjectPermissions,
} from '../../../shared/api/use-project-permissions';

import {
  RecordDetailFrame,
  RecordFields,
  RecordLinesTable,
  RecordSection,
} from '../../foundation/records';
import { CRITERIA_COLUMNS, REQUIREMENT_SCREEN, RULE_COLUMNS } from '../model/requirement-screen';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

type LineKind = '수용 기준' | '업무 규칙';

/** 더하는 중인 줄 — 저장하기 전이라 줄 ID도 번호도 없다(둘 다 서버가 매긴다) */
const NEW_LINE = { 'aci.text': '' } as CriteriaLine;

/** 고른 검증 방법이 같은가(차례 무관) */
/** 줄 편집에서 받는 값 — 중요도와 그 까닭은 수용 기준 줄에만 */
interface LineInput {
  text: string;
  verify: string[];
  order: number;
  importance?: string;
  importanceReason?: string;
}

/** 고른 중요도와 까닭을 얹은 줄 — 까닭을 비우면 칸을 뺀다. 고르지 않는 줄(업무 규칙)은 그대로 */
function withImportance(line: CriteriaLine, input: LineInput): CriteriaLine {
  if (!input.importance) return line;
  const next: CriteriaLine = { ...line, 'aci.moscow': input.importance as Priority };
  if (input.importanceReason) next['aci.moscow_reason'] = input.importanceReason;
  else delete next['aci.moscow_reason'];
  return next;
}

function sameMethods(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

const DETAIL_TABS = [
  { id: 'body', label: 'req.detail.body' },
  { id: 'criteria', label: 'req.detail.criteria' },
  { id: 'trace', label: 'req.detail.trace' },
  { id: 'history', label: 'req.detail.history' },
] as const;

/**
 * 요구사항 상세 — 본문 · 수용 기준 · 버전 이력.
 * 초안은 [편집]으로 고치고(새 버전이 된다), 승인된 요구는 고칠 수 없다(변경 요청으로).
 */
export function RequirementDetailPage({
  projectId,
  requirementId,
}: {
  projectId: string;
  requirementId: string;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useConditionParams();
  // 위쪽이 바뀌어 이 요구에서 다시 볼 것 — 열린 재확인 대상의 수(닫는 곳은 변경 관리)
  const rechecks = useRechecks(projectId, [{ target_id: requirementId }]);
  const tab = DETAIL_TABS.find((item) => item.id === search.get('tab'))?.id ?? 'body';
  const setTab = (value: (typeof DETAIL_TABS)[number]['id']) => {
    const next = new URLSearchParams(search);
    if (value === 'body') next.delete('tab');
    else next.set('tab', value);
    setSearch(next);
  };
  const refresh = useRequirementRefresh(projectId, requirementId);
  // 변경 요청 목록의 [변경 요청 올리기]에서 고른 기록은 올리기 패널이 열린 채로 온다
  const [editing, setEditing] = useState(search.get('propose') === '1');
  // 변경 관리의 [다시 올리기] — 낡은 요청이 바꾸려던 값을 채운 채 올리기 패널이 열린다
  const again = useResubmitValues(search.get('again'), requirementId);
  const areas = useAreas(projectId);
  // 줄 안 편집 — 더하는 중인 줄(구분)이나 고치는 줄(순번). 내용과 검증 방법을 줄 안에서 바로 적는다
  const [lineDraft, setLineDraft] = useState<{ add: LineKind } | { edit: number } | null>(null);
  const [lineVerify, setLineVerify] = useState<string[]>([]);
  // 줄의 우선순위(구현 차례)와 수용 기준 줄의 중요도 — 처음 값을 지어 넣지 않는다(고르지 않으면 저장하지 않는다)
  const [lineRelease, setLineRelease] = useState('');
  const [orderMissing, setOrderMissing] = useState(false);
  const [lineImportance, setLineImportance] = useState('');
  const [importanceMissing, setImportanceMissing] = useState(false);
  // 수용 기준 탭의 줄 거르기 — 화면 안에서만(조회를 다시 하지 않는다)
  const [methodFilter, setMethodFilter] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  // ?version=n — 지난 버전을 읽기 전용으로 본다(지금 버전과 같으면 지금 버전)
  const asked = Number(search.get('version')) || undefined;
  const latest = useRecord({ path: { record_id: requirementId } });
  const viewing = asked !== undefined && latest.data !== undefined && asked !== latest.data.version;
  const past = useRecord(
    { path: { record_id: requirementId }, query: { version: asked ?? 1 } },
    { enabled: viewing },
  );
  const record = viewing ? past : latest;
  const showVersion = (value: number | undefined) => {
    const next = new URLSearchParams(search);
    if (value === undefined) next.delete('version');
    else next.set('version', String(value));
    setSearch(next);
  };
  const lineForm = useForm<{ text: string; reason: string; importanceReason: string }>({
    defaultValues: { text: '', reason: '', importanceReason: '' },
  });
  const lineGuard = useEditGuard(lineDraft !== null && lineForm.formState.isDirty);
  // 빼려고 고른 줄 — 줄 아래에서 한 번 확인받고(창을 띄우지 않음) 빼거나 빼는 변경 요청을 올린다
  const [lineRemoving, setLineRemoving] = useState<number | null>(null);
  const [lineBusy, setLineBusy] = useState(false);
  const [lineFailure, setLineFailure] = useState<string | null>(null);
  const lineKey = useRef<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveNote, setApproveNote] = useState<{ ok: boolean; text: string } | null>(null);
  // 결재할 일에서 연 승인 — 그 요청을 도전값에 함께 묶는다
  const fromRequestId = search.get('approval_request');
  const requests = useApprovalRequests(projectId, 1, 100, !!fromRequestId);
  const fromRequest = requests.data?.items.find((item) => item.id === fromRequestId);
  // 올린 사람 이름은 결재 요청에서 열었을 때만 읽는다
  const people = useProjectPeople(fromRequestId ? projectId : undefined);
  const [newChild, setNewChild] = useState(false);
  // 휴지통으로 옮기기 — 창 없이 머리 아래에서 한 번 확인
  const [trashing, setTrashing] = useState(false);
  const [trashNote, setTrashNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const trashRefresh = useTrashRefresh(projectId);
  // 단추는 내 유효 권한으로 가린다 — 누른 뒤 거부되는 단추를 남기지 않는다(대상마다 달라지는 조건은 서버가 판정)
  const permissions = useProjectPermissions(projectId);
  const canWrite = canWriteKind(permissions.data, '요구');
  const canApprove = canDoIn(permissions.data, APPROVE_ACTION);
  // 머리 요약의 열린 변경 요청 수 — 이 요구를 대상으로 한 열린 요청
  const openChanges = useQ('Q-0023-07', {
    path: { project_id: projectId },
    query: { target_id: requirementId, status: '열림', page: 1, size: 25 },
  });
  // 범위에서 빼기 · 복원 — 승인본이면 상태만 바꾸는 변경 요청을 채운 패널, 아니면 그 자리에서
  const [preset, setPreset] = useState<{ values: Record<string, unknown>; note: string } | null>(
    null,
  );
  const [scoping, setScoping] = useState(false);
  const [scopeBusy, setScopeBusy] = useState(false);

  if (record.isError && !record.data) {
    if (record.error instanceof HttpError && problemShape(record.error) === 'not-found') {
      return <NotFoundState onHome={() => navigate('/')} />;
    }
    return (
      <ErrorState
        error={record.error}
        onRetry={() => void record.refetch()}
        retrying={record.isFetching}
      />
    );
  }
  if (!record.data) {
    return (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-3">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const data = record.data;
  const values = readFieldValues(fieldValuesOf(data));
  const lines: readonly CriteriaLine[] = values['aci_lines'] ?? [];
  const version = data.version;
  const approved = isApprovedState(data.state);
  const latestVersion = latest.data?.version ?? version;
  // 요청이 지금 보는 버전의 것일 때만 묶는다 — 지난 버전의 요청이면 바로 한 승인으로 다룬다
  const boundRequest =
    fromRequest && fromRequest.target_id === requirementId && fromRequest.target_version === version
      ? fromRequest
      : undefined;
  const reload = () => {
    void refresh();
  };

  // 승인 — 내가 본 버전을 도전값에 묶고, 패스키로 본인임을 다시 확인한다
  const onApprove = async () => {
    setApproving(true);
    setApproveNote(null);
    try {
      await approveWithPasskey({
        target_kind: '요구',
        target_id: requirementId,
        target_version: version,
        project_id: projectId,
        ...(boundRequest ? { approval_request_id: boundRequest.id } : {}),
      });
      setApproveNote({ ok: true, text: t('req.approve.done', { version }) });
      reload();
    } catch (error) {
      const shape = error instanceof HttpError ? problemShape(error) : null;
      setApproveNote({
        ok: false,
        text:
          shape === 'action-blocked'
            ? t('req.approve.forbidden')
            : shape === 'stale-version'
              ? t('req.approve.stale')
              : t('req.approve.failed'),
      });
    } finally {
      setApproving(false);
    }
  };

  /**
   * 줄 더하기 · 고치기 · 빼기 — 초안이면 새 버전으로 저장하고, 승인된 요구이면 승인본을 바꾸지 않고 그 줄만 바꾸는
   * 변경 요청을 올린 뒤 그 요청으로 간다(승인되기 전에는 승인본이 그대로다).
   */
  const submitLine = async (
    change:
      | ({ kind: 'add'; lineKind: LineKind } & LineInput)
      | ({ kind: 'edit'; index: number } & LineInput)
      | { kind: 'remove'; index: number },
    reason: string,
  ) => {
    const group = values['req.group'];
    const kind = values['req.class'];
    const status = values['req.status'];
    // 분류는 비어 있을 수 있다(미정)
    if (!approved && (!group || !status)) {
      setLineFailure(t('req.edit.failed'));
      return;
    }
    setLineBusy(true);
    setLineFailure(null);
    lineKey.current ??= crypto.randomUUID();
    // 새 줄에는 번호를 싣지 않는다 — 저장할 때(변경 요청이면 반영할 때) 서버가 매긴다
    const added: CriteriaLine | null =
      change.kind === 'add'
        ? withImportance(
            {
              ...newCriteriaLine(change.text),
              'aci.line_kind': change.lineKind,
              'aci.release': change.order,
              ...(change.verify.length ? { verify_methods: change.verify } : {}),
            },
            change,
          )
        : null;
    try {
      if (approved) {
        const target = change.kind === 'add' ? undefined : lines[change.index];
        // 줄 하나가 요청 하나 — 더하기는 새 줄 전체, 고치기는 바뀐 칸(내용 · 우선순위 · 중요도 · 까닭 · 검증 방법), 빼기는 그 줄 비움
        const changes =
          change.kind === 'add'
            ? [{ path: { array: 'aci_lines', client_line_key: 'n1' }, new_value: added }]
            : change.kind === 'remove'
              ? [{ path: { array: 'aci_lines', line_id: target?.line_id }, new_value: null }]
              : [
                  ...(change.text.trim() !== target?.['aci.text']
                    ? [
                        {
                          path: { field: 'aci.text', array: 'aci_lines', line_id: target?.line_id },
                          new_value: change.text.trim(),
                        },
                      ]
                    : []),
                  ...(change.order !== target?.['aci.release']
                    ? [
                        {
                          path: {
                            field: 'aci.release',
                            array: 'aci_lines',
                            line_id: target?.line_id,
                          },
                          new_value: change.order,
                        },
                      ]
                    : []),
                  ...(change.importance && change.importance !== target?.['aci.moscow']
                    ? [
                        {
                          path: {
                            field: 'aci.moscow',
                            array: 'aci_lines',
                            line_id: target?.line_id,
                          },
                          new_value: change.importance,
                        },
                      ]
                    : []),
                  ...(change.importance &&
                  change.importanceReason !== String(target?.['aci.moscow_reason'] ?? '')
                    ? [
                        {
                          path: {
                            field: 'aci.moscow_reason',
                            array: 'aci_lines',
                            line_id: target?.line_id,
                          },
                          new_value: change.importanceReason || null,
                        },
                      ]
                    : []),
                  ...(!sameMethods(change.verify, target?.verify_methods ?? [])
                    ? [
                        {
                          path: {
                            field: 'verify_methods',
                            array: 'aci_lines',
                            line_id: target?.line_id,
                          },
                          new_value: change.verify,
                        },
                      ]
                    : []),
                ];
        if (!changes.length) {
          setLineFailure(t('req.propose.nothing'));
          return;
        }
        const created = await proposeChange(
          projectId,
          { target_id: requirementId, seen_ver: version, changes },
          reason,
          lineKey.current,
        );
        lineKey.current = null;
        // 올리기가 됐으니 적던 줄은 더 지킬 것이 없다 — 올린 변경 요청으로 묻지 않고 간다
        lineGuard.release();
        void navigate(`/projects/${projectId}/changes/${created}`);
        return;
      }
      const nextLines =
        change.kind === 'add'
          ? [...lines, added!]
          : change.kind === 'edit'
            ? lines.map((line, index) =>
                index === change.index
                  ? withImportance(
                      {
                        ...line,
                        'aci.text': change.text.trim(),
                        'aci.release': change.order,
                        verify_methods: change.verify,
                      },
                      change,
                    )
                  : line,
              )
            : lines.filter((_, index) => index !== change.index);
      await saveRequirementVersion(
        requirementId,
        version,
        data.title ?? '',
        {
          ...toFieldValues(
            {
              title: data.title ?? '',
              kind: kind ?? '',
              areaId: group!,
              status: status!,
              solution: values['req.solution'] ?? '',
              memo: values['req.memo'] ?? '',
            },
            values,
          ),
          aci_lines: nextLines,
        },
        lineKey.current,
      );
      lineKey.current = null;
      lineForm.reset();
      setLineDraft(null);
      setLineRemoving(null);
      reload();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) {
        lineKey.current = null;
      }
      if (change.kind !== 'remove') {
        applyFormErrors(error, lineForm.setError, {
          ['/field_values/aci_lines/' +
          (change.kind === 'edit' ? change.index : lines.length) +
          '/aci.text']: 'text',
        });
      }
      setLineFailure(
        error instanceof HttpError && problemShape(error) === 'stale-version'
          ? t('req.edit.stale')
          : t(approved ? 'req.propose.failed' : 'req.edit.failed'),
      );
    } finally {
      setLineBusy(false);
    }
  };
  const onSaveLine = lineForm.handleSubmit(({ text, reason, importanceReason }) => {
    if (!lineDraft) return undefined;
    const lineKind = 'add' in lineDraft ? lineDraft.add : lines[lineDraft.edit]?.['aci.line_kind'];
    // 중요도는 수용 기준 줄에만 — 업무 규칙 줄은 가진 값을 그대로 둔다
    const criteria = lineKind === '수용 기준';
    const missingImportance = criteria && !lineImportance;
    setOrderMissing(!lineRelease);
    setImportanceMissing(missingImportance);
    if (!lineRelease || missingImportance) return undefined;
    const input: LineInput = {
      text,
      verify: lineVerify,
      order: Number(lineRelease),
      ...(criteria
        ? { importance: lineImportance, importanceReason: importanceReason.trim() }
        : {}),
    };
    return submitLine(
      'add' in lineDraft
        ? { kind: 'add', lineKind: lineDraft.add, ...input }
        : { kind: 'edit', index: lineDraft.edit, ...input },
      reason,
    );
  });
  const startLine = (draft: { add: LineKind } | { edit: number }) => {
    const line = 'edit' in draft ? lines[draft.edit] : undefined;
    setLineRemoving(null);
    setLineFailure(null);
    lineKey.current = null;
    lineForm.reset({
      text: line?.['aci.text'] ?? '',
      reason: '',
      importanceReason: String(line?.['aci.moscow_reason'] ?? ''),
    });
    setLineVerify([...(line?.verify_methods ?? [])]);
    setLineRelease(String(line?.['aci.release'] ?? ''));
    setOrderMissing(false);
    setLineImportance(String(line?.['aci.moscow'] ?? ''));
    setImportanceMissing(false);
    setLineDraft(draft);
  };
  const cancelLine = () => {
    setLineDraft(null);
    setLineFailure(null);
    lineKey.current = null;
    lineForm.reset();
  };
  const lineWriting = !viewing && canWrite && !data.trashed_at;
  const trashed = !!data.trashed_at;
  const onRestore = async () => {
    setRestoring(true);
    setTrashNote(null);
    try {
      await restoreRecord(requirementId, version);
      await trashRefresh();
      setTrashNote({ ok: true, text: t('trash.restored') });
      reload();
    } catch (error) {
      setTrashNote({
        ok: false,
        text: error instanceof HttpError && error.detail ? error.detail : t('trash.restore.failed'),
      });
    } finally {
      setRestoring(false);
    }
  };
  const status = values['req.status'];
  const everApproved = data.approved_version != null;
  const reqState = requirementState(data);
  // 승인된 적 있는 초안 — 같은 휴지통 연산이 상태 폐기의 새 버전을 쌓는다(요구는 휴지통으로 가지 않는다)
  const onScopeOut = async () => {
    setScopeBusy(true);
    setTrashNote(null);
    const [result] = await deleteRecords([{ id: requirementId, version }]);
    setScopeBusy(false);
    setScoping(false);
    setTrashNote(
      result?.ok
        ? { ok: true, text: '범위에서 뺐습니다 — 상태가 폐기인 새 버전입니다. 복원으로 되돌립니다' }
        : { ok: false, text: result?.reason ?? '범위에서 빼지 못했습니다' },
    );
    await trashRefresh();
    reload();
  };
  const openPreset = (values: Record<string, unknown>, note: string) => {
    setNewChild(false);
    setPreset({ values, note });
    setEditing(true);
  };
  const scopeAction =
    !canWrite || viewing ? null : status === '폐기' ? (
      <Button
        data-design-id="PG-REQ-03:b-rest"
        busy={restoring}
        onClick={() =>
          approved
            ? openPreset(
                { 'req.status': '후보' },
                '범위에 되돌리는 변경 요청입니다 — 상태를 폐기 앞으로 고쳐 올리고, 승인되면 반영됩니다',
              )
            : void onRestore()
        }
      >
        {t('trash.restore')}
      </Button>
    ) : everApproved ? (
      <Button
        data-design-id="PG-REQ-03:b-arch"
        disabled={scoping}
        onClick={() =>
          approved
            ? openPreset(
                { 'req.status': '폐기' },
                '범위에서 빼는 변경 요청입니다 — 상태를 폐기로 바꾸고, 승인되면 반영됩니다',
              )
            : (setTrashNote(null), setScoping(true))
        }
      >
        범위에서 빼기
      </Button>
    ) : (
      <Button
        data-design-id="PG-REQ-03:b-discard"
        variant="danger"
        disabled={trashing}
        onClick={() => {
          setTrashNote(null);
          setTrashing(true);
        }}
      >
        초안 버리기
      </Button>
    );
  const newChildAction =
    canWrite && !viewing ? (
      <Button
        data-design-id="PG-REQ-03:b-child"
        onClick={() => {
          setEditing(false);
          setNewChild(true);
        }}
      >
        {t('req.family.newChild')}
      </Button>
    ) : null;
  const criteriaLines = lines.filter((line) => line['aci.line_kind'] === '수용 기준');
  const noMethod = criteriaLines.filter((line) => !line.verify_methods?.length).length;
  const areaTitle =
    areas.data?.find((area) => area.id === values['req.group'])?.title ?? values['req.group'];

  return (
    <RecordDetailFrame
      screenId="PG-REQ-03"
      back={{
        to: `/projects/${encodeURIComponent(projectId)}/requirements`,
        label: t('page.requirements.title'),
        designId: 'PG-REQ-03:parent',
      }}
      titleDesignId="PG-REQ-03:title"
      title={`${data.no ?? ''} ${data.title ?? ''}`.trim()}
      titleBadge={
        <span className="inline-flex items-center gap-1">
          <span data-design-id="PG-REQ-03:kindb">
            <StatusBadge tone="neutral">{values['req.class'] ?? '분류 미정'}</StatusBadge>
          </span>
          <span data-design-id="PG-REQ-03:status">
            <StatusBadge tone={REQUIREMENT_STATE_TONE[reqState]}>{reqState}</StatusBadge>
          </span>
        </span>
      }
      actions={
        // 좁은 폭에서 단추가 화면 밖으로 밀리지 않게 줄을 바꾼다
        <span className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          {trashed ? (
            canWrite ? (
              <Button variant="primary" busy={restoring} onClick={() => void onRestore()}>
                {t('trash.restore')}
              </Button>
            ) : null
          ) : viewing ? (
            <>
              <span className="text-md text-text-muted">
                {t('req.detail.pastNote', { version })}
              </span>
              <Button variant="primary" onClick={() => showVersion(undefined)}>
                {t('req.detail.toLatest')}
              </Button>
            </>
          ) : approved ? (
            <>
              {canWrite ? (
                <Button
                  data-design-id="PG-REQ-03:b-cr"
                  variant="primary"
                  onClick={() => {
                    setNewChild(false);
                    setPreset(null);
                    setEditing(true);
                  }}
                >
                  {t('req.propose')}
                </Button>
              ) : null}
              {newChildAction}
              {scopeAction}
            </>
          ) : (
            <>
              <ApprovalRequestAction
                projectId={projectId}
                recordId={requirementId}
                kind="요구"
                version={version}
                approved={approved}
              />
              {canWrite ? (
                <Button
                  data-design-id="PG-REQ-03:b-edit"
                  onClick={() => {
                    setNewChild(false);
                    setPreset(null);
                    setEditing(true);
                  }}
                >
                  {t('req.detail.edit')}
                </Button>
              ) : null}
              {newChildAction}
              {scopeAction}
              {canApprove ? (
                <Button
                  data-design-id="PG-REQ-03:b-ok"
                  variant="primary"
                  busy={approving}
                  busyLabel={t('req.approve.busy')}
                  onClick={() => void onApprove()}
                >
                  {t('req.approve')}
                </Button>
              ) : null}
            </>
          )}
        </span>
      }
      notices={
        <>
          {!trashed && !viewing && (approved || (!canApprove && permissions.data)) ? (
            <p className="mb-2 text-md text-text-muted">
              {approved ? (
                t('req.detail.approvedNote')
              ) : (
                <span data-field-id="approve-why" data-design-id="PG-REQ-03:d-approve-why">
                  {t('req.approve.noRole')}
                </span>
              )}
            </p>
          ) : null}
          {!trashed ? (
            <dl
              aria-label="요약"
              className="mb-3 grid grid-cols-2 gap-x-6 gap-y-2 rounded-card border border-surface-border bg-surface-raised px-4 py-3 text-md tablet:grid-cols-[repeat(5,max-content)]"
            >
              <div data-design-id="PG-REQ-03:doc">
                <dt className="text-text-muted">기능 영역</dt>
                <dd className="font-semibold text-text-strong">{areaTitle ?? '미정'}</dd>
              </div>
              {!viewing ? (
                <div data-design-id="PG-REQ-03:owner" className="self-center">
                  {/* 담당 칸 부품이 「담당:」 이름을 스스로 보인다 */}
                  <dd className="text-text-strong">
                    <AssignmentField projectId={projectId} recordId={requirementId} />
                  </dd>
                </div>
              ) : null}
              <div data-design-id="PG-REQ-03:n-ac">
                <dt className="text-text-muted">수용 기준 요약</dt>
                <dd className="font-semibold text-text-strong">
                  {criteriaLines.length} · 검증 방법 없음 {noMethod}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">열린 변경 요청</dt>
                <dd>
                  <Link
                    data-design-id="PG-REQ-03:n-cr"
                    to={`/projects/${encodeURIComponent(projectId)}/changes?target_id=${encodeURIComponent(requirementId)}`}
                    className="font-semibold text-text-link underline"
                    aria-label={`열린 변경 요청 ${openChanges.data?.total ?? '…'}`}
                  >
                    {openChanges.data?.total ?? '…'}
                  </Link>
                </dd>
              </div>
              {rechecks.open !== undefined ? (
                <div>
                  <dt className="text-text-muted">열린 재확인</dt>
                  <dd>
                    {/* 누르면 변경 관리의 재확인 대상을 이 요구로 거른 채 연다 — 닫는 곳은 거기다 */}
                    <Link
                      data-design-id="PG-REQ-03:n-re"
                      to={`/projects/${encodeURIComponent(projectId)}/rechecks?target_id=${encodeURIComponent(requirementId)}`}
                      aria-label={t('req.detail.openRechecks', { n: rechecks.open })}
                      className={
                        'font-semibold underline ' +
                        (rechecks.open > 0 ? 'text-tone-warning-fg' : 'text-text-link')
                      }
                    >
                      {rechecks.open}
                    </Link>
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          {scoping ? (
            <div
              role="group"
              aria-label="범위에서 빼기 확인"
              className="mb-3 flex flex-col gap-2 rounded-card border border-tone-warning-border bg-tone-warning-bg p-3"
            >
              <p className="text-md text-text-strong">
                이 요구를 범위에서 뺍니다 — 상태가 폐기인 새 버전이 쌓이고, 복원으로 되돌릴 수
                있습니다
              </p>
              <div className="flex gap-2">
                <Button busy={scopeBusy} onClick={() => void onScopeOut()}>
                  범위에서 빼기
                </Button>
                <Button disabled={scopeBusy} onClick={() => setScoping(false)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : null}
          {trashed ? (
            <p
              role="note"
              className="mb-3 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-3 text-md text-tone-warning-fg"
            >
              {t('trash.detail.note', { when: formatWhen(data.trashed_at) })}
            </p>
          ) : null}
          {trashNote ? (
            <p
              role={trashNote.ok ? 'status' : 'alert'}
              className={'mb-3 ' + (trashNote.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
            >
              {trashNote.text}
            </p>
          ) : null}
          {trashing && !trashed ? (
            <div className="mb-3">
              <TrashConfirm
                projectId={projectId}
                targets={[{ id: requirementId, no: data.no, title: data.title ?? '', version }]}
                onCancel={() => setTrashing(false)}
                onDone={(results) => {
                  setTrashing(false);
                  const summary = trashSummary(results);
                  setTrashNote(
                    summary.failed
                      ? { ok: false, text: summary.failed }
                      : { ok: true, text: summary.done ?? '' },
                  );
                  reload();
                }}
              />
            </div>
          ) : null}
          {fromRequest && !viewing ? (
            <p
              role="status"
              className="mb-2 text-md text-text-muted"
              data-field-id="from-request"
              data-design-id="PG-REQ-03:d-from-req"
            >
              {boundRequest
                ? t('req.approve.fromRequest', {
                    who: personLabel(people, fromRequest.requester_id),
                    when: requestedWhen(fromRequest.at),
                    version: fromRequest.target_version,
                  })
                : t('req.approve.requestStale')}
            </p>
          ) : null}
          {approveNote ? (
            <p
              role={approveNote.ok ? 'status' : 'alert'}
              className={approveNote.ok ? 'mb-2 text-tone-success-fg' : 'mb-2 text-tone-danger-fg'}
            >
              {approveNote.text}
            </p>
          ) : null}
        </>
      }
      meta={{
        state: data.state,
        version,
        latestVersion,
        onVersion: showVersion,
        versionDesignId: 'PG-REQ-03:ver',
        approvedVersion: data.approved_version,
        at: data.record_version_at,
      }}
      tabs={{
        designId: 'PG-REQ-03:tabs',
        label: t('req.detail.tabs'),
        items: DETAIL_TABS.map((item) => ({
          id: item.id,
          label: t(item.label),
          count: item.id === 'criteria' ? lines.length : undefined,
        })),
        value: tab,
        onChange: setTab,
      }}
      side={
        <>
          {newChild && !editing && !viewing && canWrite ? (
            <RequirementEditor
              projectId={projectId}
              editing={null}
              initialAreaId={values['req.group'] ?? ''}
              parent={{
                id: requirementId,
                no: data.no ?? '',
                title: data.title ?? '',
                version,
              }}
              onClose={() => setNewChild(false)}
              onSaved={(childId) => {
                setNewChild(false);
                reload();
                void navigate(
                  `/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(childId)}`,
                );
              }}
            />
          ) : null}
          {editing && !viewing && canWrite && !again.loading ? (
            <RequirementEditor
              key={preset ? 'preset' + preset.note : again.value ? 'again' : 'plain'}
              projectId={projectId}
              propose={approved}
              proposal={
                approved && preset
                  ? preset
                  : approved && again.value
                    ? {
                        values: again.value.values,
                        note: again.value.skipped
                          ? t('req.again.noteSkipped', { n: again.value.skipped })
                          : t('req.again.note'),
                      }
                    : approved && again.failed
                      ? { values: {}, note: t('req.again.failed') }
                      : undefined
              }
              editing={{
                id: requirementId,
                no: data.no ?? '',
                version,
                title: data.title ?? '',
                fieldValues: values,
                gitLink: data.git_link,
                description: data.description,
              }}
              onClose={() => {
                setEditing(false);
                setPreset(null);
              }}
              onSaved={(savedId) => {
                setEditing(false);
                setPreset(null);
                if (approved) {
                  // 올린 변경 요청의 상세로 — 거기서 견주어 보고 승인한다
                  void navigate(`/projects/${projectId}/changes/${savedId}`);
                } else {
                  reload();
                }
              }}
            />
          ) : null}
        </>
      }
    >
      {tab === 'body' ? (
        // 넓으면 두 단(본문 | 상위 · 하위 카드), 좁으면 카드가 본문 아래로
        <div className="@container">
          <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <RecordSection title={t('req.detail.spec')}>
              <RecordFields
                screen={REQUIREMENT_SCREEN}
                values={values}
                description={data.description}
                display={(key) =>
                  key === 'req.class'
                    ? (values['req.class'] ?? '미정 — 분류를 아직 정하지 않은 요구')
                    : key === 'req.group'
                      ? (areas.data?.find((area) => area.id === values['req.group'])?.title ??
                        values['req.group'] ??
                        '미정')
                      : key === 'req.moscow'
                        ? (requirementPriority(lines) ?? PRIORITY_EMPTY)
                        : undefined
                }
              />
              {data.git_link && /^https?:\/\//i.test(data.git_link) ? (
                <a
                  data-design-id="PG-REQ-03:git"
                  href={data.git_link}
                  className="mt-3 inline-block rounded-sm text-text-link underline"
                  rel="noreferrer"
                  target="_blank"
                >
                  바깥 링크
                </a>
              ) : null}
            </RecordSection>
            <RequirementFamily
              key={requirementId}
              projectId={projectId}
              recordId={requirementId}
              everApproved={data.approved_version != null}
            />
          </div>
        </div>
      ) : null}
      {tab === 'criteria' ? (
        <RecordSection title={t('req.detail.criteria')}>
          <p className="mb-2 text-md text-text-muted" data-design-id="PG-REQ-03:help">
            수용 기준은 이 요구가 끝났는지 가르는 조건이고 검증 방법으로 확인합니다. 업무 규칙은 늘
            지켜야 하는 규칙이라 검증 방법을 두지 않습니다. 한 줄에 조건 하나를 적습니다.
          </p>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <SelectField
              data-design-id="PG-REQ-03:q"
              label="검증 방법"
              value={methodFilter}
              onChange={(event) => setMethodFilter(event.target.value)}
            >
              <option value="">전부</option>
              {VERIFY_METHODS.map((method) => (
                <option key={method}>{method}</option>
              ))}
            </SelectField>
            <Checkbox
              data-design-id="PG-REQ-03:only"
              label="검증 방법이 없는 줄만"
              checked={onlyMissing}
              onChange={(event) => setOnlyMissing(event.target.checked)}
            />
          </div>
          <p className="mb-3 text-md text-text-muted" data-design-id="PG-REQ-03:n-lines">
            {t('req.line.count', {
              criteria: lines.filter((line) => line['aci.line_kind'] === '수용 기준').length,
              rules: lines.filter((line) => line['aci.line_kind'] === '업무 규칙').length,
            })}
          </p>
          <form noValidate onSubmit={(event) => void onSaveLine(event)}>
            {(['수용 기준', '업무 규칙'] as const).map((kind) => {
              const adding = lineDraft !== null && 'add' in lineDraft && lineDraft.add === kind;
              const numberOf = (line: CriteriaLine) => line['aci.line_no'] ?? '';
              return (
                <div
                  key={kind}
                  className="mb-4"
                  data-design-id={kind === '수용 기준' ? 'PG-REQ-03:t-ac' : 'PG-REQ-03:t-rule'}
                >
                  <h3 className="mb-2 font-semibold text-text-strong">{kind}</h3>
                  <RecordLinesTable
                    label={kind}
                    columns={kind === '수용 기준' ? CRITERIA_COLUMNS : RULE_COLUMNS}
                    lines={[
                      ...lines.filter(
                        (line) =>
                          line['aci.line_kind'] === kind &&
                          (kind !== '수용 기준' ||
                            ((!methodFilter ||
                              (line.verify_methods ?? []).some((m) => m === methodFilter)) &&
                              (!onlyMissing || !line.verify_methods?.length))),
                      ),
                      ...(adding ? [NEW_LINE] : []),
                    ]}
                    emptyText={t(
                      kind === '수용 기준' ? 'req.line.empty.criteria' : 'req.line.empty.rule',
                    )}
                    editing={
                      lineWriting && lineDraft
                        ? {
                            active: (row) =>
                              row === NEW_LINE ||
                              ('edit' in lineDraft && lines[lineDraft.edit] === row),
                            cell: (key, row) => {
                              const line = row as CriteriaLine;
                              const fresh = row === NEW_LINE;
                              if (key === 'aci.line_no') {
                                return fresh ? (
                                  <span className="text-md text-text-muted">
                                    {t('req.line.number.pending')}
                                  </span>
                                ) : undefined;
                              }
                              if (key === 'aci.text') {
                                return (
                                  <div className="flex min-w-48 flex-col gap-2">
                                    <TextareaField
                                      label={
                                        fresh
                                          ? kind === '수용 기준'
                                            ? t('req.criteria.new')
                                            : t('req.line.new.rule')
                                          : t('req.line.text.of', { kind, no: numberOf(line) })
                                      }
                                      rows={2}
                                      autoComplete="off"
                                      error={lineForm.formState.errors.text?.message}
                                      {...lineForm.register('text', {
                                        validate: (value) =>
                                          value.trim().length > 0 ||
                                          t(
                                            kind === '수용 기준'
                                              ? 'req.criteria.required'
                                              : 'req.line.required.rule',
                                          ),
                                      })}
                                    />
                                    {approved ? (
                                      <>
                                        <TextField
                                          label={t('req.propose.reason')}
                                          optional
                                          autoComplete="off"
                                          {...lineForm.register('reason')}
                                        />
                                        <p className="text-md text-text-muted">
                                          {t('req.line.approved.note')}
                                        </p>
                                      </>
                                    ) : null}
                                    {lineFailure ? (
                                      <p role="alert" className="text-tone-danger-fg">
                                        {lineFailure}
                                      </p>
                                    ) : null}
                                  </div>
                                );
                              }
                              if (key === 'aci.release') {
                                const current = fresh ? undefined : line['aci.release'];
                                return (
                                  <div className="flex flex-col gap-2">
                                    <SelectField
                                      label={
                                        fresh
                                          ? t('req.line.release')
                                          : t('req.line.release.of', { kind, no: numberOf(line) })
                                      }
                                      value={lineRelease}
                                      onChange={(event) => {
                                        setLineRelease(event.target.value);
                                        setOrderMissing(false);
                                      }}
                                    >
                                      <option value="">{t('req.line.pick')}</option>
                                      {lineOrderChoices(current).map((value) => (
                                        <option key={value} value={value}>
                                          {orderText(value)}
                                        </option>
                                      ))}
                                    </SelectField>
                                    {orderMissing ? (
                                      <p role="alert" className="text-tone-danger-fg">
                                        {t('req.line.release.required')}
                                      </p>
                                    ) : null}
                                  </div>
                                );
                              }
                              if (key === 'aci.moscow') {
                                return (
                                  <div className="flex flex-col gap-2">
                                    <SelectField
                                      label={
                                        fresh
                                          ? t('req.line.moscow')
                                          : t('req.line.moscow.of', { kind, no: numberOf(line) })
                                      }
                                      value={lineImportance}
                                      onChange={(event) => {
                                        setLineImportance(event.target.value);
                                        setImportanceMissing(false);
                                      }}
                                    >
                                      <option value="">{t('req.line.pick')}</option>
                                      {PRIORITY_ORDER.map((value) => (
                                        <option key={value}>{value}</option>
                                      ))}
                                    </SelectField>
                                    {importanceMissing ? (
                                      <p role="alert" className="text-tone-danger-fg">
                                        {t('req.line.moscow.required')}
                                      </p>
                                    ) : null}
                                    <TextField
                                      label={t('req.line.moscow.reason')}
                                      optional
                                      autoComplete="off"
                                      {...lineForm.register('importanceReason')}
                                    />
                                  </div>
                                );
                              }
                              if (key === 'verify_methods') {
                                return (
                                  <fieldset
                                    className="flex flex-col gap-1"
                                    aria-label={
                                      fresh
                                        ? t('req.line.verify')
                                        : t('req.line.verify.of', { kind, no: numberOf(line) })
                                    }
                                  >
                                    {VERIFY_METHODS.map((method) => (
                                      <Checkbox
                                        key={method}
                                        label={method}
                                        checked={lineVerify.includes(method)}
                                        onChange={() =>
                                          setLineVerify((old) =>
                                            old.includes(method)
                                              ? old.filter((item) => item !== method)
                                              : [...old, method],
                                          )
                                        }
                                      />
                                    ))}
                                  </fieldset>
                                );
                              }
                              return undefined;
                            },
                          }
                        : undefined
                    }
                    extra={
                      lineWriting
                        ? [
                            {
                              key: 'actions',
                              header: t('req.line.actions'),
                              cell: (row) => {
                                const line = row as CriteriaLine;
                                const fresh = row === NEW_LINE;
                                const editingThis =
                                  fresh ||
                                  (lineDraft !== null &&
                                    'edit' in lineDraft &&
                                    lines[lineDraft.edit] === row);
                                if (editingThis) {
                                  // 편집 상태의 줄 — 줄 끝에 저장 · 취소(승인된 요구는 변경 요청으로 올리기)
                                  return (
                                    <span className="flex flex-wrap gap-1">
                                      <Button
                                        type="submit"
                                        variant="primary"
                                        busy={lineBusy}
                                        busyLabel={t('req.edit.busy')}
                                        aria-label={
                                          approved
                                            ? undefined
                                            : fresh
                                              ? t('req.line.save.new', { kind })
                                              : t('req.line.save.of', { kind, no: numberOf(line) })
                                        }
                                      >
                                        {approved ? t('req.propose') : t('req.edit.save')}
                                      </Button>
                                      <Button disabled={lineBusy} onClick={cancelLine}>
                                        {t('common.cancel')}
                                      </Button>
                                    </span>
                                  );
                                }
                                return (
                                  <span className="flex gap-1">
                                    <IconButton
                                      label={t('req.line.edit.of', { kind, no: numberOf(line) })}
                                      onClick={() => startLine({ edit: lines.indexOf(line) })}
                                    >
                                      <Icon name="pen" size="sm" />
                                    </IconButton>
                                    <IconButton
                                      label={t('req.line.remove.of', { kind, no: numberOf(line) })}
                                      onClick={() => {
                                        cancelLine();
                                        setLineRemoving(lines.indexOf(line));
                                      }}
                                    >
                                      <Icon name="trash" size="sm" />
                                    </IconButton>
                                  </span>
                                );
                              },
                            },
                          ]
                        : undefined
                    }
                  />
                </div>
              );
            })}
          </form>
          {lineWriting && lineRemoving !== null && lines[lineRemoving] ? (
            <div
              role="group"
              aria-label={t('req.line.remove.confirm')}
              className="mt-3 flex flex-col gap-2 rounded-card border border-tone-warning-border bg-tone-warning-bg p-3"
            >
              <p className="text-md text-text-strong">
                {t(approved ? 'req.line.remove.approved' : 'req.line.remove.draft', {
                  kind: lines[lineRemoving]['aci.line_kind'],
                  no: lines[lineRemoving]['aci.line_no'] ?? '',
                })}
              </p>
              <p className="text-md text-text-muted">{lines[lineRemoving]['aci.text']}</p>
              {approved ? (
                <TextField
                  label={t('req.propose.reason')}
                  optional
                  autoComplete="off"
                  {...lineForm.register('reason')}
                />
              ) : null}
              {lineFailure ? (
                <p role="alert" className="text-tone-danger-fg">
                  {lineFailure}
                </p>
              ) : null}
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  busy={lineBusy}
                  busyLabel={t('req.edit.busy')}
                  onClick={() =>
                    void submitLine(
                      { kind: 'remove', index: lineRemoving },
                      lineForm.getValues('reason'),
                    )
                  }
                >
                  {t(approved ? 'req.line.remove.propose' : 'req.line.remove.save')}
                </Button>
                <Button disabled={lineBusy} onClick={() => setLineRemoving(null)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : null}
          {!lineWriting || lineRemoving !== null ? null : (
            <div className="mt-3 flex gap-2">
              <Button
                data-design-id="PG-REQ-03:b-add"
                disabled={lineBusy}
                onClick={() => startLine({ add: '수용 기준' })}
              >
                {t('req.line.add.criteria')}
              </Button>
              <Button
                data-design-id="PG-REQ-03:b-addrule"
                disabled={lineBusy}
                onClick={() => startLine({ add: '업무 규칙' })}
              >
                {t('req.line.add.rule')}
              </Button>
            </div>
          )}
        </RecordSection>
      ) : null}
      {tab === 'history' ? (
        <RecordHistoryPanel
          canWrite={canWrite}
          projectId={projectId}
          key={requirementId}
          recordId={requirementId}
          kind="요구"
        />
      ) : null}
      {tab === 'trace' ? (
        <TraceLinksPanel key={requirementId} projectId={projectId} recordId={requirementId} />
      ) : null}
    </RecordDetailFrame>
  );
}
