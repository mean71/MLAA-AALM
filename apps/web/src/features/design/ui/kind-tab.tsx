import { useState, type ReactNode } from 'react';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { useAllRecords, type ListKind } from '../api/all-records';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, TextField } from '../../../shared/ui/base/field';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import {
  createRecord,
  fieldText,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  TrashConfirm,
  TrashList,
  trashSummary,
  useRecordWriteRefresh,
  valuesOf,
  type FieldValues,
  type KindScreen,
  type RecordKind,
} from '../../foundation/records';

const PAGE = 50;

/** 고를 거리 한 줄 — 「번호 이름」 */
export const labelOf = (record: RecordView) => `${record.no} ${record.title ?? ''}`.trim();

export const choicesOf = (records: readonly RecordView[] | undefined) =>
  (records ?? []).map((record) => [record.id, labelOf(record)] as const);

/** 패널의 틀 — 제목과 닫기 */
export function SidePanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <aside
      aria-label={title}
      className="sticky top-0 max-h-[calc(100dvh-7rem)] w-full shrink-0 overflow-y-auto rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-text-strong">{title}</h2>
        <Button onClick={onClose} aria-label="패널 닫기">
          ×
        </Button>
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </aside>
  );
}

/** 이름과 값 — 값이 없으면 정의의 빈 값 글 */
export function Values({ screen, record }: { screen: KindScreen; record: RecordView }) {
  const values = valuesOf(record);
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-md">
      {screen.detailFields.map((key) => {
        if (key === '@description')
          return record.description ? (
            <div key={key} className="contents">
              <dt className="text-text-muted">설명</dt>
              <dd className="whitespace-pre-wrap">{record.description}</dd>
            </div>
          ) : null;
        const field = screen.fields.find((item) => item.key === key);
        return field ? (
          <div key={key} className="contents">
            <dt className="text-text-muted">{field.label}</dt>
            <dd data-design-id={field.designId} className="whitespace-pre-wrap">
              {fieldText(field, values[key])}
            </dd>
          </div>
        ) : null;
      })}
    </dl>
  );
}

export interface KindTabProps {
  projectId: string;
  screen: KindScreen;
  records: ReturnType<typeof useAllRecords>;
  canWrite: boolean;
  /** 번호 · 이름 뒤에 둘 열 */
  columns: ReadonlyArray<Column<RecordView>>;
  choices?: Record<string, ReadonlyArray<readonly [string, string]>>;
  initialValues?: FieldValues;
  /** 저장 직전에 값을 맞춘다(이름과 같은 칸 채우기) */
  complete?: (title: string, values: FieldValues) => FieldValues;
  /** 살필 것만 남기는 거르기(표 위 띠가 정한다) */
  only?: (record: RecordView) => boolean;
  emptyText: string;
  /** 옆 패널의 값 아래에 둘 것(이어진 것 · 딸린 줄) */
  extra?: (record: RecordView) => ReactNode;
  designIds?: {
    table?: string;
    add?: string;
    keyword?: string;
    bin?: string;
    name?: string;
    save?: string;
    cancel?: string;
  };
}

/**
 * 설계 기록 한 종류의 작업 탭 — 찾기 · 휴지통 · 만들기, 표(쪽 나눔), 옆 패널(보기 → 편집 → 휴지통).
 * 쓰기 권한이 없으면 만들기 · 편집 · 삭제 · 복원 단추를 두지 않는다.
 */
