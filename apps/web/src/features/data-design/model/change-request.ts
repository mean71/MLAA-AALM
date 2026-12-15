import type { FieldValues } from '../../foundation/records';

import { designScreen, NAME_FIELD, type Names } from './forms';

/** 한 번에 올릴 수 있는 대상 기록 수 — 서버의 변경 요청 한 건이 받는 대상 수와 같다 */
export const MAX_TARGETS = 50;

/** 승인본이 있는 기록 — 바로 고치지 · 지우지 않고 변경 요청으로만 바꾼다(서버가 승인본의 바로 쓰기 · 삭제를 거부) */
export function isApproved(record: { approved_version?: number | null }): boolean {
  return record.approved_version !== undefined && record.approved_version !== null;
}

/** 변경 요청에 담는 기록의 종류 — 승인본이 생기는 테이블과 그 테이블의 컬럼 */
export type StagedKind = 'table' | 'column';

/** 승인본 기록 하나의 모습 — 이름(논리 이름)과 칸 값 */
export interface StagedShape {
  title: string;
  values: FieldValues;
}

/** 「변경 요청 편집」에서 담은 바뀜 하나 — 기록 하나의 승인본과 바꿀 모습 */
export interface StagedChange {
  id: string;
  kind: StagedKind;
  /** 화면에 보일 기록 이름(번호 · 논리 이름) */
  name: string;
  /** 내가 본 버전 — 그사이 다른 사람이 고쳤으면 서버가 거부한다 */
  seenVer: number;
  before: StagedShape;
  after: StagedShape;
}

/** 변경 요청의 칸 하나 */
export interface ProposedField {
  path: { field: string };
  new_value: unknown;
}

const same = (left: unknown, right: unknown) =>
  JSON.stringify(left ?? null) === JSON.stringify(right ?? null);

/** 앞 모습과 다른 칸만 — 이름이 바뀌었으면 기록 제목(title)도 함께. 앞 값과 같은 칸은 빠진다 */
export function fieldChanges(before: StagedShape, after: StagedShape): ProposedField[] {
  const keys = [...new Set([...Object.keys(before.values), ...Object.keys(after.values)])].sort();
  const changes: ProposedField[] = keys
    .filter((key) => !same(before.values[key], after.values[key]))
    .map((field) => ({ path: { field }, new_value: after.values[field] ?? null }));
  if (before.title.trim() !== after.title.trim())
    changes.unshift({ path: { field: 'title' }, new_value: after.title.trim() });
  return changes;
}

/** 담은 것을 바꿈이 있는 것만 남긴다 — 같은 기록을 다시 담으면 마지막 것이 남는다 */
export function stage(list: readonly StagedChange[], next: StagedChange): StagedChange[] {
  const rest = list.filter((item) => item.id !== next.id);
  return fieldChanges(next.before, next.after).length ? [...rest, next] : rest;
}

export type ProposalPlan =
  | {
      ok: true;
      targets: { target_id: string; seen_ver: number; changes: ProposedField[] }[];
    }
  | { ok: false; reason: 'empty' | 'too-many'; count: number };

/** 올릴 대상 — 바뀐 기록마다 하나(테이블이 먼저, 컬럼은 담은 차례). 없거나 50을 넘으면 올리지 않는다 */
export function proposalTargets(list: readonly StagedChange[]): ProposalPlan {
  const ordered = [
    ...list.filter((item) => item.kind === 'table'),
    ...list.filter((item) => item.kind === 'column'),
  ];
  const targets = ordered
    .map((item) => ({
      target_id: item.id,
      seen_ver: item.seenVer,
      changes: fieldChanges(item.before, item.after),
    }))
    .filter((target) => target.changes.length > 0);
  if (!targets.length) return { ok: false, reason: 'empty', count: 0 };
  if (targets.length > MAX_TARGETS) return { ok: false, reason: 'too-many', count: targets.length };
  return { ok: true, targets };
}

/** 바뀌는 것 목록의 한 줄 — 기록 · 칸 · 앞 값 → 새 값(사람이 읽는 글) */
export interface ChangeRow {
  key: string;
  record: string;
  field: string;
  before: string;
  after: string;
}

/** 담은 바뀜을 사람이 읽는 줄로 — 이름은 「논리 이름」 한 줄(기록 제목과 이름 칸이 같은 글이라 한 번만) */
export function changeRows(list: readonly StagedChange[], names: Names): ChangeRow[] {
  return list.flatMap((item) => {
    const screen = designScreen(item.kind, names);
    const nameField = NAME_FIELD[item.kind];
    return fieldChanges(item.before, item.after)
      .filter((change) => change.path.field !== nameField)
      .map((change) => {
        const key = change.path.field;
        if (key === 'title')
          return {
            key: `${item.id}:title`,
            record: item.name,
            field: '논리 이름',
            before: item.before.title || '미정',
            after: item.after.title || '미정',
          };
        const field = screen.fields.find((candidate) => candidate.key === key);
        const show = (value: unknown) => {
          if (value === undefined || value === null || value === '') return field?.empty ?? '미정';
          if (typeof value === 'boolean') return value ? '예' : '아니오';
          return field?.format ? field.format(value) : String(value);
        };
        return {
          key: `${item.id}:${key}`,
          record: item.name,
          field: field?.label ?? key,
          before: show(item.before.values[key]),
          after: show(item.after.values[key]),
        };
      });
  });
}
