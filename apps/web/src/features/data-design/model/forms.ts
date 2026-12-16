import type { GetApiV1MePermissionsResponse } from '../../../shared/api/generated/types.gen';
import type { FieldScreen, FieldValues, KindScreen } from '../../foundation/records';

import type { DesignRecord } from './data-design';

/** 데이터 설계 기록 종류 — 기록 엔진의 종류 이름 */
export const KINDS = {
  table: '테이블',
  column: '컬럼',
  constraint: '테이블 제약',
  index: '색인',
  relation: '테이블 관계',
  rule: '무결성 규칙',
} as const;
export type DesignKind = keyof typeof KINDS;
/** 종류를 화면에 부르는 이름 — 기록 엔진의 종류 이름(KINDS)은 계약 값이라 두고, 화면 글만 실무 낱말로 */
export const KIND_LABELS: Readonly<Record<DesignKind, string>> = {
  ...KINDS,
  constraint: '키 · 제약',
  index: '인덱스',
};

const WRITE_ACTION = 'P-DATA-DESIGN-WRITE';

/** 데이터 설계를 쓸 수 있는가 — 종류의 쓰기 행위를 가졌는지(종류가 모두 같은 행위) */
export function canWriteDesign(data: GetApiV1MePermissionsResponse | undefined): boolean {
  if (!data) return false;
  return data.actions.includes(data.record_kind_actions?.[KINDS.table] ?? WRITE_ACTION);
}

const VIEWS = ['둘 다', '논리만', '물리만'] as const;
const ON_DELETE = ['막음', '연쇄 삭제', 'NULL로', '기본값으로', '지정 없음'] as const;

/**
 * 기록 이름을 겸하는 칸 — 테이블 · 컬럼은 논리 이름이 기록 이름이다.
 * 편집 패널의 「이름」 칸에 적은 글을 저장할 때 이 칸에도 넣는다(따로 적지 않는다).
 */
export const NAME_FIELD: Partial<Record<DesignKind, string>> = {
  table: 'tbl.lname',
  column: 'col.lname',
  constraint: 'tcn.pname',
};

/** 다른 기록을 가리키는 칸의 이름 — ID → 사람이 읽는 이름(모르면 ID 그대로) */
export type Names = ReadonlyMap<string, string>;
const named = (names: Names) => (value: unknown) => names.get(String(value)) ?? String(value);

