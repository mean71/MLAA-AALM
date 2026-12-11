import { useState } from 'react';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { TextareaField } from '../../../shared/ui/base/field';
import { snapshotOf, type KindScreen } from '../../foundation/records';
import type { WriteOutcome } from '../api/detailed-writes';
import { moduleValues } from '../model/module-spec';
import { DetailPanel } from './detail-panel';

/** 글자 수 한계 — 서버 종류 정의(아키텍처 요소의 책임 · 명세 글)와 같다 */
const MAX = 20000;

/** 저장 충돌에서 견줄 칸 — 이 패널이 고치는 두 칸 */
const COMPARE: KindScreen = {
  kind: '아키텍처 요소',
  noun: '모듈',
  fields: [
    { key: 'ael.resp', label: '책임', type: 'text', multiline: true, max: MAX },
    { key: 'ael.spec', label: '명세 글', type: 'text', multiline: true, max: MAX },
  ],
  peekFields: [],
  detailFields: [],
  lineArrays: [],
};

function text(values: Record<string, unknown>, key: string): string {
  return typeof values[key] === 'string' ? (values[key] as string) : '';
}

/** 모듈의 책임 · 명세 글 고치기 — 모듈 요소의 다른 칸 · 이름 · 설명은 그대로 둔다. 휴지통 단추는 없다 */
export function ModuleSpecPanel({
  projectId,
  record,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** 모듈 요소 기록 */
  record: RecordView;
  onClose: () => void;
  onSaved: (outcome: WriteOutcome) => void;
}) {
  const [base, setBase] = useState(record);
  const [start, setStart] = useState(() => snapshotOf(record).values);
  const [resp, setResp] = useState(() => text(snapshotOf(record).values, 'ael.resp'));
  const [spec, setSpec] = useState(() => text(snapshotOf(record).values, 'ael.spec'));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const before = snapshotOf(base);
  const dirty = resp !== text(start, 'ael.resp') || spec !== text(start, 'ael.spec');
  const check = () => {
    const found: Record<string, string> = {};
    for (const [key, value] of [
      ['ael.resp', resp],
      ['ael.spec', spec],
    ] as const)
      if (value.length > MAX) found[key] = `${MAX}자 안으로 적어 주세요(지금 ${value.length}자)`;
    setErrors(found);
    return !Object.keys(found).length;
  };

  return (
    <DetailPanel
      projectId={projectId}
      kind="아키텍처 요소"
      heading={`${base.no} 편집`}
      base={base}
      screen={COMPARE}
      mine={() => ({
        title: before.title,
        description: before.description,
        values: moduleValues(before.values, resp, spec),
      })}
      dirty={dirty}
      check={check}
      onRebase={(latest, next) => {
        setBase(latest);
        setStart(snapshotOf(latest).values);
        setResp(text(next.values, 'ael.resp'));
        setSpec(text(next.values, 'ael.spec'));
        setErrors({});
      }}
      onServerErrors={setErrors}
      onSaved={onSaved}
      onClose={onClose}
      designIds={{
        title: 'PG-DSN-40-D5:title',
        save: 'PG-DSN-40-D5:b-save',
        cancel: 'PG-DSN-40-D5:b-cancel',
        proposal: 'PG-DSN-40-D5:b-cr',
      }}
    >
      <TextareaField
        label="책임"
        optional
        rows={4}
        data-design-id="PG-DSN-40-D5:f-resp"
        maxLength={MAX}
        error={errors['ael.resp']}
        value={resp}
        onChange={(event) => setResp(event.target.value)}
      />
      <div className="flex flex-col gap-1">
        <TextareaField
          label="명세 글"
          optional
          rows={10}
          data-design-id="PG-DSN-40-D5:f-spec"
          maxLength={MAX}
          error={errors['ael.spec']}
          value={spec}
          onChange={(event) => setSpec(event.target.value)}
        />
        <p className="text-sm text-text-muted">
          설정 · 관측 · 성능 예산 · 미룬 요구를 여기에 적습니다
        </p>
      </div>
    </DetailPanel>
  );
}
