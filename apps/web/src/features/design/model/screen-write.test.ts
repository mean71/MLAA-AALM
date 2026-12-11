import { describe, expect, test } from 'vitest';

import {
  checkAction,
  checkItem,
  checkScreen,
  dropItem,
  itemKindOf,
  lineChanges,
  numberProblem,
  putLine,
  suggestNumber,
  triggersFor,
} from './screen-write';

describe('화면 번호', () => {
  test('탭 · 대화 상자는 부모 번호 뒤에 다음 차례, 그 밖은 부모와 같은 묶음의 다음 번호', () => {
    const used = ['PG-DSN-11', 'PG-DSN-12', 'PG-DSN-12-T1', 'PG-DSN-12-T2', 'PG-REQ-40'];
    expect(suggestNumber('탭', 'PG-DSN-12', used)).toBe('PG-DSN-12-T3');
    expect(suggestNumber('대화 상자', 'PG-DSN-12', used)).toBe('PG-DSN-12-D1');
    expect(suggestNumber('상세', 'PG-DSN-11', used)).toBe('PG-DSN-13');
    expect(suggestNumber('목록', '', used)).toBe('');
  });

  test('꼴이 맞지 않거나 종류와 꼬리가 다르면 까닭을 준다', () => {
    expect(numberProblem('PG-DSN-12-D1', '대화 상자')).toBeNull();
    expect(numberProblem('PG-DSN-12', '탭')).not.toBeNull();
    expect(numberProblem('화면1', '목록')).not.toBeNull();
  });

  test('탭 · 대화 상자는 부모가 있어야 하고, 꼭 있어야 하는 칸을 알린다', () => {
    const errors = checkScreen({ 'scr.page_kind': '탭', 'scr.ext_no': 'PG-A-1-T1' }, true);
    expect(Object.keys(errors).sort()).toEqual(
      ['@title', 'scr.done', 'scr.parent', 'scr.persona', 'scr.purpose'].sort(),
    );
  });
});

describe('구성요소 · 동작', () => {
  test('값의 갈래와 계기는 UI 유형에서 정해진다', () => {
    expect(itemKindOf('버튼')).toBe('버튼');
    expect(itemKindOf('링크')).toBe('링크');
    expect(itemKindOf('표(그리드)')).toBe('표');
    expect(itemKindOf('입력 필드')).toBe('입력');
    expect(itemKindOf('우리만의 유형')).toBe('표시');
    expect(triggersFor(undefined)).toEqual(['화면 열림']);
    expect(triggersFor({ 'sci.ui_type': '버튼' })).toEqual(['누름']);
  });

  test('표는 열 하나, 드롭다운은 선택지 둘이 있어야 하고 같은 영역의 같은 이름은 안 된다', () => {
    const record = { sci_lines: [{ line_id: 1, 'sci.name': '이름', 'sci.parent': '1' }] };
    const base = { 'sci.name': '이름', 'sci.parent': '1' };
    expect(checkItem({ ...base, 'sci.ui_type': '표(그리드)' }, record)).toMatchObject({
      'sci.name': expect.any(String),
      'sci.columns': expect.any(String),
    });
    expect(
      checkItem({ ...base, 'sci.ui_type': '드롭다운', 'sci.options': '하나' }, record, 1),
    ).toHaveProperty(['sci.options']);
  });

  test('같은 구성요소 · 계기 · 조건의 동작은 겹쳐 적지 않는다', () => {
    const record = { sca_lines: [{ line_id: 1, 'sca.item': '3', 'sca.trigger': '누름' }] };
    const values = {
      'sca.item': '3',
      'sca.trigger': '누름',
      'sca.process': 'ㄱ',
      'sca.on_fail': 'ㄴ',
    };
    expect(checkAction(values, record)).toHaveProperty(['sca.item']);
    expect(checkAction(values, record, 1)).toEqual({});
  });

  test('구성요소를 지우면 그 동작 · 검증 · 영역 배치가 함께 빠진다', () => {
    const next = dropItem(
      {
        sci_lines: [{ 'sci.no': '1' }, { 'sci.no': '2' }],
        scl_lines: [{ 'scl.area': '1' }],
        sca_lines: [{ 'sca.item': '1' }, { 'sca.item': '2' }],
        scv_lines: [{ 'scv.item': '1' }],
      },
      '1',
    );
    expect(next).toMatchObject({
      sci_lines: [{ 'sci.no': '2' }],
      scl_lines: [],
      sca_lines: [{ 'sca.item': '2' }],
      scv_lines: [],
    });
  });

  test('승인본은 바뀐 줄만 변경 요청의 칸 경로로 낸다', () => {
    const before = {
      sca_lines: [
        { line_id: 1, 'sca.process': '가' },
        { line_id: 2, 'sca.process': '나' },
      ],
    };
    const after = putLine(
      { sca_lines: [{ line_id: 1, 'sca.process': '고침' }] },
      'sca_lines',
      { 'sca.process': '새 줄', 'sca.cond': ' ' },
      'k1',
    );
    expect(lineChanges(before, after)).toEqual([
      { path: { array: 'sca_lines', line_id: 1 }, new_value: { 'sca.process': '고침' } },
      { path: { array: 'sca_lines', line_id: 2 }, new_value: null },
      {
        path: { array: 'sca_lines', client_line_key: 'k1' },
        new_value: { 'sca.process': '새 줄' },
      },
    ]);
  });
});