function fieldsOf(kind: DesignKind, names: Names): FieldScreen[] {
  switch (kind) {
    case 'table':
      return [
        {
          key: 'tbl.pname',
          label: '물리 이름',
          type: 'text',
          hint: 'DB의 테이블 이름 — 설계 ↔ 실제 DB 대조가 이 이름으로 짝을 맞춥니다',
          designId: 'PG-DSN-22-T1:f-pname',
        },
        {
          key: 'tbl.type',
          label: '테이블 유형',
          type: 'code',
          options: ['기본', '행위', '연관', '이력', '코드'],
          required: true,
          designId: 'PG-DSN-22-T1:f-type',
        },
        { key: 'tbl.subject', label: '주제 영역', type: 'text', designId: 'PG-DSN-22-T1:f-subj' },
        {
          key: 'tbl.super',
          label: '상위 유형',
          type: 'id',
          empty: '없음',
          format: named(names),
          designId: 'PG-DSN-22-T1:f-super',
        },
        {
          key: 'tbl.view',
          label: '표시',
          type: 'code',
          options: VIEWS,
          required: true,
          designId: 'PG-DSN-22-T1:f-show',
        },
        { key: 'tbl.schema', label: '스키마', type: 'text', designId: 'PG-DSN-22-T1:f-schema' },
        { key: 'tbl.rows', label: '예상 건수', type: 'integer', designId: 'PG-DSN-22-T1:f-rows' },
      ];
    case 'column':
      return [
        { key: 'col.pname', label: '물리 이름', type: 'text' },
        { key: 'col.order', label: '순서', type: 'integer', required: true },
        {
          key: 'col.ldomain',
          label: '논리 자료형(도메인)',
          type: 'text',
          designId: 'PG-DSN-22-T1:f-dom',
        },
        {
          key: 'col.ptype',
          label: '물리 데이터 타입',
          type: 'text',
          hint: '예: text · uuid · timestamptz · numeric(12,2)',
        },
        { key: 'col.notnull', label: '필수(NOT NULL)', type: 'boolean' },
        { key: 'col.default', label: '기본값', type: 'text' },
        { key: 'col.len', label: '길이', type: 'text', hint: '예: 200 · 12,2' },
        {
          key: 'col.fk',
          label: 'FK 참조 컬럼',
          type: 'id',
          empty: '없음',
          format: named(names),
          hint: '외래 키면 부모 테이블의 키 컬럼',
          designId: 'PG-DSN-22-T1:f-fkc',
        },
        { key: 'col.pii', label: '개인정보', type: 'boolean' },
        { key: 'col.enc', label: '암호화', type: 'boolean' },
        { key: 'col.view', label: '표시', type: 'code', options: VIEWS, required: true },
      ];
    case 'constraint':
      return [
        {
          key: 'tcn.kind',
          label: '제약 종류',
          type: 'code',
          options: ['기본 키', '유일 키', 'CHECK'],
          required: true,
          designId: 'PG-DSN-22-T1:f-kkind',
        },
        {
          key: 'tcn.expr',
          label: 'CHECK 식',
          type: 'text',
          multiline: true,
          max: 20000,
          designId: 'PG-DSN-22-T1:f-kexpr',
        },
      ];
    case 'index':
      return [
        {
          key: 'idx.unique',
          label: '유일 여부',
          type: 'boolean',
          designId: 'PG-DSN-22-T1:f-iuniq',
        },
        {
          key: 'idx.purpose',
          label: '인덱스 목적',
          type: 'code',
          options: ['조회 성능', '유일성·무결성', '외래 키 지원', '기타'],
        },
        {
          key: 'idx.queries',
          label: '둔 까닭',
          type: 'text',
          multiline: true,
          max: 20000,
          designId: 'PG-DSN-22-T1:f-iwhy',
        },
      ];
    case 'relation':
      return [
        {
          key: 'trl.parent',
          label: '부모 테이블',
          type: 'id',
          required: true,
          format: named(names),
          designId: 'PG-DSN-20:f-parent',
        },
        {
          key: 'trl.child',
          label: '자식 테이블',
          type: 'id',
          required: true,
          format: named(names),
          designId: 'PG-DSN-20:f-child',
        },
        {
          key: 'trl.card',
          label: '카디널리티',
          type: 'code',
          options: ['1:N', '1:1'],
          required: true,
          designId: 'PG-DSN-20:f-card',
        },
        {
          key: 'trl.optional',
          label: '자식이 부모 없이 있을 수 있음',
          type: 'boolean',
          designId: 'PG-DSN-20:f-opt',
        },
        { key: 'trl.ident', label: '식별 관계', type: 'boolean', designId: 'PG-DSN-20:f-ident' },
        { key: 'trl.on_delete', label: '부모를 지울 때', type: 'code', options: ON_DELETE },
        {
          key: 'trl.deferrable',
          label: '검사 시점',
          type: 'code',
          options: ['지연 불가', '지연 가능·기본 즉시', '지연 가능·기본 트랜잭션 끝'],
          required: true,
        },
      ];
    case 'rule':
      return [
        {
          key: 'itr.text',
          label: '규칙',
          type: 'text',
          multiline: true,
          required: true,
          designId: 'PG-DSN-27-T2:f-text',
        },
        {
          key: 'itr.kind',
          label: '종류',
          type: 'code',
          options: ['개체', '참조', '사용자 정의', '도메인'],
          required: true,
          designId: 'PG-DSN-27-T2:f-kind',
        },
        {
          key: 'itr.where',
          label: '강제 위치',
          type: 'code',
          options: ['DB 제약', 'DB 제약 + 서비스', '트리거', '서비스', '검사기', '없음'],
          required: true,
          designId: 'PG-DSN-27-T2:f-where',
        },
      ];
  }
}

/**
 * 종류마다 공통 편집 틀(RecordEditor)에 넣을 화면 정의. 이름은 공통 틀의 「이름」 칸이 맡는다
 * (테이블 · 컬럼은 논리 이름, 제약은 제약 이름, 인덱스는 인덱스 이름, 관계는 관계 이름, 규칙은 규칙을 부르는 짧은 이름).
 */
