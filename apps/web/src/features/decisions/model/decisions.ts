import type {
  DecisionItem,
  FieldValuesDec,
  GetApiV1MePermissionsResponse,
} from '../../../shared/api/generated/types.gen';
import { STATE_FIELD, type KindScreen } from '../../foundation/records';

/** 결정 목록의 한 줄 */
export type DecisionRow = DecisionItem;

/** 조항 줄 */
export type ClauseLine = NonNullable<FieldValuesDec['dcl_lines']>[number];

/** 저장하는 상태 — 「승인」은 저장하지 않는다(지금 판이 승인본이면 승인으로 보인다) */
export type StoredStatus = '제안' | '반려' | '폐기';

/** 보이는 상태 */
export const SHOWN_STATUSES = ['제안', '승인', '반려', '폐기'] as const;
export type ShownStatus = (typeof SHOWN_STATUSES)[number];

export const KIND = '결정';

/** 결정의 쓰기 행위 — 프로젝트에 결정이 아직 하나도 없으면 종류 규칙 줄이 없어 이 값으로 본다 */
const WRITE_ACTION = 'P-DECISION-WRITE';

/** 결정을 쓸 수 있는가 — 아직 모르면 거짓(누른 뒤 거부되는 단추를 먼저 보이지 않는다) */
export function canWriteDecisions(data: GetApiV1MePermissionsResponse | undefined): boolean {
  if (!data) return false;
  return data.actions.includes(data.record_kind_actions?.[KIND] ?? WRITE_ACTION);
}

/** 서버가 준 값 묶음을 결정의 모양으로 읽는다 */
export function readDecisionValues(values: unknown): Partial<FieldValuesDec> {
  return typeof values === 'object' && values !== null ? (values as Partial<FieldValuesDec>) : {};
}

/** 보이는 상태 — 반려 · 폐기는 저장 값, 그 판이 승인본이면 승인, 그 밖은 제안 */
export function shownStatus(
  stored: string | undefined,
  version: number,
  approvedVersion: number | undefined,
): ShownStatus {
  if (stored === '반려' || stored === '폐기') return stored;
  return approvedVersion !== undefined && approvedVersion === version ? '승인' : '제안';
}

/** 상태 표지의 톤 — 승인은 성공, 제안은 진행, 반려는 주의, 폐기는 중립 */
export function statusTone(status: string): 'success' | 'progress' | 'warning' | 'neutral' {
  return status === '승인'
    ? 'success'
    : status === '제안'
      ? 'progress'
      : status === '반려'
        ? 'warning'
        : 'neutral';
}

