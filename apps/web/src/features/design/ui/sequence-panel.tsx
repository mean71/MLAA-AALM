import { useId, useRef, useState } from 'react';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { snapshotOf, type KindScreen } from '../../foundation/records';
import { useAllRecords, type WriteOutcome } from '../api/detailed-writes';
import type { Errors, Values } from '../model/detailed-write';
import {
  checkSequence,
  EMPTY_SEQUENCE,
  FRAGMENT_KINDS,
  messagesUsing,
  moveMessage,
  moveParticipant,
  outerOf,
  PARTICIPANT_KINDS,
  removeMessage,
  sequenceDraft,
  sequenceValues,
  type Fragment,
  type Message,
  type SequenceDraft,
} from '../model/sequence';
import { DetailPanel } from './detail-panel';

const BOX = 'flex flex-col gap-2 rounded-md border border-surface-border p-2';

/** 저장 충돌에서 견줄 칸 — 가리키는 요소 · API는 이름으로 */
function compare(nameOf: (id: unknown) => string): KindScreen {
  const yes = (word: string) => (v: unknown) => (v ? word : '');
  return {
    kind: '시퀀스',
    noun: '시퀀스',
    fields: [],
    peekFields: [],
    detailFields: [],
    lineArrays: [
      {
        name: 'sqp_lines',
        label: '참여자',
        emptyText: '',
        columns: [
          { key: 'sqp.no', label: '차례' },
          { key: 'sqp.el', label: '참여자', format: nameOf },
        ],
      },
      {
        name: 'sqm_lines',
        label: '메시지',
        emptyText: '',
        columns: [
          { key: 'sqm.no', label: '순서' },
          { key: 'sqm.from', label: '보내는 차례' },
          { key: 'sqm.to', label: '받는 차례' },
          { key: 'sqm.text', label: '내용' },
          { key: 'sqm.api', label: 'API', format: nameOf },
          { key: 'sqm.sync', label: '동기', format: yes('동기') },
          { key: 'sqm.reply', label: '응답', format: yes('응답') },
        ],
      },
      {
        name: 'sqf_lines',
        label: '조각',
        emptyText: '',
        columns: [
          { key: 'sqf.kind', label: '종류' },
          { key: 'sqf.cond', label: '조건' },
          { key: 'sqf.first', label: '처음' },
          { key: 'sqf.last', label: '끝' },
        ],
      },
    ],
  };
}

function Problem({ text }: { text: string | undefined }) {
  return text ? (
    <p role="alert" className="text-md text-tone-danger-fg">
      {text}
    </p>
  ) : null;
}

/** 줄의 위로 · 아래로 · 빼기 */
function LineButtons({
  label,
  index,
  count,
  move,
  remove,
  blocked,
}: {
  label: string;
  index: number;
  count: number;
  move?: (delta: number) => void;
  remove: () => void;
  blocked?: boolean;
}) {
  return (
    <span className="flex gap-1">
      {move ? (
        <>
          <Button aria-label={`${label} 위로`} disabled={index === 0} onClick={() => move(-1)}>
            ↑
          </Button>
          <Button
            aria-label={`${label} 아래로`}
            disabled={index === count - 1}
            onClick={() => move(1)}
          >
            ↓
          </Button>
        </>
      ) : null}
      <Button aria-label={`${label} 빼기`} disabled={blocked} onClick={remove}>
        빼기
      </Button>
    </span>
  );
}

