import type { GetApiV1MePermissionsResponse } from '../../../shared/api/generated/types.gen';

import type { DesignRecord } from './data-design';

/** 데이터 설계 기록 종류 넷 — 기록 엔진의 종류 이름 */
export const KINDS = {
  table: '테이블',
  column: '컬럼',
  relation: '테이블 관계',
  rule: '무결성 규칙',
} as const;
export type DesignKind = keyof typeof KINDS;

const WRITE_ACTION = 'P-DATA-DESIGN-WRITE';

/** 데이터 설계를 쓸 수 있는가 — 종류의 쓰기 행위를 가졌는지(네 종류가 같은 행위) */
export function canWriteDesign(data: GetApiV1MePermissionsResponse | undefined): boolean {
  if (!data) return false;
  return data.actions.includes(data.record_kind_actions?.[KINDS.table] ?? WRITE_ACTION);
}

/** 칸 하나의 입력 꼴 — 고름은 선택지, 테이블 고름은 이 프로젝트의 테이블 가운데 */
export type FieldInput =
  | { type: 'text'; multiline?: boolean }
  | { type: 'number' }
  | { type: 'yesno' }
  | { type: 'choice'; options: readonly string[] }
  | { type: 'table' }
  /** 컬럼 고름 — 테이블을 먼저 고르고 그 테이블의 컬럼 가운데 */
  | { type: 'column' };

export interface FieldSpec {
  /** 칸 열쇠 — 기록 제목은 「title」, 설명은 「description」, 그 밖은 field_values의 열쇠 */
  key: string;
  label: string;
  /** 비워 둘 수 있으면 참 — 화면은 이 칸에만 「선택」을 붙인다 */
  optional?: boolean;
  input: FieldInput;
  /** 칸 아래 한 줄 풀이 */
  hint?: string;
  /** 화면 설계 항목 ID(`<화면>:<항목>`) — 칸을 감싼 자리에 단다 */
  designId?: string;
}

const ON_DELETE = ['막음', '연쇄 삭제', 'NULL로', '기본값으로', '지정 없음'] as const;

/** 테이블 양식 — 논리 이름이 기록 제목을 겸한다(설계 화면의 「논리 이름」) */
export const TABLE_FORM: readonly FieldSpec[] = [
  {
    key: 'tbl.lname',
    label: '논리 이름',
    input: { type: 'text' },
    designId: 'PG-DSN-22-T1:f-lname',
  },
  {
    key: 'tbl.pname',
    label: '물리 이름',
    optional: true,
    input: { type: 'text' },
    hint: 'DB의 테이블 이름 — 스키마 비교가 이 이름으로 짝을 맞춥니다',
    designId: 'PG-DSN-22-T1:f-pname',
  },
  {
    key: 'tbl.type',
    label: '유형',
    input: { type: 'choice', options: ['기본', '행위', '연관', '이력', '코드'] },
    designId: 'PG-DSN-22-T1:f-type',
  },
  {
    key: 'tbl.subject',
    label: '주제 영역',
    optional: true,
    input: { type: 'text' },
    designId: 'PG-DSN-22-T1:f-subj',
  },
  {
    key: 'tbl.super',
    label: '상위 유형',
    optional: true,
    input: { type: 'table' },
    designId: 'PG-DSN-22-T1:f-super',
  },
  {
    key: 'tbl.view',
    label: '표시',
    input: { type: 'choice', options: ['둘 다', '논리만', '물리만'] },
    designId: 'PG-DSN-22-T1:f-show',
  },
  {
    key: 'tbl.schema',
    label: '스키마',
    optional: true,
    input: { type: 'text' },
    designId: 'PG-DSN-22-T1:f-schema',
  },
  {
    key: 'tbl.rows',
    label: '예상 건수',
    optional: true,
    input: { type: 'number' },
    designId: 'PG-DSN-22-T1:f-rows',
  },
  {
    key: 'description',
    label: '설명',
    optional: true,
    input: { type: 'text', multiline: true },
    designId: 'PG-DSN-22-T1:f-desc',
  },
];

