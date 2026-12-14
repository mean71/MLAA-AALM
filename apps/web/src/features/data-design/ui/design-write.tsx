import { useRecord } from '../../../shared/api/use-record';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
  type FieldValues,
} from '../../foundation/records';
import { useModel } from '../api/data-design';
import {
  COLUMN_LINES,
  designScreen,
  EDITOR_IDS,
  KINDS,
  nameOf,
  toSave,
  type DesignKind,
} from '../model/forms';
import type { StagedShape } from '../model/change-request';
import { ColumnPicker } from './column-picker';

type Choice = readonly [string, string];

/**
 * 가리키는 칸의 고를 거리와 이름 — 테이블은 프로젝트의 테이블(상위 유형 · 부모 · 자식),
 * 컬럼(가리키는 컬럼)은 프로젝트의 모든 컬럼을 「테이블 · 컬럼」 이름으로. 컬럼은 컬럼 편집을 열 때만 읽는다.
 */
export function useDesignChoices(projectId: string, kind: DesignKind, selfId?: string) {
  const model = useModel(projectId);
  const all = useModel(projectId, undefined, '모두', kind === 'column');
  const tableName = new Map(
    (model.data?.tables ?? []).map((table) => [
      table.id,
      `${table.no ?? ''} ${table.field_values?.['tbl.lname'] || table.title || ''}`.trim(),
    ]),
  );
  const tables: Choice[] = [...tableName.entries()];
  const columns: Choice[] = (all.data?.columns ?? []).map((column) => {
    const owner = tableName.get(column.field_values?.['col.table'] ?? '') ?? '';
    const name = column.field_values?.['col.lname'] || column.title || column.no;
    return [column.id, owner ? `${owner} · ${name}` : name];
  });
  const names = new Map<string, string>([...tables, ...columns]);
  const stores = new Map(
    (model.data?.tables ?? []).map((table) => [table.id, table.field_values?.['tbl.store'] ?? '']),
  );
  /** 외래 키가 가리킬 수 있는 테이블 — 같은 저장 위치의 테이블(자기 포함), 저장 위치가 없으면 모든 테이블 */
  const fkTables = (ownerTable: string | undefined) => {
    const store = ownerTable ? stores.get(ownerTable) : '';
    return tables
      .filter(([id]) => !store || stores.get(id) === store)
      .map(([id, label]) => ({ id, label }));
  };
  const choices: Record<string, Choice[]> = {
    'tbl.super': tables.filter(([id]) => id !== selfId),
    'trl.parent': tables,
    'trl.child': tables,
    'col.fk': columns,
  };
  return { names, choices, fkTables };
}

/**
 * 데이터 설계 기록(테이블 · 컬럼 · 제약 · 색인 · 관계 · 규칙)의 쓰기 옆 패널 — 공통 편집 틀(RecordEditor)에 종류의 화면 정의를 넣어 만든다.
 * 새로 만들기면 받은 처음 값으로, 고치기면 그 기록의 지금 판 전체(편집에 없는 칸 포함)를 읽어 연다.
 * 이름 칸은 테이블 · 컬럼의 논리 이름을 겸한다. 저장 충돌은 공통 틀이 지금 판을 다시 읽어 견줘 보인다.
 */
