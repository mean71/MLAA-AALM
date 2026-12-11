import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
} from '../../foundation/records';
import { useAllElements } from '../api/write';
import { relationScreen, RELATION_IDS } from '../model/write-screens';
import { fieldProblem, WithRecord } from './write-parts';

/**
 * 통신 관계 쓰기 옆 패널 — 출발 · 도착은 요소 기록만 고른다(이름으로 적지 않는다).
 * 출발과 도착이 같거나, 같은 출발 · 도착 · 주고받는 것의 관계가 이미 있으면 저장 전에 막는다.
 * 요소가 하나도 없으면 먼저 요소를 더하라고 안내한다.
 */
export function RelationWritePanel({
  projectId,
  recordId,
  initialFrom,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** 없으면 새로 만들기 */
  recordId?: string;
  /** 새로 만들 때 미리 고를 출발 요소 */
  initialFrom?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  return (
    <WithRecord recordId={recordId} failure="고칠 관계를 불러오지 못했습니다">
      {(record) => (
        <RelationForm
          projectId={projectId}
          recordId={recordId}
          record={record}
          initialFrom={initialFrom}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </WithRecord>
  );
}

function RelationForm({
  projectId,
  recordId,
  record,
  initialFrom,
  onClose,
  onSaved,
}: {
  projectId: string;
  recordId?: string;
  record: object | undefined;
  initialFrom?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const { elements, relations, loading } = useAllElements(projectId);
  const start = recordId ? snapshotOf(record) : undefined;
  const names = new Map(elements.map((e) => [e.id, `${e.no} ${e.title}`.trim()]));
  const choices = [...names.entries()] as Array<readonly [string, string]>;
  if (!loading && elements.length < 2)
    return (
      <aside
        aria-label="관계 더하기"
        className="w-full rounded-card border border-surface-border bg-surface-raised p-4"
      >
        <p role="status" className="text-md text-text-default">
          관계를 이으려면 요소가 둘 이상 있어야 합니다 — 요소를 먼저 더해 주세요
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 rounded-md border border-surface-border-strong px-3 py-1 text-md hover:bg-state-hover"
        >
          닫기
        </button>
      </aside>
    );
  return (
    <RecordEditor
      key={recordId ?? 'new'}
      screen={relationScreen(names)}
      title={recordId ? '관계 편집' : '관계 더하기'}
      initialTitle={start?.title ?? '통신 관계'}
      initialValues={
        start?.values ?? {
          'arl.kind': '통신',
          'arl.dir': '한쪽',
          ...(initialFrom ? { 'arl.from': initialFrom } : {}),
        }
      }
      initialDescription={start?.description}
      baseVersion={recordId ? (record as { version?: number } | undefined)?.version : undefined}
      readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
      choices={{ 'arl.from': choices, 'arl.to': choices }}
      submitLabel="저장"
      hideName
      designIds={{ name: RELATION_IDS.title, save: RELATION_IDS.save, cancel: RELATION_IDS.cancel }}
      onClose={onClose}
      onSave={async (name, values, more) => {
        if (values['arl.from'] === values['arl.to'])
          throw fieldProblem('/field_values/arl.to', '출발과 도착이 같습니다');
        if (
          relations.some(
            (relation) =>
              relation.id !== recordId &&
              relation.from_id === values['arl.from'] &&
              relation.to_id === values['arl.to'] &&
              (relation.what ?? '') === String(values['arl.what'] ?? ''),
          )
        )
          throw fieldProblem('/field_values/arl.from', '같은 관계가 이미 있습니다');
        const draft = { title: name, values: { ...values, 'arl.kind': '통신' } };
        if (recordId && more.baseVersion !== undefined) {
          await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
          await refresh();
          onSaved(recordId);
        } else {
          const made = await createRecord(projectId, '아키텍처 관계', draft, more.requestKey);
          await refresh();
          onSaved(made.id);
        }
      }}
    />
  );
}
