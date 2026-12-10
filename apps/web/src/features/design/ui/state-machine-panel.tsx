import { useId, useRef, useState } from 'react';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { snapshotOf, type KindScreen } from '../../foundation/records';
import { useAllRecords, type WriteOutcome } from '../api/detailed-writes';
import { lines, ORIGIN } from '../model/detailed';
import {
  checkMachine,
  EMPTY_MACHINE,
  machineDraft,
  machineValues,
  usedBy,
  type Errors,
  type MachineDraft,
  type StateDraft,
  type TransitionDraft,
} from '../model/detailed-write';
import { DetailPanel } from './detail-panel';

const INPUT =
  'h-9 w-full min-w-0 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-md text-text-default';

const COMPARE: KindScreen = {
  kind: '상태 전이',
  noun: '상태 전이',
  fields: [{ key: 'stm.table', label: '대상 테이블', type: 'id' }],
  peekFields: [],
  detailFields: [],
  lineArrays: [
    {
      name: 'sts_lines',
      label: '상태',
      emptyText: '',
      columns: [
        { key: 'sts.name', label: '상태' },
        { key: 'sts.start', label: '시작', format: (v) => (v ? '(시작)' : '') },
        { key: 'sts.end', label: '끝', format: (v) => (v ? '(끝)' : '') },
      ],
    },
    {
      name: 'stt_lines',
      label: '전이',
      emptyText: '',
      columns: [
        { key: 'stt.from', label: '출발' },
        { key: 'stt.event', label: '사건' },
        { key: 'stt.to', label: '도착' },
        { key: 'stt.cond', label: '조건' },
        { key: 'stt.perm', label: '필요한 권한' },
      ],
    },
  ],
};

function Problem({ text }: { text: string | undefined }) {
  return text ? (
    <p role="alert" className="text-md text-tone-danger-fg">
      {text}
    </p>
  ) : null;
}

