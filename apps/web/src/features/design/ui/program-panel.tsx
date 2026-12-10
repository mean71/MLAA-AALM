import { useState } from 'react';

import type { RecordView } from '../../../shared/api/generated/types.gen';
import { SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import { snapshotOf, type KindScreen } from '../../foundation/records';
import { needsRequest, useAllRecords, type WriteOutcome } from '../api/detailed-writes';
import {
  checkProgram,
  elementOf,
  layersOf,
  packagePath,
  programDraft,
  programValues,
  type Element,
  type Errors,
  type ProgramDraft,
} from '../model/detailed-write';
import { DetailPanel } from './detail-panel';

const TEXTS = [
  { designId: 'PG-DSN-40-D3:f-in', key: 'pgm.input', label: '입력', rows: 3 },
  { designId: 'PG-DSN-40-D3:t-proc', key: 'pgm.logic', label: '처리 로직', rows: 8 },
  { designId: 'PG-DSN-40-D3:f-out', key: 'pgm.output', label: '출력', rows: 3 },
  { designId: 'PG-DSN-40-D3:f-err', key: 'pgm.exception', label: '예외 처리', rows: 3 },
  { designId: 'PG-DSN-40-D3:f-perf', key: 'pgm.perf', label: '성능 고려', rows: 3 },
] as const;

const compare = (name: (id: unknown) => string): KindScreen => ({
  kind: '프로그램 설계',
  noun: '프로그램',
  fields: [
    { key: 'pgm.kind', label: '종류', type: 'text' },
    { key: 'pgm.when', label: '만들 때', type: 'text' },
    { key: 'pgm.module', label: '모듈', type: 'id', format: name },
    { key: 'pgm.layer', label: '계층', type: 'id', format: name },
    { key: 'pgm.exc_folder', label: '구현 예외 폴더', type: 'id', format: name },
    ...TEXTS.map((field) => ({ key: field.key, label: field.label, type: 'text' as const })),
  ],
  peekFields: [],
  detailFields: ['@description'],
  lineArrays: [],
});

/** 아키텍처 요소를 읽어 ID로 찾는 표로 — 패널과 상세 카드의 경로 계산이 함께 쓴다 */
export function useElements(projectId: string, enabled = true) {
  const query = useAllRecords(projectId, '아키텍처 요소', enabled);
  const elements = query.data
    ? new Map<string, Element>(query.data.map((row) => [row.id, elementOf(row)]))
    : undefined;
  return { elements, isError: query.isError };
}

/** 프로그램 만들기 · 고치기 — 이름 · 맡은 일 · 놓이는 자리 · 입력 · 처리 로직 · 출력 · 예외 처리 · 성능 */
export function ProgramPanel({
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
    return programDraft(from.title, from.description ?? '', from.values);
  };
  const [base, setBase] = useState(record);
  const [start, setStart] = useState<ProgramDraft>(initial);
  const [draft, setDraft] = useState<ProgramDraft>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const { elements, isError } = useElements(projectId);
  const programs = useAllRecords(projectId, '프로그램 설계');

  const all = [...(elements?.values() ?? [])];
  const modules = all.filter((e) => e.kind === '컴포넌트' && e.componentKind === '모듈');
  const moduleId = draft.values['pgm.module'] ?? '';
  const layers = elements ? layersOf(elements, moduleId) : [];
  const exceptions = all.filter(
    (e) => e.kind === '컴포넌트' && e.componentKind === '예외 폴더' && e.parent === moduleId,
  );
  const path = elements
    ? packagePath(
        elements,
        moduleId,
        draft.values['pgm.layer'] ?? '',
        draft.values['pgm.exc_folder'] ?? '',
      )
    : undefined;
  const dirty = JSON.stringify(draft) !== JSON.stringify(start);
  const approved = needsRequest(base);

  const value = (key: string) => draft.values[key] ?? '';
  const change = (next: ProgramDraft) => {
    setDraft(next);
    if (Object.keys(errors).length) setErrors({});
  };
  const set = (key: string, text: string) =>
    change({ ...draft, values: { ...draft.values, [key]: text } });
  const pick = (
    key: string,
    label: string,
    id: string,
    options: readonly Element[],
    empty: string,
  ) => (
    <SelectField
      label={label}
      optional
      data-design-id={id}
      error={errors[key]}
      value={value(key)}
      onChange={(event) =>
        key === 'pgm.module'
          ? change({
              ...draft,
              values: {
                ...draft.values,
                'pgm.module': event.target.value,
                'pgm.layer': '',
                'pgm.exc_folder': '',
              },
            })
          : set(key, event.target.value)
      }
    >
      <option value="">{empty}</option>
      {options.map((e) => (
        <option key={e.id} value={e.id}>
          {e.title}
        </option>
      ))}
    </SelectField>
  );

  return (
    <DetailPanel
      projectId={projectId}
      kind="프로그램 설계"
      heading={base ? `${base.no} 편집` : '프로그램 만들기'}
      base={base}
      screen={compare((id) => elements?.get(String(id))?.title ?? String(id))}
      mine={() => ({
        title: draft.title.trim(),
        description: draft.description,
        values: programValues(draft, snapshotOf(base).values),
      })}
      dirty={dirty}
      check={() => {
        const taken = (programs.data ?? [])
          .filter((row) => row.id !== base?.id)
          .map((row) => {
            const v = snapshotOf(row).values;
            return {
              title: row.title ?? '',
              module: String(v['pgm.module'] ?? ''),
              kind: String(v['pgm.kind'] ?? ''),
            };
          });
        const found = checkProgram(draft, elements, taken);
        setErrors(found);
        return !Object.keys(found).length;
      }}
      onRebase={(latest, next) => {
        const server = snapshotOf(latest);
        setBase(latest);
        setStart(programDraft(server.title, server.description ?? '', server.values));
        setDraft(programDraft(next.title, next.description ?? '', next.values));
        setErrors({});
      }}
      onServerErrors={(found) =>
        setErrors(
          found['@title']
            ? { ...found, title: found['@title'] }
            : (found as Record<string, string>),
        )
      }
      onSaved={onSaved}
      onTrashed={onTrashed}
      onClose={onClose}
      designIds={{
        title: 'PG-DSN-40-D3:title',
        save: 'PG-DSN-40-D3:b-save',
        cancel: 'PG-DSN-40-D3:b-cancel',
        proposal: 'PG-DSN-40-D3:b-cr',
        trash: 'PG-DSN-40-D3:b-del',
      }}
    >
      <TextField
        label="이름"
        data-design-id="PG-DSN-40-D3:f-name"
        maxLength={500}
        error={errors.title}
        value={draft.title}
        onChange={(event) => change({ ...draft, title: event.target.value })}
      />
      <TextField
        label="종류"
        optional
        data-design-id="PG-DSN-40-D3:f-type"
        maxLength={200}
        value={value('pgm.kind')}
        onChange={(event) => set('pgm.kind', event.target.value)}
      />
      <TextField
        label="만들 때"
        optional
        data-design-id="PG-DSN-40-D3:f-when"
        maxLength={200}
        value={value('pgm.when')}
        onChange={(event) => set('pgm.when', event.target.value)}
      />
      <TextareaField
        label="맡은 일"
        optional
        data-design-id="PG-DSN-40-D3:f-resp"
        rows={3}
        readOnly={approved}
        error={errors['@description']}
        value={draft.description}
        onChange={(event) => change({ ...draft, description: event.target.value })}
      />
      {approved ? (
        <p className="text-sm text-text-muted">맡은 일은 변경 요청에 담지 못합니다</p>
      ) : null}
      <h3 className="mt-1 font-bold text-text-strong">구현 위치</h3>
      {isError ? (
        <p role="alert" className="text-md text-tone-danger-fg">
          아키텍처 요소를 불러오지 못해 모듈 · 계층을 고를 수 없습니다
        </p>
      ) : null}
      {pick('pgm.module', '모듈', 'PG-DSN-40-D3:f-mod', modules, '미정')}
      {pick('pgm.layer', '계층', 'PG-DSN-40-D3:f-layer', layers, '미정')}
      {pick('pgm.exc_folder', '구현 예외 폴더', 'PG-DSN-40-D3:f-exc', exceptions, '없음')}
      <p data-design-id="PG-DSN-40-D3:d-path" role="status" className="text-md break-all">
        <span className="text-text-muted">계산한 패키지 경로 </span>
        {path?.path ? (
          <span className="font-mono">{path.path}</span>
        ) : (
          <span className="text-text-muted">
            구현 위치 없음{path && 'why' in path ? ` — ${path.why}` : ''}
          </span>
        )}
      </p>
      <h3 className="mt-1 font-bold text-text-strong">명세</h3>
      {TEXTS.map((field) => (
        <TextareaField
          key={field.key}
          label={field.label}
          optional
          data-design-id={field.designId}
          rows={field.rows}
          maxLength={20000}
          error={errors[field.key]}
          value={value(field.key)}
          onChange={(event) => set(field.key, event.target.value)}
        />
      ))}
    </DetailPanel>
  );
}