export function KindTab(props: KindTabProps) {
  const { projectId, screen, records, canWrite, designIds } = props;
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [bin, setBin] = useState(false);
  const [binPage, setBinPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'new' | 'edit' | 'trash'>('view');
  const [notice, setNotice] = useState<{ done: string | null; failed: string | null } | null>(null);
  const refresh = useRecordWriteRefresh(projectId);

  if (records.isError && !records.data)
    return (
      <ErrorState
        error={records.error}
        title={screen.noun + ' 목록을 불러오지 못했습니다'}
        onRetry={() => void records.refetch()}
        retrying={records.isFetching}
      />
    );

  const text = keyword.trim().toLowerCase();
  const rows = records.data
    ?.filter((record) => !props.only || props.only(record))
    .filter(
      (record) =>
        !text ||
        [record.no, record.title, record.description, ...Object.values(valuesOf(record))]
          .join(' ')
          .toLowerCase()
          .includes(text),
    );
  const last = Math.max(1, Math.ceil((rows?.length ?? 0) / PAGE));
  const at = Math.min(page, last);
  const record = records.data?.find((item) => item.id === selected);
  const open = (id: string | null, next: 'view' | 'new' | 'edit' | 'trash' = 'view') => {
    setSelected(id);
    setMode(next);
  };

  const editor = (editing: RecordView | undefined) => {
    const start = editing ? snapshotOf(editing) : undefined;
    return (
      <RecordEditor
        key={editing?.id ?? 'new'}
        screen={screen}
        title={editing ? screen.noun + ' 고치기' : screen.noun + ' 더하기'}
        initialTitle={start?.title}
        initialValues={start?.values ?? props.initialValues}
        initialDescription={start?.description}
        baseVersion={editing?.version}
        readLatest={editing ? () => readLatestRecord(editing.id) : undefined}
        choices={props.choices}
        submitLabel="저장"
        designIds={{ name: designIds?.name, save: designIds?.save, cancel: designIds?.cancel }}
        onClose={() => open(editing?.id ?? null)}
        onSave={async (title, values, more) => {
          const draft = {
            title,
            description: more.description,
            values: props.complete ? props.complete(title, values) : values,
          };
          if (editing && more.baseVersion !== undefined) {
            await saveRecord(editing.id, more.baseVersion, draft, more.before, more.requestKey);
            await refresh();
            open(editing.id);
          } else {
            const made = await createRecord(
              projectId,
              screen.kind as RecordKind,
              draft,
              more.requestKey,
            );
            await refresh();
            setKeyword('');
            open(made.id);
          }
        }}
      />
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          data-design-id={designIds?.keyword}
          label={screen.noun + ' 찾기'}
          value={keyword}
          onChange={(event) => {
            setKeyword(event.target.value);
            setPage(1);
          }}
        />
        <span data-design-id={designIds?.bin}>
          <Checkbox
            label="휴지통"
            checked={bin}
            onChange={(event) => {
              setBin(event.target.checked);
              open(null);
            }}
          />
        </span>
        {canWrite && !bin ? (
          <Button
            data-design-id={designIds?.add}
            variant="primary"
            className="ml-auto"
            onClick={() => open(null, 'new')}
          >
            {screen.noun} 더하기
          </Button>
        ) : null}
      </div>
      {notice?.done ? (
        <p role="status" className="text-tone-success-fg">
          {notice.done}
        </p>
      ) : null}
      {notice?.failed ? (
        <p role="alert" className="text-tone-danger-fg">
          {notice.failed}
        </p>
      ) : null}
      {bin ? (
        <TrashList
          projectId={projectId}
          kind={screen.kind as ListKind}
          label={'휴지통의 ' + screen.noun}
          canWrite={canWrite}
          page={binPage}
          size={50}
          onPage={setBinPage}
        />
      ) : (
        <div className="body-split">
          <div className="split-pair">
            <div data-design-id={designIds?.table} className="w-full min-w-0 flex-1">
              <DataTable
                label={screen.noun + ' 표'}
                columns={[
                  {
                    key: 'no',
                    header: '번호',
                    className: 'whitespace-nowrap font-mono',
                    cell: (row: RecordView) => row.no,
                  },
                  {
                    key: 'title',
                    header: '이름',
                    cell: (row: RecordView) => (
                      <button
                        type="button"
                        className="text-left text-text-link underline"
                        onClick={() => open(row.id)}
                      >
                        {row.title}
                      </button>
                    ),
                  },
                  ...props.columns,
                ]}
                rows={rows?.slice((at - 1) * PAGE, at * PAGE)}
                rowKey={(row) => row.id}
                selectedKey={selected ?? undefined}
                emptyText={
                  records.data?.length ? '조건에 맞는 ' + screen.noun + ' 없음' : props.emptyText
                }
                paging={
                  rows && rows.length > PAGE
                    ? { page: at, size: PAGE, total: rows.length, showRange: true, onPage: setPage }
                    : undefined
                }
              />
            </div>
            {mode === 'new' ? (
              editor(undefined)
            ) : record && mode === 'edit' ? (
              editor(record)
            ) : record ? (
              <SidePanel title={labelOf(record)} onClose={() => open(null)}>
                <Values screen={screen} record={record} />
                {canWrite && mode !== 'trash' ? (
                  <div className="flex gap-2">
                    <Button onClick={() => open(record.id, 'edit')}>편집</Button>
                    <Button variant="danger" onClick={() => open(record.id, 'trash')}>
                      삭제
                    </Button>
                  </div>
                ) : null}
                {mode === 'trash' ? (
                  <TrashConfirm
                    projectId={projectId}
                    targets={[
                      {
                        id: record.id,
                        no: record.no,
                        title: record.title ?? '',
                        version: record.version,
                      },
                    ]}
                    onCancel={() => open(record.id)}
                    onDone={(results) => {
                      setNotice(trashSummary(results));
                      open(results.every((item) => item.ok) ? null : record.id);
                    }}
                  />
                ) : null}
                {props.extra?.(record)}
              </SidePanel>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