export function designScreen(
  kind: DesignKind,
  names: Names = new Map(),
  options: { body?: boolean } = {},
): KindScreen {
  // 설명(본문)은 변경 요청에 담지 못한다 — 변경 요청은 이름과 칸 값만 바꾼다. 그래서 변경 요청 편집에서는 빼고 연다
  const withBody = (kind === 'table' || kind === 'column') && options.body !== false;
  return {
    kind: KINDS[kind],
    noun: KIND_LABELS[kind],
    fields: fieldsOf(kind, names),
    peekFields: [],
    detailFields: withBody ? ['@description'] : [],
    ...(kind === 'table' ? { descriptionDesignId: 'PG-DSN-22-T1:f-desc' } : {}),
    lineArrays: columnLines(kind, names),
  };
}

/** 인덱스 · 제약의 컬럼 줄 — 이 테이블의 컬럼에서 고른다(고른 차례가 순서) */
function columnLines(kind: DesignKind, names: Names): KindScreen['lineArrays'] {
  if (kind !== 'index' && kind !== 'constraint') return [];
  const field = kind === 'index' ? 'idc.col' : 'tcc.col';
  return [
    {
      name: COLUMN_LINES[kind],
      label: kind === 'index' ? '인덱스의 컬럼과 순서' : '제약의 컬럼과 순서',
      columns: [{ key: field, label: '컬럼', format: named(names) }],
      emptyText: '이 테이블에 컬럼이 없습니다 — 컬럼을 먼저 더하세요',
      pick: {
        field,
        required: true,
        ordered: true,
        designId: kind === 'index' ? 'PG-DSN-22-T1:f-icol' : 'PG-DSN-22-T1:f-kcol',
      },
    },
  ];
}

/** 컬럼 줄 배열의 이름 */
export const COLUMN_LINES = { index: 'idxc_lines', constraint: 'tcnc_lines' } as const;

/** 종류마다 편집 패널의 화면 설계 항목 ID — 이름 칸 · 저장 · 취소 */
export const EDITOR_IDS: Record<DesignKind, { name?: string; save?: string; cancel?: string }> = {
  table: {
    name: 'PG-DSN-22-T1:f-lname',
    save: 'PG-DSN-22-T1:b-save',
    cancel: 'PG-DSN-22-T1:b-cancel',
  },
  column: {},
  constraint: { name: 'PG-DSN-22-T1:f-kname' },
  index: { name: 'PG-DSN-22-T1:f-iname' },
  relation: { name: 'PG-DSN-20:f-rname', save: 'PG-DSN-20:b-rsave', cancel: 'PG-DSN-20:b-rcancel' },
  rule: { save: 'PG-DSN-27-T2:b-save' },
};

/** 새로 만들 때의 처음 값 — 꼭 고를 칸은 첫 값, 예/아니오는 아니오 */
export function newValues(kind: DesignKind, extra: FieldValues = {}): FieldValues {
  const values: FieldValues = {};
  for (const field of fieldsOf(kind, new Map())) {
    if (field.type === 'boolean') values[field.key] = false;
    else if (field.type === 'code' && field.required && field.options)
      values[field.key] = field.options[0];
  }
  return { ...values, ...extra };
}

/** 고칠 기록의 처음 이름 — 이름을 겸하는 칸에 값이 있으면 그 값, 없으면 기록 제목 */
export function nameOf(
  kind: DesignKind,
  record: { title?: string | null; field_values?: unknown },
): string {
  const key = NAME_FIELD[kind];
  const values = (record.field_values ?? {}) as Record<string, unknown>;
  const fromField = key ? values[key] : undefined;
  return typeof fromField === 'string' && fromField ? fromField : (record.title ?? '');
}

/**
 * 저장할 값 — 이름을 겸하는 칸에 이름을 넣고, 예/아니오 칸은 비었으면 아니오로.
 * 편집 패널에 없는 칸(컬럼의 테이블 · 값 범위 등)은 받은 값 그대로 둔다.
 */
export function toSave(kind: DesignKind, title: string, values: FieldValues): FieldValues {
  const next: FieldValues = { ...values };
  const key = NAME_FIELD[kind];
  if (key) next[key] = title.trim();
  for (const field of fieldsOf(kind, new Map()))
    if (field.type === 'boolean') next[field.key] = next[field.key] === true;
  return next;
}

/** 다음 컬럼 순서 — 지금 가장 큰 순서 + 1 */
export function nextOrder(columns: readonly DesignRecord<{ 'col.order'?: number }>[]): number {
  return (
    columns.reduce((max, column) => Math.max(max, column.field_values?.['col.order'] ?? 0), 0) + 1
  );
}