export function DesignWritePanel({
  projectId,
  kind,
  recordId,
  title,
  initialValues,
  selfId,
  columns,
  onClose,
  onSaved,
  propose,
}: {
  projectId: string;
  kind: DesignKind;
  /** 없으면 새로 만들기 */
  recordId?: string;
  /** 패널 제목 */
  title: string;
  /** 새로 만들 때의 처음 값(편집에 없는 칸 — 컬럼의 테이블 등 — 도 여기에) */
  initialValues?: FieldValues;
  /** 상위 유형 고를 거리에서 뺄 테이블(자기) */
  selfId?: string;
  /** 색인 · 제약이 고를 컬럼(그 테이블의 컬럼 — ID와 이름, 컬럼 순서대로) */
  columns?: readonly Choice[];
  onClose: () => void;
  onSaved: (id: string) => void;
  /**
   * 승인본을 고치는 「변경 요청 편집」 — 저장하지 않고 승인본(앞 모습)과 바꿀 모습을 넘긴다.
   * 설명 칸은 빼고 연다(변경 요청은 이름과 칸 값만 바꾼다)
   */
  propose?: (change: { seenVer: number; before: StagedShape; after: StagedShape }) => void;
}) {
  const { names, choices, fkTables } = useDesignChoices(projectId, kind, selfId);
  const refresh = useRecordWriteRefresh(projectId);
  const record = useRecord(
    { path: { record_id: recordId ?? '' } },
    { enabled: !!recordId, retry: false, staleTime: 0 },
  );
  if (recordId && record.isError && !record.data)
    return (
      <ErrorState
        error={record.error}
        title="고칠 기록을 불러오지 못했습니다"
        onRetry={() => void record.refetch()}
      />
    );
  if (recordId && !record.data)
    return (
      <div role="status" aria-label="불러오는 중" className="w-full p-4">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  const start = recordId ? snapshotOf(record.data) : undefined;
  const lines = kind === 'index' || kind === 'constraint' ? COLUMN_LINES[kind] : undefined;
  // 휴지통에 간 컬럼을 아직 담고 있으면 고를 거리에 남겨 뺄 수 있게 한다(남긴 채 저장하면 서버가 거른다)
  const kept = (lines && start?.values[lines]) as Record<string, unknown>[] | undefined;
  const known = new Set(columns?.map(([id]) => id));
  const lost: Choice[] = (kept ?? [])
    .map((line) => String(line['idc.col'] ?? line['tcc.col'] ?? ''))
    .filter((id) => id && !known.has(id))
    .map((id) => [id, '휴지통에 있는 컬럼 — 빼 주세요']);
  const columnChoices = [...(columns ?? []), ...lost];
  const ownerTable = (start?.values['col.table'] ?? initialValues?.['col.table']) as
    string | undefined;
  return (
    <RecordEditor
      key={recordId ?? 'new'}
      screen={designScreen(
        kind,
        lines ? new Map([...names, ...columnChoices]) : names,
        propose ? { body: false } : {},
      )}
      title={title}
      initialTitle={record.data ? nameOf(kind, record.data) : ''}
      initialValues={start?.values ?? initialValues ?? {}}
      initialDescription={start?.description}
      // 변경 요청 편집은 새 버전을 만들지 않는다 — 「저장하면 버전 n+1」 안내와 충돌 견줌을 쓰지 않는다
      baseVersion={recordId && !propose ? record.data?.version : undefined}
      readLatest={recordId && !propose ? () => readLatestRecord(recordId) : undefined}
      choices={lines ? { ...choices, [lines]: columnChoices } : choices}
      submitLabel={propose ? '바뀌는 것에 담기' : '저장'}
      designIds={EDITOR_IDS[kind]}
      fieldInputs={
        kind === 'column'
          ? {
              'col.fk': ({ field, value, error, onChange }) => (
                <ColumnPicker
                  label={field.label}
                  hint={field.hint}
                  value={typeof value === 'string' ? value : ''}
                  tables={fkTables(ownerTable)}
                  disabled={false}
                  error={error}
                  exclude={recordId}
                  onChange={(next) => onChange(next || undefined)}
                />
              ),
            }
          : undefined
      }
      onClose={onClose}
      onSave={async (name, values, more) => {
        if (propose && recordId && record.data) {
          // 앞 모습도 같은 꼴로 맞춰 견준다 — 비어 있던 예/아니오 칸이 「아니오」로 바뀐 것처럼 보이지 않게
          const firstName = nameOf(kind, record.data);
          propose({
            seenVer: record.data.version,
            before: { title: firstName, values: toSave(kind, firstName, start?.values ?? {}) },
            after: { title: name, values: toSave(kind, name, values) },
          });
          onSaved(recordId);
          return;
        }
        const draft = {
          title: name,
          values: toSave(kind, name, values),
          description: more.description,
        };
        if (recordId && more.baseVersion !== undefined) {
          await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
          await refresh();
          onSaved(recordId);
        } else {
          const made = await createRecord(projectId, KINDS[kind], draft, more.requestKey);
          await refresh();
          onSaved(made.id);
        }
      }}
    />
  );
}
