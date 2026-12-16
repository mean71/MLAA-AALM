import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
  type FieldValues,
} from '../../foundation/records';
import {
  CONSTRAINT_DEFAULTS,
  constraintScreen,
  DRIVER_IDS,
  SCENARIO_DEFAULTS,
  scenarioScreen,
} from '../model/write-screens';
import { fieldProblem, WithRecord } from './write-parts';

/** 쓰는 갈래 — 시나리오와 제약은 칸이 달라 따로 연다 */
export type DriverKind = 'scenario' | 'constraint';

/** 기록 종류 이름 */
export const DRIVER_RECORD: Record<DriverKind, '품질 속성 시나리오' | '제약'> = {
  scenario: '품질 속성 시나리오',
  constraint: '제약',
};

/** 한 갈래의 칸만 남긴다 — 쓰다가 갈래를 바꾸면 다른 갈래의 값은 버린다 */
function only(prefix: 'qas.' | 'cns.', values: FieldValues): FieldValues {
  return Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith(prefix)));
}

/**
 * 품질 속성 시나리오 · 제약 쓰기 옆 패널 — 무엇을 적는지(갈래)는 새로 만들 때 고르고 고치는 중에는 바꿀 수 없다.
 * 목표치를 적었으면 단위도 적어야 하고, 시나리오는 자극과 응답을 비울 수 없다. 제약은 설명을 비울 수 없다.
 */
export function DriverWritePanel({
  projectId,
  kind,
  recordId,
  onKind,
  onClose,
  onSaved,
}: {
  projectId: string;
  kind: DriverKind;
  /** 없으면 새로 만들기 */
  recordId?: string;
  onKind: (kind: DriverKind) => void;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const scenario = kind === 'scenario';
  return (
    <WithRecord recordId={recordId} failure="고칠 기록을 불러오지 못했습니다">
      {(record) => {
        const start = recordId ? snapshotOf(record) : undefined;
        return (
          <RecordEditor
            key={recordId ?? 'new'}
            screen={scenario ? scenarioScreen() : constraintScreen()}
            title={
              (recordId ? '편집' : '더하기') + ' — ' + (scenario ? '품질 속성 시나리오' : '제약')
            }
            initialTitle={start?.title}
            initialValues={start?.values ?? { ...SCENARIO_DEFAULTS, ...CONSTRAINT_DEFAULTS }}
            afterName={
              recordId ? undefined : (
                <fieldset data-design-id={DRIVER_IDS.kind} className="flex flex-wrap gap-4 text-md">
                  <legend className="mb-1 font-semibold text-text-strong">무엇을 적나</legend>
                  {(['scenario', 'constraint'] as const).map((value) => (
                    <label key={value} className="flex items-center gap-1">
                      <input
                        type="radio"
                        name="driver-kind"
                        checked={kind === value}
                        onChange={() => onKind(value)}
                      />
                      {DRIVER_RECORD[value]}
                    </label>
                  ))}
                </fieldset>
              )
            }
            initialDescription={start?.description}
            baseVersion={
              recordId ? (record as { version?: number } | undefined)?.version : undefined
            }
            readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
            submitLabel="저장"
            bodyRequired={!scenario}
            number={recordId ? (record as { no?: string } | undefined)?.no : undefined}
            designIds={{
              no: DRIVER_IDS.no,
              name: DRIVER_IDS.title,
              body: DRIVER_IDS.desc,
              save: DRIVER_IDS.save,
              cancel: DRIVER_IDS.cancel,
            }}
            onClose={onClose}
            onSave={async (name, values, more) => {
              if (scenario) {
                const target = String(values['qas.target'] ?? '').trim();
                if (target && !String(values['qas.unit'] ?? '').trim())
                  throw fieldProblem('/field_values/qas.unit', '목표치의 단위를 적어 주세요');
                // 수로 적는 칸 — 이미 적혀 있던 글(옛 자료)은 건드리지 않았으면 그대로 둔다
                const numeric = (key: string) => {
                  const value = String(values[key] ?? '').trim();
                  return (
                    !value ||
                    value === String(more.before.values[key] ?? '').trim() ||
                    /^-?\d+(\.\d+)?$/.test(value)
                  );
                };
                if (!numeric('qas.target'))
                  throw fieldProblem('/field_values/qas.target', '목표치는 수로 적어 주세요');
                if (!numeric('qas.baseline'))
                  throw fieldProblem('/field_values/qas.baseline', '실측값은 잰 수로 적어 주세요');
              } else if (!(more.description ?? '').trim())
                throw fieldProblem('/description', '무엇을 지켜야 하는지 적어 주세요');
              const draft = {
                title: name,
                values: only(scenario ? 'qas.' : 'cns.', values),
                description: more.description,
              };
              if (recordId && more.baseVersion !== undefined) {
                await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
                await refresh();
                onSaved(recordId);
              } else {
                const made = await createRecord(
                  projectId,
                  DRIVER_RECORD[kind],
                  draft,
                  more.requestKey,
                );
                await refresh();
                onSaved(made.id);
              }
            }}
          />
        );
      }}
    </WithRecord>
  );
}
