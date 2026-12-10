import {
  useProjectPermissions,
  canWriteKind,
} from '../../../../shared/api/use-project-permissions';
import { useRecord } from '../../../../shared/api/use-record';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
} from '../../../foundation/records';
import { QUERY_SCREEN } from '../model/query-screen';

/** 조회 정의를 쓸 수 있는가 — 종류의 쓰기 행위가 내 유효 행위에 있을 때. 모르면 거짓 */
export function useCanWriteQuery(projectId: string): boolean {
  const permissions = useProjectPermissions(projectId);
  return canWriteKind(permissions.data, '조회 정의');
}

/**
 * 조회 정의 쓰기 옆 패널 — 공통 편집 틀에 조회 정의 화면 정의를 넣어 만든다.
 * 새로 만들기면 빈 양식, 고치기면 그 기록의 지금 판을 읽어 연다. 저장 충돌은 공통 틀이 견줘 보인다.
 */
export function QueryWritePanel({
  projectId,
  recordId,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** 없으면 새로 만들기 */
  recordId?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const record = useRecord(
    { path: { record_id: recordId ?? '' } },
    { enabled: !!recordId, retry: false },
  );
  if (recordId && record.isError && !record.data)
    return (
      <ErrorState
        error={record.error}
        title="고칠 조회 정의를 불러오지 못했습니다"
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
  return (
    <RecordEditor
      key={recordId ?? 'new'}
      screen={QUERY_SCREEN}
      title={recordId ? '조회 정의 고치기' : '조회 정의 더하기'}
      initialTitle={start?.title}
      initialValues={start?.values}
      baseVersion={recordId ? record.data?.version : undefined}
      readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
      submitLabel="저장"
      onClose={onClose}
      onSave={async (title, values, more) => {
        const draft = { title, values };
        if (recordId && more.baseVersion !== undefined) {
          await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
          await refresh();
          onSaved(recordId);
        } else {
          const made = await createRecord(projectId, '조회 정의', draft, more.requestKey);
          await refresh();
          onSaved(made.id);
        }
      }}
    />
  );
}