/** 상태 전이 만들기 · 고치기 — 대상 · 대상 테이블 · 상태 줄 · 전이 줄 */
export function StateMachinePanel({
  projectId,
  record,
  onClose,
  onSaved,
  onTrashed,
}: {
  projectId: string;
  /** 없으면 새로 만들기 */
  record?: RecordView;
  onClose: () => void;
  onSaved: (outcome: WriteOutcome) => void;
  onTrashed: () => void;
}) {
  const initial = () => {
    const from = snapshotOf(record);
    return record ? machineDraft(from.title, from.values) : EMPTY_MACHINE;
  };
  const [base, setBase] = useState(record);
  const [start, setStart] = useState<MachineDraft>(initial);
  const [draft, setDraft] = useState<MachineDraft>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const made = useRef(0);
  const radios = useId();
  const permList = useId();
  const tables = useAllRecords(projectId, '테이블');
  const authz = useAllRecords(projectId, '권한 설계');
  const actions = [
    ...new Set(
      (authz.data ?? []).flatMap((row) =>
        lines<{ 'aza.id'?: string }>(snapshotOf(row).values, 'aza_lines').flatMap(
          (line) => line['aza.id'] ?? [],
        ),
      ),
    ),
  ];

  const before = snapshotOf(base).values;
  const dirty =
    draft.title !== start.title ||
    JSON.stringify(machineValues(draft, before)) !== JSON.stringify(machineValues(start, before));

  const change = (next: MachineDraft) => {
    setDraft(next);
    // 검사에 걸린 뒤에는 고칠 때마다 다시 본다
    if (Object.keys(errors).length) setErrors(checkMachine(next));
  };
  const state = (key: string, patch: Partial<StateDraft>) =>
    change({
      ...draft,
      states: draft.states.map((s) => (s.key === key ? { ...s, ...patch } : s)),
    });
  const transition = (key: string, patch: Partial<TransitionDraft>) =>
    change({
      ...draft,
      transitions: draft.transitions.map((x) => (x.key === key ? { ...x, ...patch } : x)),
    });
  const newKey = () => {
    made.current += 1;
    return 'new' + made.current;
  };

  const picks = draft.states.map((s, index) => (
    <option key={s.key} value={s.key}>
      {s.name.trim() || `(이름 없는 상태 ${index + 1})`}
    </option>
  ));

  return (
    <DetailPanel
      projectId={projectId}
      kind="상태 전이"
      heading={base ? `${base.no} 편집` : '상태 전이 만들기'}
      base={base}
      screen={COMPARE}
      mine={() => ({ title: draft.title.trim(), values: machineValues(draft, before) })}
      dirty={dirty}
      check={() => {
        const found = checkMachine(draft);
        setErrors(found);
        return !Object.keys(found).length;
      }}
      onRebase={(latest, next) => {
        const server = snapshotOf(latest);
        setBase(latest);
        setStart(machineDraft(server.title, server.values));
        setDraft(machineDraft(next.title, next.values));
        setErrors({});
      }}
      onSaved={onSaved}
      onTrashed={onTrashed}
      onClose={onClose}
      designIds={{
        title: 'PG-DSN-40-D2:title',
        save: 'PG-DSN-40-D2:b-save',
        cancel: 'PG-DSN-40-D2:b-cancel',
        proposal: 'PG-DSN-40-D2:b-cr',
        trash: 'PG-DSN-40-D2:b-del',
      }}
    >
      <TextField
        label="대상"
        maxLength={500}
        error={errors.title}
        value={draft.title}
        onChange={(event) => change({ ...draft, title: event.target.value })}
      />
      <SelectField
        label="대상 테이블"
        optional
        data-design-id="PG-DSN-40-D2:f-tbl"
        value={draft.table}
        onChange={(event) => change({ ...draft, table: event.target.value })}
      >
        <option value="">미정</option>
        {(tables.data ?? []).map((row) => (
          <option key={row.id} value={row.id}>
            {row.title}
          </option>
        ))}
      </SelectField>

      <fieldset data-design-id="PG-DSN-40-D2:t-state" className="flex flex-col gap-2">
        <legend className="mb-1 font-bold text-text-strong">상태</legend>
        <Problem text={errors.states} />
        {draft.states.map((s, index) => {
          const used = usedBy(draft, s.key);
          const label = `상태 ${index + 1}`;
          return (
            <div key={s.key} role="group" aria-label={label} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`${label} 이름`}
                  data-design-id="PG-DSN-40-D2:f-sname"
                  className={INPUT + ' flex-1 basis-40'}
                  maxLength={200}
                  value={s.name}
                  onChange={(event) => state(s.key, { name: event.target.value })}
                />
                <label className="flex items-center gap-1 text-md">
                  <input
                    type="radio"
                    name={radios}
                    data-design-id="PG-DSN-40-D2:f-start"
                    checked={s.start}
                    onChange={() =>
                      change({
                        ...draft,
                        states: draft.states.map((x) => ({ ...x, start: x.key === s.key })),
                      })
                    }
                  />
                  시작
                </label>
                <label className="flex items-center gap-1 text-md">
                  <input
                    type="checkbox"
                    data-design-id="PG-DSN-40-D2:f-end"
                    checked={s.end}
                    onChange={(event) => state(s.key, { end: event.target.checked })}
                  />
                  끝
                </label>
                <Button
                  aria-label={`${label} 빼기`}
                  disabled={used > 0}
                  onClick={() =>
                    change({ ...draft, states: draft.states.filter((x) => x.key !== s.key) })
                  }
                >
                  빼기
                </Button>
              </div>
              {used > 0 ? (
                <p className="text-sm text-text-muted">
                  전이 {used}개가 이 상태를 가리킵니다 — 전이를 먼저 고치면 뺄 수 있습니다
                </p>
              ) : null}
              <Problem text={errors['state:' + s.key]} />
            </div>
          );
        })}
        <Button
          className="self-start"
          data-design-id="PG-DSN-40-D2:b-sadd"
          onClick={() =>
            change({
              ...draft,
              states: [
                ...draft.states,
                { key: newKey(), name: '', start: !draft.states.length, end: false },
              ],
            })
          }
        >
          상태 줄 더하기
        </Button>
      </fieldset>

      <fieldset data-design-id="PG-DSN-40-D2:t-tr" className="flex flex-col gap-2">
        <legend className="mb-1 font-bold text-text-strong">전이</legend>
        <Problem text={errors.transitions} />
        <datalist id={permList}>
          {actions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        {draft.transitions.map((x, index) => {
          const label = `전이 ${index + 1}`;
          return (
            <div
              key={x.key}
              role="group"
              aria-label={label}
              className="flex flex-col gap-2 rounded-md border border-surface-border p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-text-muted">
                  {label}
                  {x.no ? ` · ${x.no}` : ''}
                </span>
                <Button
                  aria-label={`${label} 빼기`}
                  onClick={() =>
                    change({
                      ...draft,
                      transitions: draft.transitions.filter((y) => y.key !== x.key),
                    })
                  }
                >
                  빼기
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <SelectField
                  label="출발 상태"
                  data-design-id="PG-DSN-40-D2:f-from"
                  error={errors['from:' + x.key]}
                  value={x.from}
                  onChange={(event) => transition(x.key, { from: event.target.value })}
                >
                  <option value="">고르기</option>
                  <option value={ORIGIN}>시작점</option>
                  {picks}
                </SelectField>
                <SelectField
                  label="도착 상태"
                  data-design-id="PG-DSN-40-D2:f-to"
                  error={errors['to:' + x.key]}
                  value={x.to}
                  onChange={(event) => transition(x.key, { to: event.target.value })}
                >
                  <option value="">고르기</option>
                  {picks}
                </SelectField>
              </div>
              <TextField
                label="사건"
                data-design-id="PG-DSN-40-D2:f-ev"
                maxLength={500}
                error={errors['event:' + x.key]}
                value={x.event}
                onChange={(event) => transition(x.key, { event: event.target.value })}
              />
              <TextField
                label="조건"
                optional
                data-design-id="PG-DSN-40-D2:f-cond"
                maxLength={20000}
                error={errors['cond:' + x.key]}
                value={x.cond}
                onChange={(event) => transition(x.key, { cond: event.target.value })}
              />
              <TextField
                label="필요한 권한"
                optional
                data-design-id="PG-DSN-40-D2:f-perm"
                maxLength={200}
                list={permList}
                value={x.perm}
                onChange={(event) => transition(x.key, { perm: event.target.value })}
              />
            </div>
          );
        })}
        <Button
          className="self-start"
          data-design-id="PG-DSN-40-D2:b-tadd"
          disabled={!draft.states.length}
          onClick={() =>
            change({
              ...draft,
              transitions: [
                ...draft.transitions,
                { key: newKey(), from: '', to: '', event: '', cond: '', perm: '' },
              ],
            })
          }
        >
          전이 줄 더하기
        </Button>
      </fieldset>
    </DetailPanel>
  );
}
