import { expect, test } from 'vitest';
import { t } from '../../../shared/i18n/t';
import {
  changeFieldName,
  kindName,
  lineLookup,
  pathOf,
  recordPath,
  resubmitValues,
  changedValueText,
  valueText,
  type ChangeRequest,
} from './change-requests';

test('변경 요청의 대상 기록은 종류에 맞는 화면으로 연다', () => {
  expect(recordPath('p1', '요구', 'r1')).toBe('/projects/p1/requirements/r1');
  // 기능 영역은 상세 화면이 따로 없고 요구사항 목록의 목차에서 편집한다
  expect(recordPath('p1', '요구사항 문서', 'a1')).toBe('/projects/p1/requirements');
  // 여는 화면이 없는 종류는 링크를 두지 않는다
  expect(recordPath('p1', '테이블', 't1')).toBeNull();
});

test('다시 올리기 — 그 기록에서 바꾸려던 칸 값만 옮기고 줄 · 배열 칸은 수로 센다', () => {
  const request: ChangeRequest = {
    id: 'cr-1',
    status: '낡음',
    acc_id: 'a1',
    change_request_at: '2026-12-01T00:00:00Z',
    targets: [
      {
        target_id: 'r1',
        seen_ver: 2,
        changes: [
          { path: { field: 'title' }, old: '앞', new_value: '바꾸려던 이름' },
          { path: { field: 'req.status' }, old: '후보', new_value: '보류' },
          { path: { array: 'aci_lines', line_id: 3 }, new_value: { 'aci.text': '줄' } },
          { path: { field: 'rqa.area' }, new_value: ['보안'] },
        ],
      },
    ],
  };
  expect(resubmitValues(request, 'r1')).toEqual({
    values: { title: '바꾸려던 이름', 'req.status': '보류' },
    skipped: 2,
  });
  expect(resubmitValues(request, 'r2')).toBeNull();
});

test('칸 이름 — 칸 키 · 줄 ID를 내지 않고 표시 이름과 줄 이름(줄 구분 + 하위 번호)으로', () => {
  const line = {
    line_id: 7,
    'aci.text': '패스키로 로그인한다',
    'aci.line_no': '1-2',
    'aci.line_kind': '수용 기준',
  };
  const lines = lineLookup({ aci_lines: [line] });
  const name = (change: Parameters<typeof changeFieldName>[0]) => changeFieldName(change, t, lines);
  expect(name({ path: { field: 'aci.moscow', array: 'aci_lines', line_id: 7 } })).toBe(
    '수용 기준 1-2 · 우선순위(MoSCoW)',
  );
  expect(name({ path: { array: 'aci_lines', line_id: 7 }, old: line })).toBe('수용 기준 1-2');
  expect(
    name({
      path: { array: 'aci_lines', client_line_key: 'n1' },
      new_value: { ...line, 'aci.line_no': '3' },
    }),
  ).toBe('새 줄 · 수용 기준 3');
  // 줄을 찾지 못하면 ID 대신 「수용 기준 · 업무 규칙 줄」
  expect(
    changeFieldName({ path: { field: 'aci.release', array: 'aci_lines', line_id: 99 } }, t),
  ).toBe('수용 기준 · 업무 규칙 줄 · 릴리스');
  expect(name({ path: { field: 'rqa.area' } })).toBe('적용 분야');
  expect(name({ path: { field: 'rg.status' } })).toBe('문서 상태');
  // 모르는 칸 키는 그대로 내지 않는다
  expect(name({ path: { field: 'x.unknown' } })).toBe('기타 칸');
  for (const text of [
    name({ path: { field: 'aci.moscow', array: 'aci_lines', line_id: 7 } }),
    name({ path: { field: 'req.driver' } }),
  ])
    expect(text).not.toMatch(/aci\.|req\.|줄 \d/);
});

test('값 — 목록 · 예 아니오 · 줄 묶음 · 기록 ID를 사람이 읽는 글로', () => {
  expect(valueText(['시험', '시연'])).toBe('시험 · 시연');
  expect(valueText(true)).toBe('예');
  expect(valueText(false)).toBe('아니오');
  expect(
    valueText({
      line_id: 3,
      'aci.text': '틀리면 거부된다',
      'aci.release': 1,
      'aci.moscow': '필수',
      verify_methods: ['시험'],
    }),
  ).toBe('틀리면 거부된다 — 릴리스 1 · 우선순위(MoSCoW) 필수 · 검증 방법 시험');
  // 릴리스를 비운 줄은 「미정」
  expect(valueText({ line_id: 4, 'aci.text': '언젠가 한다' })).toBe('언젠가 한다 — 릴리스 미정');
  const id = '01a235fc-f4d5-7cd7-9b9c-f4189ec90d52';
  expect(valueText(id, (value) => (value === id ? '회원 관리' : undefined))).toBe('회원 관리');
  expect(valueText(id)).toBe('다른 기록');
});

test('글로 적은 칸 경로를 구조로 읽는다', () => {
  expect(pathOf('aci_lines#3#aci.text')).toEqual({
    array: 'aci_lines',
    line_id: 3,
    field: 'aci.text',
  });
  expect(pathOf('req.group')).toEqual({ field: 'req.group' });
  expect(kindName('요구사항 문서')).toBe('기능 영역');
});

test('바뀌는 칸이 줄의 릴리스이고 비었으면 「미정」', () => {
  expect(changedValueText('aci.release', null)).toBe('미정');
  expect(changedValueText('aci.release', undefined)).toBe('미정');
  expect(changedValueText('aci.release', 2)).toBe('2');
  expect(changedValueText('aci.moscow', null)).toBe('');
});
