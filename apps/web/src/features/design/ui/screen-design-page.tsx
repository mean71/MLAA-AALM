import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import {
  APPROVE_ACTION,
  canDoIn,
  canWriteKind,
  useProjectPermissions,
} from '../../../shared/api/use-project-permissions';
import { t } from '../../../shared/i18n/t';
import { useRecord } from '../../../shared/api/use-record';
import { useTheme } from '../../../shared/theme/use-theme';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';
import { ErrorState, StatePanel } from '../../../shared/ui/state/state-panel';
import { approveWithPasskey } from '../../foundation/auth';
import { TrashConfirm, trashSummary, useRecordWriteRefresh } from '../../foundation/records';
import { linesOf, valuesOf } from '../../foundation/records';
import { RecordHistoryPanel } from '../../overview';
import { TraceLinksPanel } from '../../trace';
import { needsRequest, writeDesign, type WriteOutcome } from '../api/screen-writes';
import { useDrawingModel, useScreenDesignRecord } from '../api/screens';
import type { DrawingModel } from '../drawing/model/drawing';
import { ScreenDrawing } from '../drawing/ui/screen-drawing';
import { dropItem, itemDependents } from '../model/screen-write';
import { componentRows, itemValue, screenName, stateTone } from '../model/screens';
import { DeleteConfirm, RowActions } from './line-actions';
import { ScreenDesignTables } from './screen-design-tables';
import { LinePanel, ScreenHeadPanel, type LineTarget } from './screen-panels';

type Panel = LineTarget | { kind: 'screen' };

