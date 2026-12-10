import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { getProjectsProjectIdRecordsOptions } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { useRecord } from '../../../../shared/api/use-record';
import { Button } from '../../../../shared/ui/base/button';
import { TextField } from '../../../../shared/ui/base/field';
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
import {
  apiFieldScreen,
  fieldValuesToSave,
  newFieldValues,
  sideOfLoc,
  type FieldSide,
} from '../model/api-field-screen';

/** 원천 컬럼을 한 번에 받는 줄 수 — 컬럼은 수천 건이라 찾기로 좁혀 쪽마다 받는다 */
const COLUMN_PAGE = 25;
type Choice = readonly [string, string];

/**
 * 원천 컬럼 고를 거리 — 찾는 말로 좁혀 쪽마다 받고, 받은 것은 모아 둔다(고른 컬럼이 찾는 말을 바꿔도 남게).
 * 지금 이어진 컬럼은 처음부터 고를 거리에 넣는다.
 */
function useColumnChoices(projectId: string, picked: Choice | undefined) {
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState({ q: '', page: 1 });
  const [seen, setSeen] = useState<Map<string, string>>(() => new Map(picked ? [picked] : []));
  const found = useQuery({
    ...getProjectsProjectIdRecordsOptions({
      path: { project_id: projectId },
      query: {
        kind: '컬럼',
        sort: 'no',
        page: asked.page,
        size: COLUMN_PAGE,
        ...(asked.q ? { q: asked.q } : {}),
      },
    }),
    select: (data) => ({
      total: data.total ?? 0,
      items: (data.items ?? []).map(
        (item) => [item.id, `${item.no} ${item.title ?? ''}`.trim()] as const,
      ),
    }),
  });
  // 받은 쪽을 모아 둔 것에 더한다 — 그리는 동안 상태를 맞춘다(같은 쪽은 한 번만)
  const [merged, setMerged] = useState<unknown>(null);
  if (found.data && merged !== found.data) {
    setMerged(found.data);
    setSeen((old) => new Map([...old, ...found.data.items]));
  }
  const shown = asked.page * COLUMN_PAGE;
  return {
    typed,
    setTyped,
    search: () => setAsked({ q: typed.trim(), page: 1 }),
    more: () => setAsked((old) => ({ ...old, page: old.page + 1 })),
    total: found.data?.total,
    hasMore: found.data ? shown < found.data.total : false,
    loading: found.isFetching,
    failed: found.isError,
    choices: [...seen.entries()] as Choice[],
  };
}

/**
 * 요청 칸 · 응답 칸 쓰기 옆 패널 — 공통 편집 틀에 API 칸 화면 정의를 넣어 만든다.
 * 칸 이름은 기록의 이름으로 묻는다. 원천 컬럼은 위의 찾기로 좁힌 뒤 양식에서 고른다.
 */
export function ApiFieldWritePanel({
  projectId,
  apiId,
  apiLabel,
  side,
  recordId,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** 칸이 딸린 인터페이스 */
  apiId: string;
  apiLabel: string;
  /** 새 칸이 놓일 쪽 — 고칠 때는 그 칸의 위치에서 읽는다 */
  side: FieldSide;
  /** 없으면 새로 만들기 */
  recordId?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const record = useRecord(
    { path: { record_id: recordId ?? '' } },
    { enabled: !!recordId, retry: false },
  );
  if (recordId && record.isError && !record.data)
    return (
      <ErrorState
        error={record.error}
        title="고칠 칸을 불러오지 못했습니다"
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
    <FieldForm
      key={recordId ?? 'new-' + side}
      projectId={projectId}
      apiId={apiId}
      apiLabel={apiLabel}
      side={start ? sideOfLoc(start.values['apf.loc']) : side}
      recordId={recordId}
      start={start}
      version={recordId ? record.data?.version : undefined}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function FieldForm({
  projectId,
  apiId,
  apiLabel,
  side,
  recordId,
  start,
  version,
  onClose,
  onSaved,
}: {
  projectId: string;
  apiId: string;
  apiLabel: string;
  side: FieldSide;
  recordId?: string;
  start?: ReturnType<typeof snapshotOf>;
  version?: number;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const pickedId = start?.values['apf.src'];
  const columns = useColumnChoices(
    projectId,
    typeof pickedId === 'string' ? [pickedId, '지금 이어진 컬럼'] : undefined,
  );
  const names = new Map<string, string>([[apiId, apiLabel], ...columns.choices]);
  const noun = side === 'request' ? '요청 칸' : '응답 칸';
  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <section
        aria-label="원천 컬럼 찾기"
        className="rounded-card border border-surface-border bg-surface-raised p-4"
      >
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            columns.search();
          }}
        >
          <div className="min-w-0 flex-1">
            <TextField
              label="원천 컬럼 찾기"
              optional
              value={columns.typed}
              onChange={(event) => columns.setTyped(event.target.value)}
              hint="컬럼 이름이나 번호로 찾으면 아래 양식의 「원천 컬럼」에서 고를 수 있습니다"
            />
          </div>
          <Button type="submit" disabled={columns.loading}>
            찾기
          </Button>
        </form>
        <p role="status" className="mt-2 text-sm text-text-muted">
          {columns.failed
            ? '컬럼을 불러오지 못했습니다 — 다시 찾아 주세요'
            : columns.total === undefined
              ? '컬럼을 불러오는 중'
              : columns.total === 0
                ? '맞는 컬럼이 없습니다 — 데이터 설계에서 컬럼을 먼저 만들거나 계산 규칙을 적습니다'
                : `맞는 컬럼 ${columns.total}개 가운데 고를 거리에 ${columns.choices.length}개`}
          {columns.hasMore ? (
            <>
              {' '}
              <Button disabled={columns.loading} onClick={columns.more}>
                {COLUMN_PAGE}개 더 받기
              </Button>
            </>
          ) : null}
        </p>
      </section>
      <RecordEditor
        screen={apiFieldScreen(side, names)}
        title={recordId ? noun + ' 고치기' : noun + ' 더하기'}
        initialTitle={start?.title}
        initialDescription={start?.description}
        initialValues={start?.values ?? newFieldValues(apiId, side)}
        baseVersion={version}
        readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
        choices={{ 'apf.src': columns.choices }}
        submitLabel="저장"
        designIds={{
          name: 'PG-DSN-31-T1:f-cname',
          save: 'PG-DSN-31-T1:b-csave',
          cancel: 'PG-DSN-31-T1:b-ccancel',
        }}
        onClose={onClose}
        onSave={async (title, values, more) => {
          const draft = {
            title,
            description: more.description,
            values: fieldValuesToSave(title, values),
          };
          if (recordId && more.baseVersion !== undefined) {
            await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
            await refresh();
            onSaved(recordId);
          } else {
            const made = await createRecord(projectId, 'API 칸', draft, more.requestKey);
            await refresh();
            onSaved(made.id);
          }
        }}
      />
    </div>
  );
}