/** 컬럼 양식 — 테이블은 연 테이블로 정해지고 고르지 않는다 */
export const COLUMN_FORM: readonly FieldSpec[] = [
  { key: 'col.lname', label: '논리 이름', input: { type: 'text' } },
  { key: 'col.pname', label: '물리 이름', optional: true, input: { type: 'text' } },
  { key: 'col.order', label: '순서', input: { type: 'number' } },
  {
    key: 'col.ldomain',
    label: '논리 자료형',
    optional: true,
    input: { type: 'text' },
    designId: 'PG-DSN-22-T1:f-dom',
  },
  {
    key: 'col.ptype',
    label: '물리 데이터 타입',
    optional: true,
    input: { type: 'text' },
    hint: '예: text · uuid · timestamptz · numeric(12,2)',
  },
  { key: 'col.notnull', label: '값 필수', input: { type: 'yesno' } },
  { key: 'col.default', label: '기본값', optional: true, input: { type: 'text' } },
  {
    key: 'col.len',
    label: '길이',
    optional: true,
    input: { type: 'text' },
    hint: '예: 200 · 12,2',
  },
  {
    key: 'col.fk',
    label: '가리키는 컬럼',
    optional: true,
    input: { type: 'column' },
    hint: '외래 키면 부모 테이블과 그 컬럼',
  },
  { key: 'col.pii', label: '개인정보', input: { type: 'yesno' } },
  { key: 'col.enc', label: '암호화', input: { type: 'yesno' } },
  {
    key: 'col.view',
    label: '표시',
    input: { type: 'choice', options: ['둘 다', '논리만', '물리만'] },
  },
  { key: 'description', label: '설명', optional: true, input: { type: 'text', multiline: true } },
];

/** 관계 양식 — 관계 이름이 기록 제목 */
export const RELATION_FORM: readonly FieldSpec[] = [
  { key: 'title', label: '관계 이름', input: { type: 'text' }, designId: 'PG-DSN-20:f-rname' },
  {
    key: 'trl.parent',
    label: '부모 테이블',
    input: { type: 'table' },
    designId: 'PG-DSN-20:f-parent',
  },
  {
    key: 'trl.child',
    label: '자식 테이블',
    input: { type: 'table' },
    designId: 'PG-DSN-20:f-child',
  },
  {
    key: 'trl.card',
    label: '카디널리티',
    input: { type: 'choice', options: ['1:N', '1:1'] },
    designId: 'PG-DSN-20:f-card',
  },
  {
    key: 'trl.optional',
    label: '자식이 부모 없이 있을 수 있음',
    input: { type: 'yesno' },
    designId: 'PG-DSN-20:f-opt',
  },
  { key: 'trl.ident', label: '식별 관계', input: { type: 'yesno' }, designId: 'PG-DSN-20:f-ident' },
  {
    key: 'trl.on_delete',
    label: '부모를 지울 때',
    optional: true,
    input: { type: 'choice', options: ON_DELETE },
  },
  {
    key: 'trl.deferrable',
    label: '검사 시점',
    input: {
      type: 'choice',
      options: ['지연 불가', '지연 가능·기본 즉시', '지연 가능·기본 트랜잭션 끝'],
    },
  },
];

/** 무결성 규칙 양식 — 규칙 글이 기록 제목을 겸한다 */
export const RULE_FORM: readonly FieldSpec[] = [
  {
    key: 'itr.text',
    label: '규칙',
    input: { type: 'text', multiline: true },
    designId: 'PG-DSN-27-T2:f-text',
  },
  {
    key: 'itr.kind',
    label: '종류',
    input: { type: 'choice', options: ['개체', '참조', '사용자 정의', '도메인'] },
    designId: 'PG-DSN-27-T2:f-kind',
  },
  {
    key: 'itr.where',
    label: '강제 위치',
    input: {
      type: 'choice',
      options: ['DB 제약', 'DB 제약 + 서비스', '트리거', '서비스', '검사기', '없음'],
    },
    designId: 'PG-DSN-27-T2:f-where',
  },
];

export const FORMS: Record<DesignKind, readonly FieldSpec[]> = {
  table: TABLE_FORM,
  column: COLUMN_FORM,
  relation: RELATION_FORM,
  rule: RULE_FORM,
};

