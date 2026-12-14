import { useEffect, useRef } from 'react';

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
import { useRecordChoices } from '../api/interfaces';
import { apiScreen } from '../model/api-screen';

/** 인터페이스(API)를 쓸 수 있는가 — 종류의 쓰기 행위가 내 유효 행위에 있을 때. 모르면 거짓 */
export function useCanWriteApi(projectId: string): boolean {
  const permissions = useProjectPermissions(projectId);
  return canWriteKind(permissions.data, 'API');
}

/** API 화면 정의와 고를 거리 — 오류 코드 · 아키텍처 요소의 이름표를 함께 만든다 */
export function useApiScreen(projectId: string) {
  const errors = useRecordChoices(projectId, '오류 코드');
  const elements = useRecordChoices(projectId, '아키텍처 요소');
  const names = new Map([...(errors.data ?? []), ...(elements.data ?? [])]);
  return {
    screen: apiScreen(names),
    choices: {
      'api.module': elements.data ?? [],
      ape_lines: errors.data ?? [],
    },
  };
}

/**
 * 인터페이스(API) 쓰기 옆 패널 — 공통 편집 틀(RecordEditor)에 API 화면 정의를 넣어 만든다.
 * 새로 만들기면 빈 양식, 고치기면 그 기록의 지금 판(칸 · 오류 코드 줄)을 읽어 연다.
 * 저장 충돌(그 사이 다른 저장)은 공통 틀이 지금 판을 다시 읽어 견줘 보인다.
 */
export function ApiWritePanel({
  projectId,
  recordId,
  onClose,
  onSaved,
  focus,
}: {
  projectId: string;
  /** 없으면 새로 만들기 */
  recordId?: string;
  /** 열 때 그 자리로 — errors: 오류 코드 줄(고르기 칸) */
  focus?: 'errors';
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { screen, choices } = useApiScreen(projectId);
  const refresh = useRecordWriteRefresh(projectId);
  const record = useRecord(
    { path: { record_id: recordId ?? '' } },
    { enabled: !!recordId, retry: false },
  );
  const box = useRef<HTMLDivElement>(null);
  const ready = !recordId || Boolean(record.data);
  useEffect(() => {
    if (focus !== 'errors' || !ready) return;
    // 오류 코드 줄은 편집 틀의 고르기 칸(legend 「오류 코드」) — 그 칸으로 내리고 첫 입력에 초점
    const set = [...(box.current?.querySelectorAll('fieldset') ?? [])].find((node) =>
      node.querySelector('legend')?.textContent?.startsWith('오류 코드'),
    );
    set?.scrollIntoView({ block: 'center' });
    set?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  }, [focus, ready]);
  if (recordId && record.isError && !record.data)
    return (
      <ErrorState
        error={record.error}
        title="고칠 인터페이스를 불러오지 못했습니다"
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
    <div ref={box} className="contents">
      <RecordEditor
        key={recordId ?? 'new'}
        screen={screen}
        title={recordId ? '인터페이스 고치기' : '경로 더하기'}
        initialTitle={start?.title}
        initialValues={start?.values ?? { 'api.method': 'GET' }}
        baseVersion={recordId ? record.data?.version : undefined}
        readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
        choices={choices}
        submitLabel="저장"
        designIds={{
          name: 'PG-DSN-31-T1:f-name',
          save: 'PG-DSN-31-T1:b-save',
          cancel: 'PG-DSN-31-T1:b-cancel',
        }}
        onClose={onClose}
        onSave={async (title, values, more) => {
          const draft = { title, values };
          if (recordId && more.baseVersion !== undefined) {
            await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
            await refresh();
            onSaved(recordId);
          } else {
            const made = await createRecord(projectId, 'API', draft, more.requestKey);
            await refresh();
            onSaved(made.id);
          }
        }}
      />
    </div>
  );
}
