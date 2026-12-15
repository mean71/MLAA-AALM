import { useState } from 'react';
import { Link } from 'react-router';

import type { RecordView } from '../../../../shared/api/generated/types.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { canDoIn, useProjectPermissions } from '../../../../shared/api/use-project-permissions';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField } from '../../../../shared/ui/base/field';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import {
  createRecord,
  deleteRecords,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  trashSummary,
  useRecordWriteRefresh,
  valuesOf,
} from '../../../foundation/records';
import { RecordHistoryPanel } from '../../../overview';
import { useAllRecords } from '../../api/all-records';
import { choicesOf, KindTab } from '../../ui/kind-tab';
import { swapOrder } from '../api/message-fields';
import { externalScreen, messageFieldScreen } from '../model/external';
import { stateTone } from '../model/interfaces';
import { LinkCount, LinkTable } from './trace-tables';

const text = (record: RecordView, key: string) => {
  const found = valuesOf(record)[key];
  return typeof found === 'string' ? found : '';
};
const orderOf = (record: RecordView) => Number(valuesOf(record)['exf.order'] ?? 0);

/** 외부 연계 하나의 전문 항목 — 차례대로. 더하기 · 고치기 · 차례 바꾸기 · 삭제 */
function MessageFields({
  projectId,
  external,
  all,
  columns,
  canWrite,
}: {
  projectId: string;
  external: RecordView;
  all: readonly RecordView[] | undefined;
  columns: readonly RecordView[];
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const refresh = useRecordWriteRefresh(projectId);
  const rows = (all ?? [])
    .filter((record) => text(record, 'exf.ext') === external.id)
    .sort((a, b) => orderOf(a) - orderOf(b) || a.no.localeCompare(b.no));
  const screen = messageFieldScreen(new Map(choicesOf(columns)));
  const current = rows.find((row) => row.id === editing);

  /** 두 줄의 차례를 맞바꾼다 — 둘 다 저장되거나 둘 다 저장되지 않는다 */
  const swap = async (a: RecordView, b: RecordView) => {
    setBusy(true);
    setFailure(null);
    try {
      await swapOrder(projectId, [
        [a, orderOf(b)],
        [b, orderOf(a)],
      ]);
    } catch (error) {
      setFailure(
        error instanceof HttpError && error.detail ? error.detail : '차례를 바꾸지 못했습니다',
      );
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="전문 항목"
      data-design-id="PG-DSN-33:t-msg"
      className="flex flex-col gap-2"
    >
      <h3 className="text-md font-semibold text-text-strong">
        전문 항목 <span className="font-regular text-text-muted">{rows.length}</span>
      </h3>
      {rows.length ? (
        <ol className="flex flex-col gap-1">
          {rows.map((row, index) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">
                {index + 1}. {row.title}
                <span className="ml-2 text-text-muted">
                  {text(row, 'exf.type')}
                  {text(row, 'exf.len') ? ` · 길이 ${text(row, 'exf.len')}` : ''}
                  {` · ${columns.find((column) => column.id === text(row, 'exf.ours'))?.title ?? '우리 쪽 대응 없음'}`}
                  {valuesOf(row)['exf.required'] === true ? ' · 꼭 있어야 함' : ''}
                </span>
              </span>
              {canWrite ? (
                <>
                  <Button
                    aria-label={row.title + ' 위로'}
                    disabled={busy || index === 0}
                    onClick={() => void swap(row, rows[index - 1])}
                  >
                    ↑
                  </Button>
                  <Button
                    aria-label={row.title + ' 아래로'}
                    disabled={busy || index === rows.length - 1}
                    onClick={() => void swap(row, rows[index + 1])}
                  >
                    ↓
                  </Button>
                  <Button aria-label={row.title + ' 고치기'} onClick={() => setEditing(row.id)}>
                    편집
                  </Button>
                  {removing === row.id ? (
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() => {
                        setBusy(true);
                        void deleteRecords([{ id: row.id, version: row.version }])
                          .then(async (results) => {
                            setFailure(trashSummary(results).failed);
                            await refresh();
                          })
                          .finally(() => {
                            setBusy(false);
                            setRemoving(null);
                          });
                      }}
                    >
                      휴지통으로 옮기기
                    </Button>
                  ) : (
                    <Button aria-label={row.title + ' 삭제'} onClick={() => setRemoving(row.id)}>
                      삭제
                    </Button>
                  )}
                </>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-md text-text-muted">적힌 전문 항목 없음</p>
      )}
      {failure ? (
        <p role="alert" className="text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      {canWrite && editing === null ? (
        <Button data-design-id="PG-DSN-33:b-msg" onClick={() => setEditing('new')}>
          전문 항목 더하기
        </Button>
      ) : null}
      {editing !== null ? (
        <RecordEditor
          key={editing}
          screen={screen}
          title={current ? '전문 항목 고치기' : '전문 항목 더하기'}
          initialTitle={current?.title}
          initialValues={current ? snapshotOf(current).values : { 'exf.required': false }}
          baseVersion={current?.version}
          readLatest={current ? () => readLatestRecord(current.id) : undefined}
          choices={{ 'exf.ours': choicesOf(columns) }}
          submitLabel="항목 저장"
          onClose={() => setEditing(null)}
          onSave={async (title, values, more) => {
            const draft = {
              title,
              values: {
                ...values,
                'exf.ext': external.id,
                'exf.name': title,
                'exf.required': values['exf.required'] === true,
                'exf.order': current ? orderOf(current) : Math.max(0, ...rows.map(orderOf)) + 1,
              },
            };
            if (current && more.baseVersion !== undefined)
              await saveRecord(current.id, more.baseVersion, draft, more.before, more.requestKey);
            else await createRecord(projectId, '전문 항목', draft, more.requestKey);
            await refresh();
            setEditing(null);
          }}
        />
      ) : null}
    </section>
  );
}

/** 이력 탭(공통 이력 틀)의 자리마다 이 화면의 설계 항목 */
const HISTORY_IDS = {
  kind: 'PG-DSN-33:st',
  open: 'PG-DSN-33:t-open',
  stem: 'PG-DSN-33:t-ver',
  compare: 'PG-DSN-33:t-diff',
  diff: 'PG-DSN-33:n-diff',
  changes: 'PG-DSN-33:t-cr',
  rechecks: 'PG-DSN-33:t-rf',
  audit: 'PG-DSN-33:t-log',
} as const;

/** 연계 하나의 추적 — 위쪽(따르는 요구 · 결정 · 조회 정의) · 아래쪽(그 밖 — 상대 시스템 · 화면 · 시험 · 작업). 읽기만 */
function ExternalLinks({ projectId, recordId }: { projectId: string; recordId: string }) {
  return (
    <div className="flex flex-col gap-4">
      <LinkCount recordId={recordId} designId="PG-DSN-33:n-lk" />
      <p className="text-sm text-text-muted">
        잇고 끊는 곳은 요구 · 결정 · 화면 · 시험 · 작업의 추적 링크 탭입니다 — 여기서는 읽기만
        합니다
      </p>
      <LinkTable
        projectId={projectId}
        recordId={recordId}
        side="up"
        designId="PG-DSN-33:t-lkup"
        text={{
          heading: '따르는 것(요구 · 결정 · 조회 정의)',
          empty:
            '따르는 요구가 없습니다 — 요구 · 결정 · 조회 정의의 추적 링크 탭에서 이 연계와 잇습니다',
          out: '이 연계가 가리킴',
          in: '이 연계를 가리킴',
        }}
      />
      <LinkTable
        projectId={projectId}
        recordId={recordId}
        side="down"
        designId="PG-DSN-33:t-lkdown"
        text={{
          heading: '쓰는 것(화면 · 시험 · 작업 등)',
          empty: '이 연계를 쓰는 화면 · 시험 · 작업이 없습니다',
          out: '이 연계가 가리킴',
          in: '이 연계를 가리킴',
        }}
      />
    </div>
  );
}

/**
 * 펼친 연계 — 탭 셋(전문 항목 · 추적 링크 · 이력). 추적과 이력은 그 탭을 고를 때 이 연계 것만 읽는다
 * (목록을 열 때는 읽지 않는다)
 */
function ExternalExpanded({
  projectId,
  external,
  all,
  columns,
  canWrite,
  names,
}: {
  projectId: string;
  external: RecordView;
  all: readonly RecordView[] | undefined;
  columns: readonly RecordView[];
  canWrite: boolean;
  names: ReadonlyMap<string, string>;
}) {
  const [tab, setTab] = useState<'msg' | 'links' | 'history'>('msg');
  const count = all ? all.filter((field) => text(field, 'exf.ext') === external.id).length : null;
  return (
    <div data-design-id="PG-DSN-33:tab" className="mt-2">
      <Tabs
        label={external.no + '의 탭'}
        items={[
          { id: 'msg', label: count === null ? '전문 항목' : '전문 항목 ' + count },
          { id: 'links', label: '추적 링크' },
          { id: 'history', label: '이력' },
        ]}
        value={tab}
        onChange={setTab}
      >
        {tab === 'msg' ? (
          <MessageFields
            projectId={projectId}
            external={external}
            all={all}
            columns={columns}
            canWrite={canWrite}
          />
        ) : tab === 'links' ? (
          <ExternalLinks projectId={projectId} recordId={external.id} />
        ) : (
          <RecordHistoryPanel
            canWrite={canWrite}
            recordId={external.id}
            projectId={projectId}
            kind="외부 연계"
            screen={externalScreen(names)}
            designIds={HISTORY_IDS}
          />
        )}
      </Tabs>
    </div>
  );
}

/** 지금 상태와 버전 — 승인본이 따로 있으면 그 버전도 함께 */
function StateCell({ record }: { record: RecordView }) {
  const approved =
    record.approved_version !== undefined && record.approved_version !== record.version
      ? ' (승인본 ' + record.approved_version + ')'
      : '';
  return (
    <StatusBadge tone={stateTone(record.state)}>
      {record.state + ' · 버전 ' + record.version + approved}
    </StatusBadge>
  );
}

/** 외부 연계 — 이 앱이 바깥 서비스를 부르는 것. 연계마다 전문 항목을 차례로 적는다 */
export function ExternalPanel({ projectId }: { projectId: string }) {
  const permissions = useProjectPermissions(projectId);
  const canWrite = canDoIn(permissions.data, 'P-INTERFACE-WRITE');
  const externals = useAllRecords(projectId, '외부 연계');
  const fields = useAllRecords(projectId, '전문 항목');
  const elements = useAllRecords(projectId, '아키텍처 요소');
  const columns = useAllRecords(projectId, '컬럼');
  const names = new Map(choicesOf(elements.data));
  const [only, setOnly] = useState('');
  const unmapped = new Set(
    (fields.data ?? [])
      .filter((field) => !text(field, 'exf.ours'))
      .map((field) => text(field, 'exf.ext')),
  );
  const partners = new Set((externals.data ?? []).map((record) => text(record, 'ext.partner')));
  const outside = elements.data?.filter((element) => text(element, 'ael.kind') === '바깥 시스템');
  // 이미 가리키는 요소는 종류가 바뀌었어도 목록에 남긴다 — 고칠 때 값이 사라지지 않게
  const selectable = elements.data?.filter(
    (element) => text(element, 'ael.kind') === '바깥 시스템' || partners.has(element.id),
  );
  return (
    <section aria-label="외부 연계" data-screen-id="PG-DSN-33">
      <h2 data-design-id="PG-DSN-33:title" className="text-md text-text-muted">
        외부 연계 {externals.data?.length ?? '…'} · 상대 시스템{' '}
        {externals.data ? partners.size : '…'}
      </h2>
      <div className="my-2 w-max" data-design-id="PG-DSN-33:q">
        <SelectField label="빠진 것만" value={only} onChange={(e) => setOnly(e.target.value)}>
          <option value="">전부</option>
          <option value="nofail">안 될 때의 처리가 없는 연계</option>
          <option value="unmapped">우리 쪽 대응이 없는 항목이 있는 연계</option>
        </SelectField>
      </div>
      {outside && !outside.length ? (
        <p role="status" className="mb-2 text-md">
          먼저 아키텍처 설계에서 바깥 시스템을 적으세요 — 상대 시스템은 거기서 고릅니다.{' '}
          <Link
            to={`/projects/${encodeURIComponent(projectId)}/architecture/views/context`}
            className="text-text-link underline"
          >
            아키텍처 뷰로 가기
          </Link>
        </p>
      ) : null}
      <KindTab
        projectId={projectId}
        screen={externalScreen(names)}
        records={externals}
        canWrite={canWrite}
        choices={{ 'ext.partner': choicesOf(selectable) }}
        only={(record) =>
          (only !== 'nofail' || !text(record, 'ext.error')) &&
          (only !== 'unmapped' || unmapped.has(record.id))
        }
        columns={[
          {
            key: 'partner',
            header: '상대 시스템',
            cell: (r) => names.get(text(r, 'ext.partner')) ?? '이름을 모르는 기록',
          },
          { key: 'dir', header: '방향', cell: (r) => text(r, 'ext.dir') },
          {
            key: 'method',
            header: '방식 · 프로토콜',
            cell: (r) => [text(r, 'ext.method'), text(r, 'ext.proto')].filter(Boolean).join(' · '),
          },
          { key: 'cycle', header: '주기', cell: (r) => text(r, 'ext.cycle') || '미정' },
          { key: 'error', header: '안 될 때의 처리', cell: (r) => text(r, 'ext.error') || '미정' },
          {
            key: 'fields',
            header: '전문 항목',
            cell: (r) =>
              fields.data
                ? fields.data.filter((field) => text(field, 'exf.ext') === r.id).length
                : '…',
          },
          { key: 'state', header: '상태 · 버전', cell: (r) => <StateCell record={r} /> },
        ]}
        emptyText="적힌 외부 연계가 없습니다 — 메일 · 결제 · 저장소처럼 이 앱이 바깥 서비스를 부르면 여기에 한 줄씩 적습니다"
        extra={(record) => (
          <ExternalExpanded
            key={record.id}
            projectId={projectId}
            external={record}
            all={fields.data}
            columns={columns.data ?? []}
            canWrite={canWrite}
            names={names}
          />
        )}
        designIds={{
          table: 'PG-DSN-33:t-ext',
          add: 'PG-DSN-33:b-new',
          name: 'PG-DSN-33:f-name',
          save: 'PG-DSN-33:b-save',
          cancel: 'PG-DSN-33:b-cancel',
        }}
      />
    </section>
  );
}
