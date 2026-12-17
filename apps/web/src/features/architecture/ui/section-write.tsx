import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
  type FieldValues,
} from '../../foundation/records';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { useSectionRecord } from '../api/write';
import { NA_KEY, SECTION_IDS, sectionScreen } from '../model/write-screens';
import { fieldProblem } from './write-parts';

/**
 * 정의서 절 글 쓰기 옆 패널 — 글 절 하나의 글을 쓰거나, 필요 없는 절이면 「해당 없음」과 까닭을 적는다.
 * 그 절의 글 기록이 있으면 고치고 없으면 만든다(절 번호로 찾는다). 「해당 없음」을 켜고 까닭을 적으면 해당 없음, 글을 적으면 채움, 둘 다 비우면 「미정」으로 보인다.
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
  const startValues: FieldValues = start?.values ?? { 'asc.no': no };
  /** 화면에만 있는 값을 뺀다 */
  const stored = (values: FieldValues) => {
    const rest = { ...values };
    delete rest[NA_KEY];
    return rest;
  };
  return (
    <RecordEditor
      key={recordId ?? 'new-' + no}
      screen={sectionScreen()}
      title={(record ? '절 글 편집' : '절 글 쓰기') + ' — ' + sectionTitle}
      initialTitle={start?.title ?? sectionTitle}
      initialValues={{ ...startValues, [NA_KEY]: !!startValues['asc.na_reason'] }}
      hideName
      afterName={
        <p data-design-id={SECTION_IDS.sec} className="text-md">
          <span className="font-semibold text-text-strong">절</span> {sectionTitle}
        </p>
      }
      shows={(key, values) => key !== 'asc.na_reason' || values[NA_KEY] === true}
      initialDescription={start?.description}
      baseVersion={(record as { version?: number } | undefined)?.version}
      readLatest={
        recordId
          ? async () => {
              // 충돌 때 다시 읽은 값에도 화면에만 있는 값을 채운다 — 비면 까닭이 지워진다
              const latest = (await readLatestRecord(recordId)) as { field_values?: FieldValues };
              const values = latest.field_values ?? {};
              return {
                ...latest,
                field_values: { ...values, [NA_KEY]: !!values['asc.na_reason'] },
              };
            }
          : undefined
      }
      submitLabel="저장"
      designIds={{
        heading: SECTION_IDS.title,
        body: SECTION_IDS.text,
        save: SECTION_IDS.save,
        cancel: SECTION_IDS.cancel,
      }}
      onClose={onClose}
      onSave={async (name, values, more) => {
        const reason =
          values[NA_KEY] === true && typeof values['asc.na_reason'] === 'string'
            ? values['asc.na_reason']
            : '';
        if (values[NA_KEY] === true && !reason.trim())
          throw fieldProblem('/field_values/asc.na_reason', '해당 없음의 까닭을 적어 주세요');
        const text = (more.description ?? '').trim();
        // 해당 없음이면 글은 보이지 않으니 함께 둘 수 없다 — 둘 다 있으면 까닭 칸에 알린다
        if (reason.trim() && text)
          throw fieldProblem(
            '/field_values/asc.na_reason',
            '글과 해당 없음의 까닭을 함께 적을 수 없습니다 — 둘 중 하나만 적어 주세요',
          );
        const draft = {
          title: name,
          values: {
            ...stored(values),
            'asc.no': no,
            ...(reason ? {} : { 'asc.na_reason': undefined }),
          },
          description: more.description,
        };
        if (recordId && more.baseVersion !== undefined) {
          await saveRecord(
            recordId,
            more.baseVersion,
            draft,
            { ...more.before, values: stored(more.before.values) },
            more.requestKey,
          );
        } else {
          await createRecord(projectId, '정의서 절 글', draft, more.requestKey);
        }
        await refresh();
        onSaved();
      }}
    />
  );
}