const TABS = [
  { id: 'body', label: '본문' },
  { id: 'trace', label: '추적 링크' },
  { id: 'history', label: '이력' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const HISTORY_IDS = {
  kind: 'PG-DSN-12-T3:kind',
  open: 'PG-DSN-12-T3:t-open',
  stem: 'PG-DSN-12-T3:t-stem',
  compare: 'PG-DSN-12-T3:d-cmp',
  diff: 'PG-DSN-12-T3:n-diff',
  only: 'PG-DSN-12-T3:only',
  prev: 'PG-DSN-12-T3:b-prev',
  next: 'PG-DSN-12-T3:b-next',
  changes: 'PG-DSN-12-T3:t-cr',
  rechecks: 'PG-DSN-12-T3:t-rf',
  audit: 'PG-DSN-12-T3:t-aud',
  toAudit: 'PG-DSN-12-T3:b-aud',
} as const;

/**
 * 화면 상세 설계 — 머리(화면 번호와 이름 · 상태 · 작성 책임) · 본문 탭: 의도 · 자료에서 그린 화면 그림 · 구성요소 표 ·
 * 그 아래 동작 · 검증과 문구 · 상태 · 권한별 차이 표.
 * [편집]을 누르면 더하기 단추와 표의 줄 동작이 켜지고, 고치는 일은 옆 패널에서 한다.
 * 그림의 번호와 표의 줄은 서로 오간다: 표 줄에서 Enter(또는 누름)면 그림의 그 번호가 강조되고 Esc로 풀린다, 그림의 번호를 누르면 표의 그 줄로 간다.
 */
export function ScreenDesignPage({ projectId, screenId }: { projectId: string; screenId: string }) {
  const model = useDrawingModel(screenId);
  const list = `/projects/${projectId}/design/screens`;
  // 화면 설계서가 아직 없는 화면은 그림 자료가 없다 — 화면 기록을 읽어 빈 화면 설계로 연다.
  // 한 번 못 읽은 뒤 다시 읽는 동안에도 화면을 그대로 두려고 오류 수로 판단한다.
  const missed = !model.data && model.errorUpdateCount > 0;
  const record = useRecord({ path: { record_id: screenId } }, { enabled: missed, retry: false });
  const shown = model.data ?? (missed ? blankModel(record.data) : null);
  if (shown) {
    return (
      <ScreenDesignBody
        projectId={projectId}
        model={shown}
        list={list}
        reload={() => model.refetch()}
      />
    );
  }
  if (model.isPending || (missed && record.isPending)) {
    return (
      <p role="status" className="text-text-muted">
        화면 설계를 불러오는 중입니다
      </p>
    );
  }
  const missing = model.error instanceof HttpError && model.error.status === 404;
  return missing ? (
    <StatePanel
      title="없는 화면 설계"
      message={
        model.error instanceof HttpError && model.error.detail
          ? model.error.detail
          : '이 화면의 화면 설계를 찾을 수 없습니다'
      }
      actions={
        <Link className="text-text-link underline" to={list}>
          화면 목록으로
        </Link>
      }
    />
  ) : (
    <ErrorState
      error={model.error}
      onRetry={() => void model.refetch()}
      retrying={model.isFetching}
    />
  );
}

/** 화면 설계서가 없는 화면의 빈 그림 자료. 화면 기록이 아니거나 휴지통이면 null */
function blankModel(record: RecordView | undefined): DrawingModel | null {
  if (!record || record.kind !== '화면' || record.trashed_at) return null;
  const values = valuesOf(record);
  const text = (key: string) => (typeof values[key] === 'string' ? (values[key] as string) : '');
  return {
    head: {
      screen_record_id: record.id,
      design_record_id: '',
      no: record.no,
      title: record.title,
      ext_no: text('scr.ext_no'),
      page_kind: text('scr.page_kind'),
      purpose: text('scr.purpose'),
      done: text('scr.done'),
      parent: null,
      tabs: [],
    },
    areas: [],
    items: [],
    basis: { design_version: 0, state: record.state },
  };
}

function ScreenDesignBody({
  projectId,
  model,
  list,
  reload,
}: {
  projectId: string;
  model: DrawingModel;
  list: string;
  reload: () => Promise<unknown>;
}) {
  const { applied } = useTheme();
  const navigate = useNavigate();
  const made = (useLocation().state as { made?: boolean } | null)?.made === true;
  const permissions = useProjectPermissions(projectId);
  const canWrite = canWriteKind(permissions.data, '화면');
  const screenRecordId = model.head.screen_record_id;
  const designRecordId = model.head.design_record_id;
  const screenRecord = useRecord(
    { path: { record_id: screenRecordId } },
    { enabled: canWrite, retry: false },
  );
  const designRecord = useScreenDesignRecord(designRecordId);
  const refresh = useRecordWriteRefresh(projectId);
  const [editMode, setEditMode] = useState(made);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [trashing, setTrashing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string; request?: string } | null>(
    made ? { ok: true, text: '화면을 만들었습니다' } : null,
  );
  const editing = canWrite && editMode;
  const [settling, setSettling] = useState(false);
  // 설계서가 있으면 그 판을 읽은 뒤에 고친다. 저장 뒤 다시 읽는 동안에는 편집을 열지 않는다 —
  // 그 사이에 연 패널은 새 값이 오면 다시 만들어져 적던 것이 지워진다
  const ready = !settling && (!designRecordId || designRecord.data !== undefined);
  const design = designRecordId ? (designRecord.data as RecordView | undefined) : undefined;
  const screenView = screenRecord.data;
  // 승인 — 아직 승인되지 않은 화면 설계서(초안)를 승인본으로. 승인된 뒤의 고침은 변경 요청으로 올리고 그 승인은 변경 요청 상세에서
  const [approving, setApproving] = useState(false);
  const canApprove =
    !!design &&
    !design.trashed_at &&
    design.approved_version !== design.version &&
    canDoIn(permissions.data, APPROVE_ACTION);
  const approve = async () => {
    if (!design) return;
    setApproving(true);
    setNote(null);
    try {
      await approveWithPasskey({
        target_kind: '기록(종류 무관)',
        target_id: design.id,
        target_version: design.version,
        project_id: projectId,
      });
      setNote({ ok: true, text: `승인했습니다 — 버전 ${design.version}이 승인본입니다` });
      await refresh();
      await Promise.all([reload(), designRecord.refetch()]);
    } catch (error) {
      setNote({
        ok: false,
        text: error instanceof HttpError && error.detail ? error.detail : '승인하지 못했습니다',
      });
    } finally {
      setApproving(false);
    }
  };

  const done = async (outcome: WriteOutcome) => {
    setPanel(null);
    setRemoving(null);
    setNote(
      outcome.kind === 'saved'
        ? { ok: true, text: '저장했습니다' }
        : { ok: true, text: '변경 요청을 올렸습니다', request: outcome.changeRequestId },
    );
    setSettling(true);
    try {
      await refresh();
      await Promise.all([
        reload(),
        designRecordId ? designRecord.refetch() : undefined,
        canWrite ? screenRecord.refetch() : undefined,
      ]);
    } finally {
      setSettling(false);
    }
  };
  const removeItem = async (no: string) => {
    setBusy(true);
    try {
      await done(
        await writeDesign(
          projectId,
          { id: screenRecordId, title: model.head.title ?? '' },
          design,
          dropItem(valuesOf(design), no),
          { requestKey: crypto.randomUUID(), reason: '' },
        ),
      );
    } catch (error) {
      setRemoving(null);
      setNote({
        ok: false,
        text: error instanceof HttpError && error.detail ? error.detail : '지우지 못했습니다',
      });
      await designRecord.refetch();
    } finally {
      setBusy(false);
    }
  };
  const lineOf = (no: string) =>
    linesOf(valuesOf(design), 'sci_lines').find((l) => l['sci.no'] === no);
  const open = (target: Panel) => {
    setNote(null);
    setRemoving(null);
    setTrashing(false);
    setPanel(target);
  };
  const screen = { id: screenRecordId, title: model.head.title ?? '' };
  const removal = removing ? itemDependents(valuesOf(design), removing) : null;

  const [showNumbers, setShowNumbers] = useState(true);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [search, setSearch] = useConditionParams();
  const tab: Tab = TABS.find((item) => item.id === search.get('tab'))?.id ?? 'body';
  // 이력은 화면 설계서(본문 탭의 줄)를 먼저 보이고, 화면 머리(이름 · 의도)의 이력으로 바꿔 볼 수 있다
  const historyOf = search.get('of') === 'screen' || !designRecordId ? 'screen' : 'design';
  const param = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(search);
    for (const [name, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(name);
      else next.set(name, value);
    }
    setSearch(next, { replace: true });
  };
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const title = screenName(model.head);
  useEffect(() => {
    document.title = title;
  }, [title]);
  const rows = componentRows(model);
  const jobs = (model.head.purpose ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const toRow = (no: string) => {
    setHighlight(no);
    const row = rowRefs.current.get(no);
    row?.scrollIntoView?.({ block: 'nearest' });
    row?.focus();
  };
  const tabs = model.head.tabs;
  return (
    <div data-screen-id="PG-DSN-12" className="grid gap-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-surface-border pb-3">
        <h1 data-design-id="PG-DSN-12:title" className="text-2xl font-bold text-text-strong">
          {title}
        </h1>
        <span data-design-id="PG-DSN-12:status">
          <StatusBadge tone={stateTone(model.basis.state)}>{model.basis.state}</StatusBadge>
        </span>
        <span data-design-id="PG-DSN-12:owner" className="text-md text-text-muted">
          작성 책임 <span className="text-text-default">정하지 않음</span>
        </span>
        {design ? (
          <span className="flex flex-wrap items-center gap-3 text-md text-text-muted">
            {/* 볼 버전 — 지난 버전을 고르면 이력 탭에서 그 판과 견준다(테이블 · 결정 상세와 같은 틀) */}
            <SelectField
              data-design-id="PG-DSN-12:ver"
              label={t('req.detail.viewVersion')}
              value={String(design.version)}
              onChange={(event) => {
                if (Number(event.target.value) !== design.version)
                  param({ tab: 'history', of: undefined, history: undefined });
              }}
            >
              {Array.from({ length: design.version }, (_, index) => design.version - index).map(
                (value) => (
                  <option key={value} value={value}>
                    {value === design.version
                      ? t('req.detail.version.latest', { version: value })
                      : t('req.detail.version.option', { version: value })}
                  </option>
                ),
              )}
            </SelectField>
            {design.approved_version ? (
              <span>{t('req.detail.approvedVersion', { version: design.approved_version })}</span>
            ) : null}
          </span>
        ) : null}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {canWrite ? (
            <Button
              data-design-id="PG-DSN-12:b-edit"
              aria-pressed={editMode}
              onClick={() => {
                setEditMode((on) => !on);
                setPanel(null);
                setRemoving(null);
                setTrashing(false);
              }}
            >
              {editMode ? '편집 끝내기' : '편집'}
            </Button>
          ) : null}
          {editing && screenView ? (
            <>
              <Button data-design-id="PG-DSN-12-T1:b-it" onClick={() => open({ kind: 'screen' })}>
                화면 고치기
              </Button>
              {needsRequest(screenView) ? null : (
                <Button
                  variant="danger"
                  onClick={() => {
                    setPanel(null);
                    setTrashing(true);
                  }}
                >
                  휴지통으로
                </Button>
              )}
            </>
          ) : null}
          {canApprove ? (
            <Button
              data-design-id="PG-DSN-12:b-ap"
              busy={approving}
              busyLabel="패스키 확인 중…"
              onClick={() => void approve()}
            >
              승인
            </Button>
          ) : null}
          <Link
            data-design-id="PG-DSN-12:parent"
            className="text-md text-text-link underline"
            to={list}
          >
            화면 목록으로
          </Link>
        </span>
      </header>
      {note ? (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
          {note.text}
          {note.request ? (
            <>
              {' '}
              <Link
                className="text-text-link underline"
                to={`/projects/${projectId}/changes/${note.request}`}
              >
                변경 요청 보기
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {trashing && screenView ? (
        <TrashConfirm
          projectId={projectId}
          targets={[
            {
              id: screenRecordId,
              no: model.head.ext_no || model.head.no,
              title: model.head.title ?? '',
              version: screenView.version,
            },
          ]}
          onCancel={() => setTrashing(false)}
          onDone={(results) => {
            setTrashing(false);
            const summary = trashSummary(results);
            if (summary.failed) setNote({ ok: false, text: summary.failed });
            else void navigate(list, { state: { trashed: true } });
          }}
        />
      ) : null}
      {tabs.length ? (
        <nav aria-label="함께 그린 탭" className="flex flex-wrap items-center gap-2 text-md">
          <span className="text-text-muted">탭</span>
          {tabs.map((t) =>
            t.current ? (
              <span key={t.id} aria-current="page" className="font-semibold text-text-strong">
                {t.ext_no || t.no} {t.title}
              </span>
            ) : (
              <Link
                key={t.id}
                className="text-text-link underline"
                to={`/projects/${projectId}/design/screens/${t.id}`}
              >
                {t.ext_no || t.no} {t.title}
              </Link>
            ),
          )}
        </nav>
      ) : null}
      <div className="body-split">
        <div className="split-pair">
          <div data-design-id="PG-DSN-12:tabs" className="w-full min-w-0 flex-1">
            <Tabs
              label="화면 설계"
              items={TABS}
              value={tab}
              onChange={(value) =>
                param({
                  tab: value === 'body' ? undefined : value,
                  history: undefined,
                  of: undefined,
                })
              }
            >
              {tab === 'trace' ? (
                <div data-screen-id="PG-DSN-12-T2">
                  <TraceLinksPanel
                    key={screenRecordId}
                    formIds={{ link: 'PG-DSN-12-T2:b-link' }}
                    projectId={projectId}
                    recordId={screenRecordId}
                    designIds={{ up: 'PG-DSN-12-T2:t-up', down: 'PG-DSN-12-T2:t-down' }}
                  />
                </div>
              ) : tab === 'history' ? (
                <div data-screen-id="PG-DSN-12-T3" className="grid grid-cols-1 gap-3">
                  {designRecordId ? (
                    <div role="group" aria-label="이력을 볼 기록" className="flex flex-wrap gap-2">
                      <Button
                        variant={historyOf === 'design' ? 'primary' : 'secondary'}
                        aria-pressed={historyOf === 'design'}
                        onClick={() => param({ of: undefined, history: undefined })}
                      >
                        화면 설계(본문의 줄)
                      </Button>
                      <Button
                        variant={historyOf === 'screen' ? 'primary' : 'secondary'}
                        aria-pressed={historyOf === 'screen'}
                        onClick={() => param({ of: 'screen', history: undefined })}
                      >
                        화면 이름 · 의도
                      </Button>
                    </div>
                  ) : null}
                  <RecordHistoryPanel
                    key={historyOf}
                    canWrite={canWrite}
                    projectId={projectId}
                    recordId={historyOf === 'design' ? designRecordId : screenRecordId}
                    kind={historyOf === 'design' ? '화면 설계서' : '화면'}
                    designIds={HISTORY_IDS}
                  />
                </div>
              ) : (
                <div className="grid gap-4">
                  <section
                    aria-label="의도"
                    className="grid gap-3 rounded-md border border-surface-border bg-surface-raised p-4 tablet:grid-cols-2"
                  >
                    <div data-design-id="PG-DSN-12-T1:it-job">
                      <p className="text-sm text-text-muted">하러 오는 일</p>
                      {jobs.length > 1 ? (
                        <ol className="list-decimal space-y-0.5 pl-5 text-text-default">
                          {jobs.map((job, index) => (
                            <li key={index}>{job}</li>
                          ))}
                        </ol>
                      ) : (
                        <p className="whitespace-pre-wrap text-text-default">
                          {jobs[0] ?? '적지 않음'}
                        </p>
                      )}
                    </div>
                    <div data-design-id="PG-DSN-12-T1:it-done">
                      <p className="text-sm text-text-muted">끝나면</p>
                      <p className="whitespace-pre-wrap text-text-default">
                        {model.head.done || '적지 않음'}
                      </p>
                    </div>
                  </section>
                  <div className="grid gap-4">
                    <section aria-label="화면 그림" className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-3">
                        <h2 className="text-lg font-bold text-text-strong">화면 그림</h2>
                        <label
                          data-design-id="PG-DSN-12-T1:width"
                          className="flex items-center gap-2 text-sm text-text-muted"
                        >
                          화면 폭
                          <select
                            className="input h-8 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
                            value="PC"
                            onChange={() => undefined}
                          >
                            <option value="PC">PC</option>
                          </select>
                        </label>
                        <span data-design-id="PG-DSN-12-T1:nums">
                          <Checkbox
                            label="번호 보이기"
                            checked={showNumbers}
                            onChange={(event) => setShowNumbers(event.target.checked)}
                          />
                        </span>
                      </div>
                      <ScreenDrawing
                        model={model}
                        showNumbers={showNumbers}
                        highlight={highlight}
                        onNumber={toRow}
                        theme={applied === 'dark' ? 'dark' : 'light'}
                      />
                    </section>
                    <section aria-label="구성요소" className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-lg font-bold text-text-strong">
                          구성요소 {rows.filter((r) => !r.group).length}
                        </h2>
                        {editing && ready ? (
                          <Button
                            data-design-id="PG-DSN-12-T1:b-add"
                            onClick={() => open({ kind: 'item' })}
                          >
                            구성요소 더하기
                          </Button>
                        ) : null}
                      </div>
                      {removing && removal && removal.children.length ? (
                        <p role="alert" className="mb-2 text-tone-danger-fg">
                          이 영역에 구성요소가 {removal.children.length}개 있어 지울 수 없습니다 —
                          구성요소를 먼저 옮기거나 지워 주세요
                        </p>
                      ) : removing && removal ? (
                        <DeleteConfirm
                          text={`${removing} ${String(lineOf(removing)?.['sci.name'] ?? '')} — 지울까요? 함께 지울 것: 동작 ${removal.actions.length} · 검증 ${removal.validations.length}`}
                          busy={busy}
                          request={needsRequest(design)}
                          onCancel={() => setRemoving(null)}
                          onConfirm={() => void removeItem(removing)}
                        />
                      ) : null}
                      {rows.length ? (
                        <div className="overflow-x-auto rounded-md border border-table-border">
                          <table data-design-id="PG-DSN-12-T1:t-items" className="w-full text-sm">
                            <caption className="sr-only">
                              구성요소 표 — 줄에서 Enter를 누르면 화면 그림의 그 번호가 강조되고
                              Esc로 풀립니다
                            </caption>
                            <thead className="bg-table-header-bg text-left text-text-strong">
                              <tr>
                                <th scope="col" className="whitespace-nowrap px-2 py-2">
                                  번호
                                </th>
                                <th scope="col" className="px-2 py-2">
                                  이름
                                </th>
                                <th scope="col" className="whitespace-nowrap px-2 py-2">
                                  유형
                                </th>
                                <th scope="col" className="px-2 py-2">
                                  값
                                </th>
                                <th scope="col" className="whitespace-nowrap px-2 py-2">
                                  필수
                                </th>
                                {editing && ready ? (
                                  <th scope="col" className="px-2 py-2">
                                    <span className="sr-only">편집</span>
                                  </th>
                                ) : null}
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((row) => {
                                const no = row.group ? row.area.no : row.item.no;
                                const selected = highlight === no;
                                // 다른 화면(탭의 부모)에서 온 줄은 여기서 고치지 않는다
                                const lineId = lineOf(no)?.line_id;
                                const actions =
                                  editing && ready ? (
                                    <td
                                      className="px-2 py-1"
                                      onClick={(event) => event.stopPropagation()}
                                      onKeyDown={(event) => event.stopPropagation()}
                                    >
                                      {lineId !== undefined ? (
                                        <RowActions
                                          name={`${row.group ? '영역' : '구성요소'} ${no}`}
                                          onEdit={() =>
                                            open({ kind: row.group ? 'area' : 'item', lineId })
                                          }
                                          onDelete={() => {
                                            setPanel(null);
                                            setRemoving(no);
                                          }}
                                        />
                                      ) : null}
                                    </td>
                                  ) : null;
                                return (
                                  <tr
                                    key={(row.group ? 'a' : 'i') + no}
                                    ref={(el) => {
                                      if (el) rowRefs.current.set(no, el);
                                      else rowRefs.current.delete(no);
                                    }}
                                    tabIndex={0}
                                    aria-selected={selected}
                                    data-row-no={no}
                                    className={`cursor-pointer border-t border-table-border focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                                      selected
                                        ? 'bg-state-selected'
                                        : row.group
                                          ? 'bg-surface-sunken'
                                          : 'hover:bg-table-row-hover'
                                    }`}
                                    onClick={() => setHighlight(selected ? null : no)}
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        setHighlight(no);
                                      } else if (event.key === 'Escape') {
                                        setHighlight(null);
                                      }
                                    }}
                                  >
                                    <td className="whitespace-nowrap px-2 py-2 font-mono">{no}</td>
                                    {row.group ? (
                                      <td
                                        colSpan={4}
                                        className="px-2 py-2 font-semibold text-text-strong"
                                      >
                                        {row.area.name}
                                      </td>
                                    ) : (
                                      <>
                                        <td className="min-w-24 px-2 py-2 text-text-strong">
                                          {row.item.name}
                                        </td>
                                        <td className="whitespace-nowrap px-2 py-2 text-text-muted">
                                          {row.item.ui_type || '적지 않음'}
                                        </td>
                                        <td className="px-2 py-2">{itemValue(row.item)}</td>
                                        <td className="whitespace-nowrap px-2 py-2">
                                          {row.item.required ? '필수' : ''}
                                        </td>
                                      </>
                                    )}
                                    {actions}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-text-muted">
                          구성요소가 아직 없습니다
                          {editing ? ' — [구성요소 더하기]로 시작합니다' : ''}
                        </p>
                      )}
                      <p role="status" className="sr-only">
                        {highlight ? `구성요소 ${highlight}을 그림에서 강조함` : ''}
                      </p>
                    </section>
                  </div>
                  <ScreenDesignTables
                    model={model}
                    onItem={toRow}
                    edit={
                      editing && ready
                        ? { projectId, screen, open, done: (o) => void done(o) }
                        : undefined
                    }
                  />
                </div>
              )}
            </Tabs>
          </div>
          {panel?.kind === 'screen' ? (
            <ScreenHeadPanel
              projectId={projectId}
              recordId={screenRecordId}
              onClose={() => setPanel(null)}
              onDone={(outcome) => void done(outcome)}
            />
          ) : panel && editing && ready ? (
            <LinePanel
              key={`${panel.kind}-${panel.lineId ?? 'new'}`}
              projectId={projectId}
              screen={screen}
              design={design}
              target={panel}
              onClose={() => setPanel(null)}
              onDone={(outcome) => void done(outcome)}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
