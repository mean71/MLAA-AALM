import { expect, test } from 'vitest';
import { listFilters } from '../api/decisions';
import {
  canWriteDecisions,
  draftOf,
  linkedText,
  proposalChanges,
  replacedBy,
  shownStatus,
  supersededOf,
  today,
  toFieldValues,
  type ClauseLine,
} from './decisions';

const clause = (no: string, id: number): ClauseLine =>
  ({ line_id: id, 'dcl.no': no, 'dcl.text': '조항 ' + no }) as ClauseLine;

test('보이는 상태 — 반려 · 폐기는 저장 값, 지금 판이 승인본이면 승인, 그 밖은 제안', () => {
  expect(shownStatus('제안', 1, undefined)).toBe('제안');
  expect(shownStatus('제안', 2, 2)).toBe('승인');
  expect(shownStatus('제안', 3, 2)).toBe('제안');
  expect(shownStatus('반려', 2, 2)).toBe('반려');
  expect(shownStatus('폐기', 3, 2)).toBe('폐기');
});

test('대체 표시 — 조항이 모두 대체되거나 결정 전체가 대체되면 전부 대체', () => {
  const clauses = [clause('1', 1), clause('2', 2)];
  expect(supersededOf(clauses, [])).toBeUndefined();
  expect(supersededOf(clauses, [{ id: 'b', no: '', clause: '1' }])).toBe('일부 대체');
  expect(
    supersededOf(clauses, [
      { id: 'b', no: '', clause: '1' },
      { id: 'c', no: '', clause: '2' },
    ]),
  ).toBe('전부 대체');
  expect(supersededOf(clauses, [{ id: 'b', no: '' }])).toBe('전부 대체');
  expect(replacedBy('2', [{ id: 'b', no: '', clause: '1' }])).toEqual([]);
  expect(replacedBy('2', [{ id: 'b', no: '' }])).toHaveLength(1);
  expect(linkedText({ no: 'DEC-0002', clause: '1' })).toBe('DEC-0002 조항 1');
  expect(linkedText({ no: 'DEC-0002' })).toBe('DEC-0002');
});

test('저장할 값 — 새 조항은 번호 없이 임시 열쇠로, 있는 조항은 줄 ID와 번호 그대로', () => {
  const draft = draftOf('제목', {
    'dec.date': '2026-12-03',
    'dec.owner': 'm1',
    'dec.context': '맥락',
    dcl_lines: [clause('1', 4)],
  });
  draft.clauses.push({ key: 'n1', text: ' 새 조항 ' });
  const created = toFieldValues(draft);
  expect(created['dec.status']).toBeUndefined();
  expect(created['dec.options']).toBeUndefined();
  expect(created.dcl_lines).toEqual([
    { line_id: 4, 'dcl.no': '1', 'dcl.text': '조항 1' },
    { client_line_key: 'n1', 'dcl.text': '새 조항' },
  ]);
  expect(toFieldValues(draft, '제안')['dec.status']).toBe('제안');
});

test('변경 요청의 칸 — 바뀐 머리 칸과 고친 · 뺀 · 더한 조항만 싣는다', () => {
  const before = draftOf('제목', {
    'dec.date': '2026-12-03',
    'dec.owner': 'm1',
    'dec.context': '맥락',
    dcl_lines: [clause('1', 1), clause('2', 2)],
  });
  expect(proposalChanges(before, before)).toEqual([]);
  const after = {
    ...before,
    title: '새 제목',
    result: '결과',
    clauses: [
      { ...before.clauses[0], text: '고친 조항' },
      { key: 'n1', text: '더한 조항' },
    ],
  };
  expect(proposalChanges(before, after)).toEqual([
    { path: { field: 'title' }, new_value: '새 제목' },
    { path: { field: 'dec.result' }, new_value: '결과' },
    { path: { array: 'dcl_lines', line_id: 1, field: 'dcl.text' }, new_value: '고친 조항' },
    { path: { array: 'dcl_lines', line_id: 2 }, new_value: null },
    { path: { array: 'dcl_lines', client_line_key: 'n1' }, new_value: { 'dcl.text': '더한 조항' } },
  ]);
});

test('목록 조건 — 기본은 지금 유효한 결정만, 모두 보기면 거르지 않는다', () => {
  expect(listFilters({ status: '', owner: '', all: false })).toEqual([
    'superseded:ne:전부 대체',
    'dec.status:in:제안,승인',
  ]);
  expect(listFilters({ status: '', owner: '', all: true })).toEqual([]);
  expect(listFilters({ status: '반려', owner: 'm1', all: false })).toEqual([
    'dec.status:eq:반려',
    'dec.owner:eq:m1',
    'superseded:ne:전부 대체',
  ]);
  // 상태 칸의 대체 표시는 대체 표시 열로 — 기본 거르기(전부 대체 빼기)와 섞지 않는다
  expect(listFilters({ status: '전부 대체', owner: '', all: false })).toEqual([
    'superseded:eq:전부 대체',
  ]);
});

test('오늘 — 이 기기의 달력 날짜(시간대와 무관하게 받은 시각의 연 · 월 · 일)', () => {
  expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  expect(today(new Date(2026, 11, 3, 0, 1))).toBe('2026-12-03');
});

test('쓰기 권한 — 종류 규칙이 아직 없으면 결정 쓰기 행위로 본다', () => {
  const base = { project_archived: false } as never as Record<string, unknown>;
  expect(canWriteDecisions(undefined)).toBe(false);
  expect(canWriteDecisions({ ...base, actions: ['P-REQ'] } as never)).toBe(false);
  expect(canWriteDecisions({ ...base, actions: ['P-DECISION-WRITE'] } as never)).toBe(true);
  expect(
    canWriteDecisions({
      ...base,
      actions: ['P-DECISION-WRITE'],
      record_kind_actions: { 결정: 'P-OTHER' },
    } as never),
  ).toBe(false);
});