/** 시퀀스 만들기 · 고치기 — 이름 · 참여자 줄 · 메시지 줄 · 조각 줄. 순번은 줄 차례다 */
export function SequencePanel({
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
    return record ? sequenceDraft(from.title, from.values) : EMPTY_SEQUENCE;
  };
  const [base, setBase] = useState(record);
  const [start, setStart] = useState<SequenceDraft>(initial);
  const [draft, setDraft] = useState<SequenceDraft>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [adding, setAdding] = useState('');
  const made = useRef(0);
  const radios = useId();
  const elements = useAllRecords(projectId, '아키텍처 요소');
  const apis = useAllRecords(projectId, 'API');

  const kindOf = (row: RecordView) => String((snapshotOf(row).values as Values)['ael.kind'] ?? '');
  const people = (elements.data ?? []).filter((row) =>
    (PARTICIPANT_KINDS as readonly string[]).includes(kindOf(row)),
  );
  const titles = new Map(
    [...(elements.data ?? []), ...(apis.data ?? [])].map((row) => [row.id, row.title ?? row.no]),
  );
  const elementKind = (id: string) => {
    const found = (elements.data ?? []).find((row) => row.id === id);
    return found ? kindOf(found) : '';
  };
  const nameOf = (id: unknown) => titles.get(String(id)) ?? (id ? '(없는 기록)' : '');
  const participantName = (key: string) => {
    const index = draft.participants.findIndex((p) => p.key === key);
    return index < 0 ? '' : nameOf(draft.participants[index]!.el);
  };

  const before = snapshotOf(base).values;
  const dirty =
    draft.title !== start.title ||
    JSON.stringify(sequenceValues(draft, before)) !== JSON.stringify(sequenceValues(start, before));

  const change = (next: SequenceDraft) => {
    setDraft(next);
    // 검사에 걸린 뒤에는 고칠 때마다 다시 본다
    if (Object.keys(errors).length) setErrors(checkSequence(next));
  };
  const message = (key: string, patch: Partial<Message>) =>
    change({
      ...draft,
      messages: draft.messages.map((m) => (m.key === key ? { ...m, ...patch } : m)),
    });
  const fragment = (key: string, patch: Partial<Fragment>) =>
    change({
      ...draft,
      fragments: draft.fragments.map((f) => (f.key === key ? { ...f, ...patch } : f)),
    });
  const newKey = () => {
    made.current += 1;
    return 'new' + made.current;
  };
  const taken = new Set(draft.participants.map((p) => p.el));
  const positions = draft.messages.map((m, index) => (
    <option key={m.key} value={index + 1}>
      {index + 1}. {m.text.slice(0, 30)}
    </option>
  ));

  return (
    <DetailPanel
      projectId={projectId}
      kind="시퀀스"
      heading={base ? `${base.no} 편집` : '시퀀스 만들기'}
      base={base}
      screen={compare(nameOf)}
      mine={() => ({ title: draft.title.trim(), values: sequenceValues(draft, before) })}
      dirty={dirty}
      check={() => {
        const found = checkSequence(draft);
        setErrors(found);
        return !Object.keys(found).length;
      }}
      onRebase={(latest, next) => {
        const server = snapshotOf(latest);
        setBase(latest);
        setStart(sequenceDraft(server.title, server.values));
        setDraft(sequenceDraft(next.title, next.values));
        setErrors({});
      }}
      onSaved={onSaved}
      onTrashed={onTrashed}
      onClose={onClose}
      designIds={{
        title: 'PG-DSN-40-D1:title',
        save: 'PG-DSN-40-D1:b-save',
        cancel: 'PG-DSN-40-D1:b-cancel',
        proposal: 'PG-DSN-40-D1:b-cr',
        trash: 'PG-DSN-40-D1:b-del',
      }}
    >
      <TextField
        label="이름"
        data-design-id="PG-DSN-40-D1:f-name"
        maxLength={500}
        error={errors.title}
        value={draft.title}
        onChange={(event) => change({ ...draft, title: event.target.value })}
      />

      <fieldset data-design-id="PG-DSN-40-D1:t-part" className="flex flex-col gap-2">
        <legend className="mb-1 font-bold text-text-strong">참여자 — 그림의 왼쪽부터</legend>
        {draft.participants.map((p, index) => {
          const label = `참여자 ${index + 1}`;
          const used = messagesUsing(draft, p.key);
          return (
            <div key={p.key} role="group" aria-label={label} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-md">
                  {index + 1}. {nameOf(p.el)}
                  <span className="text-text-muted"> · {elementKind(p.el)}</span>
                </span>
                <LineButtons
                  label={label}
                  index={index}
                  count={draft.participants.length}
                  move={(delta) => change(moveParticipant(draft, index, delta))}
                  blocked={used > 0}
                  remove={() =>
                    change({
                      ...draft,
                      participants: draft.participants.filter((x) => x.key !== p.key),
                    })
                  }
                />
              </div>
              {used > 0 ? (
                <p className="text-sm text-text-muted">
                  메시지 {used}개가 이 참여자를 씁니다 — 메시지를 먼저 고치면 뺄 수 있습니다
                </p>
              ) : null}
            </div>
          );
        })}
        <div className="flex flex-wrap items-end gap-2">
          <SelectField
            label="더할 참여자"
            data-design-id="PG-DSN-40-D1:f-part"
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
          >
            <option value="">고르기</option>
            {PARTICIPANT_KINDS.map((kind) => (
              <optgroup key={kind} label={kind}>
                {people
                  .filter((row) => kindOf(row) === kind && !taken.has(row.id))
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </SelectField>
          <Button
            data-design-id="PG-DSN-40-D1:b-padd"
            disabled={!adding}
            onClick={() => {
              change({
                ...draft,
                participants: [...draft.participants, { key: newKey(), el: adding }],
              });
              setAdding('');
            }}
          >
            참여자 줄 더하기
          </Button>
        </div>
        {elements.data && !people.length ? (
          <p className="text-sm text-text-muted">
            고를 참여자가 없습니다 — 아키텍처 설계에 사람 · 컨테이너 · 바깥 시스템을 먼저 적습니다
          </p>
        ) : null}
      </fieldset>

      <fieldset data-design-id="PG-DSN-40-D1:t-msg" className="flex flex-col gap-2">
        <legend className="mb-1 font-bold text-text-strong">메시지</legend>
        <Problem text={errors.messages} />
        {draft.messages.map((m, index) => {
          const label = `메시지 ${index + 1}`;
          const choices = (
            <>
              <option value="">고르기</option>
              {draft.participants.map((p) => (
                <option key={p.key} value={p.key}>
                  {participantName(p.key)}
                </option>
              ))}
            </>
          );
          return (
            <div key={m.key} role="group" aria-label={label} className={BOX}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-text-muted">{label}</span>
                <LineButtons
                  label={label}
                  index={index}
                  count={draft.messages.length}
                  move={(delta) => change(moveMessage(draft, index, delta))}
                  remove={() => change(removeMessage(draft, index))}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <SelectField
                  label="보내는 참여자"
                  data-design-id="PG-DSN-40-D1:f-from"
                  error={errors['from:' + m.key]}
                  value={m.from}
                  onChange={(event) => message(m.key, { from: event.target.value })}
                >
                  {choices}
                </SelectField>
                <SelectField
                  label="받는 참여자"
                  data-design-id="PG-DSN-40-D1:f-to"
                  error={errors['to:' + m.key]}
                  value={m.to}
                  onChange={(event) => message(m.key, { to: event.target.value })}
                >
                  {choices}
                </SelectField>
              </div>
              <TextField
                label="내용"
                data-design-id="PG-DSN-40-D1:f-text"
                maxLength={20000}
                error={errors['text:' + m.key]}
                value={m.text}
                onChange={(event) => message(m.key, { text: event.target.value })}
              />
              <SelectField
                label="API"
                optional
                data-design-id="PG-DSN-40-D1:f-api"
                value={m.api}
                onChange={(event) => message(m.key, { api: event.target.value })}
              >
                <option value="">해당 없음</option>
                {(apis.data ?? []).map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.title}
                  </option>
                ))}
              </SelectField>
              <div className="flex flex-wrap items-center gap-3 text-md">
                {[true, false].map((sync) => (
                  <label key={String(sync)} className="flex items-center gap-1">
                    <input
                      type="radio"
                      name={radios + m.key}
                      data-design-id="PG-DSN-40-D1:f-sync"
                      checked={m.sync === sync}
                      onChange={() => message(m.key, { sync })}
                    />
                    {sync ? '동기' : '비동기'}
                  </label>
                ))}
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    data-design-id="PG-DSN-40-D1:f-reply"
                    checked={m.reply}
                    onChange={(event) => message(m.key, { reply: event.target.checked })}
                  />
                  응답 메시지
                </label>
              </div>
            </div>
          );
        })}
        <Button
          className="self-start"
          data-design-id="PG-DSN-40-D1:b-madd"
          disabled={!draft.participants.length}
          onClick={() =>
            change({
              ...draft,
              messages: [
                ...draft.messages,
                {
                  key: newKey(),
                  from: '',
                  to: '',
                  text: '',
                  api: '',
                  sync: true,
                  reply: false,
                },
              ],
            })
          }
        >
          메시지 줄 더하기
        </Button>
      </fieldset>

      <fieldset data-design-id="PG-DSN-40-D1:t-frag" className="flex flex-col gap-2">
        <legend className="mb-1 font-bold text-text-strong">조각 — 대안 · 선택 · 반복</legend>
        {draft.fragments.map((f, index) => {
          const label = `조각 ${index + 1}`;
          const outer = outerOf(draft.fragments, index);
          return (
            <div key={f.key} role="group" aria-label={label} className={BOX}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-text-muted">
                  {label} · 바깥 조각 {outer < 0 ? '해당 없음' : `조각 ${outer + 1}`}
                </span>
                <LineButtons
                  label={label}
                  index={index}
                  count={draft.fragments.length}
                  remove={() =>
                    change({ ...draft, fragments: draft.fragments.filter((x) => x.key !== f.key) })
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <SelectField
                  label="조각 종류"
                  data-design-id="PG-DSN-40-D1:f-fkind"
                  error={errors['kind:' + f.key]}
                  value={f.kind}
                  onChange={(event) => fragment(f.key, { kind: event.target.value })}
                >
                  <option value="">고르기</option>
                  {FRAGMENT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="조건"
                  optional
                  data-design-id="PG-DSN-40-D1:f-fcond"
                  maxLength={20000}
                  value={f.cond}
                  onChange={(event) => fragment(f.key, { cond: event.target.value })}
                />
                <SelectField
                  label="처음 메시지"
                  data-design-id="PG-DSN-40-D1:f-frange"
                  error={errors['range:' + f.key]}
                  value={f.first}
                  onChange={(event) => fragment(f.key, { first: Number(event.target.value) })}
                >
                  {positions}
                </SelectField>
                <SelectField
                  label="끝 메시지"
                  value={f.last}
                  onChange={(event) => fragment(f.key, { last: Number(event.target.value) })}
                >
                  {positions}
                </SelectField>
              </div>
            </div>
          );
        })}
        <Button
          className="self-start"
          data-design-id="PG-DSN-40-D1:b-fadd"
          disabled={!draft.messages.length}
          onClick={() =>
            change({
              ...draft,
              fragments: [
                ...draft.fragments,
                { key: newKey(), kind: '', cond: '', first: 1, last: draft.messages.length },
              ],
            })
          }
        >
          조각 더하기
        </Button>
      </fieldset>
    </DetailPanel>
  );
}
