import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
} from '../../foundation/records';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { useSectionRecord } from '../api/write';
import { SECTION_IDS, sectionScreen } from '../model/write-screens';
import { fieldProblem } from './write-parts';

/**
 * 정의서 절 글 쓰기 옆 패널 — 글 절 하나의 글을 쓰거나, 필요 없는 절이면 「해당 없음」과 까닭을 적는다.
 * 그 절의 글 기록이 있으면 고치고 없으면 만든다(절 번호로 찾는다). 까닭을 적으면 해당 없음, 글을 적으면 채움, 둘 다 비우면 「미정」으로 보인다.
 * 글과 까닭을 함께 적을 수는 없다 — 해당 없음이면 글은 보이지 않기 때문이다.
 */
export function SectionWritePanel({
  projectId,
  no,
  sectionTitle,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** 절 번호(1 ~ 12) */
  no: number;
  /** 절 이름 — 「1 소개와 목표」 */
  sectionTitle: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const found = useSectionRecord(projectId, no, true);
  if (found.pending)
    return (
      <div role="status" aria-label="불러오는 중" className="w-full p-4">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  const record = found.record;
  const recordId = (record as { id?: string } | undefined)?.id;
  const start = record ? snapshotOf(record) : undefined;
  return (
    <RecordEditor
      key={recordId ?? 'new-' + no}
      screen={sectionScreen()}
      title={(record ? '절 글 고치기' : '절 글 쓰기') + ' — ' + sectionTitle}
      initialTitle={start?.title ?? sectionTitle}
      initialValues={start?.values ?? { 'asc.no': no }}
      initialDescription={start?.description}
      baseVersion={(record as { version?: number } | undefined)?.version}
      readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
      submitLabel="저장"
      designIds={{ name: SECTION_IDS.sec, save: SECTION_IDS.save, cancel: SECTION_IDS.cancel }}
      onClose={onClose}
      onSave={async (name, values, more) => {
        const reason = typeof values['asc.na_reason'] === 'string' ? values['asc.na_reason'] : '';
        const text = (more.description ?? '').trim();
        // 해당 없음이면 글은 보이지 않으니 함께 둘 수 없다 — 둘 다 있으면 까닭 칸에 알린다
        if (reason.trim() && text)
          throw fieldProblem(
            '/field_values/asc.na_reason',
            '글과 해당 없음의 까닭을 함께 적을 수 없습니다 — 둘 중 하나만 적어 주세요',
          );
        const draft = {
          title: name,
          values: { ...values, 'asc.no': no },
          description: more.description,
        };
        if (recordId && more.baseVersion !== undefined) {
          await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
        } else {
          await createRecord(projectId, '정의서 절 글', draft, more.requestKey);
        }
        await refresh();
        onSaved();
      }}
    />
  );
}