/** 양식의 값 — 칸 열쇠 → 화면의 글(예/아니오 · 수도 글로 쥔다) */
export type Draft = Record<string, string>;

/** 새로 만들 때의 처음 값 */
export function emptyDraft(kind: DesignKind, extra: Draft = {}): Draft {
  const draft: Draft = {};
  for (const field of FORMS[kind]) {
    if (field.input.type === 'yesno') draft[field.key] = '아니오';
    else if (field.input.type === 'choice' && !field.optional)
      draft[field.key] = field.input.options[0];
    else draft[field.key] = '';
  }
  return { ...draft, ...extra };
}

/** 저장된 기록 → 양식 값 */
export function draftOf(kind: DesignKind, record: DesignRecord<object>): Draft {
  const values = (record.field_values ?? {}) as Record<string, unknown>;
  const draft: Draft = {};
  for (const field of FORMS[kind]) {
    const raw =
      field.key === 'title'
        ? record.title
        : field.key === 'description'
          ? record.description
          : values[field.key];
    if (field.input.type === 'yesno') draft[field.key] = raw ? '예' : '아니오';
    else draft[field.key] = raw === undefined || raw === null ? '' : String(raw);
  }
  return draft;
}

/** 칸마다 잘못 — 비울 수 없는 칸이 비었거나 수가 아니거나 부모 · 자식이 같은 관계가 아닌데 같음 등 */
export function validate(kind: DesignKind, draft: Draft): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of FORMS[kind]) {
    const value = (draft[field.key] ?? '').trim();
    if (!field.optional && field.input.type !== 'yesno' && !value)
      errors[field.key] = `${field.label}을(를) 적어 주세요`;
    if (field.input.type === 'number' && value && !/^\d+$/.test(value))
      errors[field.key] = '0 이상의 정수로 적어 주세요';
  }
  return errors;
}

/** 양식 값 → 저장할 제목 · 설명 · 칸 값. 빈 선택 칸은 보내지 않는다 */
export function toWrite(
  kind: DesignKind,
  draft: Draft,
  fixed: Record<string, unknown> = {},
): { title: string; description?: string; fieldValues: Record<string, unknown> } {
  const fieldValues: Record<string, unknown> = { ...fixed };
  let title = '';
  let description: string | undefined;
  for (const field of FORMS[kind]) {
    const value = (draft[field.key] ?? '').trim();
    if (field.key === 'title') {
      title = value;
      continue;
    }
    if (field.key === 'description') {
      description = value || undefined;
      continue;
    }
    if (field.input.type === 'yesno') fieldValues[field.key] = value === '예';
    else if (!value) continue;
    else if (field.input.type === 'number') fieldValues[field.key] = Number(value);
    else fieldValues[field.key] = value;
  }
  if (kind === 'table') title = String(fieldValues['tbl.lname'] ?? '');
  if (kind === 'column') title = String(fieldValues['col.lname'] ?? '');
  if (kind === 'rule') title = firstLine(String(fieldValues['itr.text'] ?? ''));
  return { title, ...(description !== undefined ? { description } : {}), fieldValues };
}

/** 규칙 글의 첫 줄(80자까지) — 목록 제목 */
function firstLine(text: string): string {
  const line = text.split('\n')[0].trim();
  return line.length > 80 ? line.slice(0, 79) + '…' : line;
}

/** 다음 컬럼 순서 — 지금 가장 큰 순서 + 1 */
export function nextOrder(columns: readonly DesignRecord<{ 'col.order'?: number }>[]): number {
  return (
    columns.reduce((max, column) => Math.max(max, column.field_values?.['col.order'] ?? 0), 0) + 1
  );
}

/** 양식 밖의 칸은 지금 값을 두고, 양식의 칸은 새 값으로 */
export function keepOutside(
  kind: DesignKind,
  current: unknown,
  next: Record<string, unknown>,
): Record<string, unknown> {
  const formKeys = new Set(FORMS[kind].map((field) => field.key));
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries((current ?? {}) as Record<string, unknown>))
    if (!formKeys.has(key)) kept[key] = value;
  return { ...kept, ...next };
}