/** 오늘(이 기기의 달력 날짜) — 연-월-일 */
export function today(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** 편집 양식의 값 */
export interface DecisionDraft {
  title: string;
  date: string;
  owner: string;
  context: string;
  options: string;
  result: string;
  clauses: ClauseDraft[];
}

/** 편집 중인 조항 — 이미 있는 조항은 줄 ID와 번호가 있고, 새 조항은 임시 열쇠만 있다(번호는 서버가 매긴다) */
export interface ClauseDraft {
  key: string;
  lineId?: number;
  no?: string;
  text: string;
}

/** 기록의 값에서 편집 양식의 처음 값을 만든다 */
export function draftOf(title: string, values: Partial<FieldValuesDec>): DecisionDraft {
  return {
    title,
    date: values['dec.date'] ?? '',
    owner: values['dec.owner'] ?? '',
    context: values['dec.context'] ?? '',
    options: values['dec.options'] ?? '',
    result: values['dec.result'] ?? '',
    clauses: (values['dcl_lines'] ?? []).map((line, index) => ({
      key: line.line_id !== undefined ? 'l' + line.line_id : 'i' + index,
      lineId: line.line_id,
      no: line['dcl.no'],
      text: line['dcl.text'],
    })),
  };
}

function clauseLine(clause: ClauseDraft): Record<string, unknown> {
  return clause.lineId !== undefined
    ? { line_id: clause.lineId, 'dcl.no': clause.no, 'dcl.text': clause.text.trim() }
    : { client_line_key: clause.key, 'dcl.text': clause.text.trim() };
}

/** 저장할 값 묶음 — 빈 글 칸은 싣지 않는다. 상태는 받은 저장 상태 그대로(새 결정은 싣지 않는다 — 서버가 「제안」으로 넣는다) */
export function toFieldValues(
  draft: DecisionDraft,
  status?: StoredStatus,
): Record<string, unknown> {
  const values: Record<string, unknown> = {
    'dec.date': draft.date,
    'dec.owner': draft.owner,
    dcl_lines: draft.clauses.map(clauseLine),
  };
  if (status) values['dec.status'] = status;
  if (draft.context.trim()) values['dec.context'] = draft.context.trim();
  if (draft.options.trim()) values['dec.options'] = draft.options.trim();
  if (draft.result.trim()) values['dec.result'] = draft.result.trim();
  return values;
}

/** 변경 요청의 바뀌는 칸 하나 */
export interface DraftChange {
  path: { field?: string; array?: string; line_id?: number; client_line_key?: string };
  new_value: unknown;
}

/**
 * 승인된 결정을 바꾸는 변경 요청의 칸 — 바뀐 머리 칸은 「칸 → 새 값」, 조항은 줄마다(고친 조항은 본문 칸, 뺀 조항은 그 줄 비움, 더한 조항은 새 줄).
 */
export function proposalChanges(before: DecisionDraft, after: DecisionDraft): DraftChange[] {
  const changes: DraftChange[] = [];
  const scalar: ReadonlyArray<readonly [keyof DecisionDraft, string]> = [
    ['title', 'title'],
    ['date', 'dec.date'],
    ['owner', 'dec.owner'],
    ['context', 'dec.context'],
    ['options', 'dec.options'],
    ['result', 'dec.result'],
  ];
  for (const [key, field] of scalar) {
    const old = String(before[key]).trim();
    const now = String(after[key]).trim();
    if (old !== now) changes.push({ path: { field }, new_value: now === '' ? null : now });
  }
  for (const old of before.clauses) {
    const now = after.clauses.find((clause) => clause.lineId === old.lineId);
    if (!now) {
      changes.push({ path: { array: 'dcl_lines', line_id: old.lineId }, new_value: null });
    } else if (now.text.trim() !== old.text.trim()) {
      changes.push({
        path: { array: 'dcl_lines', line_id: old.lineId, field: 'dcl.text' },
        new_value: now.text.trim(),
      });
    }
  }
  for (const added of after.clauses.filter((clause) => clause.lineId === undefined)) {
    changes.push({
      path: { array: 'dcl_lines', client_line_key: added.key },
      new_value: { 'dcl.text': added.text.trim() },
    });
  }
  return changes;
}

/** 이 결정을 가리키는 대체 링크 하나 */
export interface IncomingReplace {
  /** 대체한 결정 */
  id: string;
  no: string;
  /** 대체한 조항(결정 전체면 없음) */
  clause?: string;
}

/** 그 조항을 대체한 결정들 — 결정 전체를 대체한 링크도 모든 조항에 닿는다 */
export function replacedBy(
  clauseNo: string | undefined,
  incoming: readonly IncomingReplace[],
): IncomingReplace[] {
  return incoming.filter((link) => link.clause === undefined || link.clause === clauseNo);
}

/** 대체 표시 — 조항이 모두 대체됐으면 전부 대체, 일부면 일부 대체, 없으면 없음(서버 목록과 같은 식) */
export function supersededOf(
  clauses: readonly ClauseLine[],
  incoming: readonly IncomingReplace[],
): '일부 대체' | '전부 대체' | undefined {
  if (!incoming.length) return undefined;
  if (incoming.some((link) => link.clause === undefined)) return '전부 대체';
  const covered = new Set(incoming.map((link) => link.clause));
  return clauses.every((clause) => covered.has(clause['dcl.no'])) ? '전부 대체' : '일부 대체';
}

/** 「번호」 또는 「번호 조항 n」 */
export function linkedText(link: { no: string; clause?: string }): string {
  return link.clause ? `${link.no} 조항 ${link.clause}` : link.no;
}

/**
 * 결정의 종류 화면 정의 — 일반 화면 틀(엿보기 · 상세 칸 · 줄 표)에 끼우는 칸 이름과 빈 값의 뜻. 편집 양식 · 대체 관계는 결정 화면이 끼운다.
 */
export const DECISION_SCREEN: KindScreen = {
  kind: KIND,
  noun: '결정',
  fields: [
    { key: 'dec.date', label: '결정일', type: 'text', required: true },
    { key: 'dec.owner', label: '담당', type: 'text', required: true },
    {
      key: 'dec.status',
      label: '상태',
      type: 'code',
      options: ['제안', '반려', '폐기'],
      required: true,
    },
    {
      key: 'dec.context',
      label: '맥락',
      type: 'text',
      multiline: true,
      designId: 'PG-DEC-03-T1:d-ctx',
    },
    {
      key: 'dec.options',
      label: '검토한 대안',
      type: 'text',
      multiline: true,
      designId: 'PG-DEC-03-T1:d-alt',
    },
    {
      key: 'dec.result',
      label: '결과',
      type: 'text',
      multiline: true,
      designId: 'PG-DEC-03-T1:d-res',
    },
  ],
  peekFields: [STATE_FIELD, 'dec.date', 'dec.owner', 'dec.context', 'dec.result'],
  detailFields: ['dec.context', 'dec.options', 'dec.result'],
  lineArrays: [
    {
      name: 'dcl_lines',
      label: '결정 내용 항목',
      columns: [
        { key: 'dcl.no', label: '조항', mono: true },
        { key: 'dcl.text', label: '본문' },
      ],
      emptyText: '적은 조항이 없습니다',
    },
  ],
  peekLines: {
    array: 'dcl_lines',
    label: '고른 결정의 조항',
    columns: [
      { key: 'dcl.no', label: '조항' },
      { key: 'dcl.text', label: '본문' },
    ],
  },
};
