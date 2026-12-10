import { describe, expect, it } from 'vitest';

import { checkDraft } from '../../../foundation/records';
import { QUERY_SCREEN } from './query-screen';

describe('조회 정의 화면 정의', () => {
  it('칸 셋 가운데 쪽 넘김만 비워 둘 수 있다', () => {
    expect(QUERY_SCREEN.fields.map((field) => [field.key, !!field.required])).toEqual([
      ['qry.purpose', true],
      ['qry.scope', true],
      ['qry.paging', false],
    ]);
  });

  it('이름 · 조회 목적 · 권한 범위가 차면 걸리는 칸이 없다', () => {
    const values = { 'qry.purpose': '요구를 찾아 읽는다', 'qry.scope': '프로젝트 구성원' };
    expect(checkDraft(QUERY_SCREEN, { title: '요구 목록 조회', values })).toEqual({});
  });

  it('빈 칸은 그 칸의 까닭으로 알린다', () => {
    const errors = checkDraft(QUERY_SCREEN, { title: '요구 목록 조회', values: {} });
    expect(errors['qry.purpose']).toBe('조회 목적을(를) 정해 주세요');
    expect(errors['qry.scope']).toBe('권한 범위을(를) 정해 주세요');
    expect(errors['qry.paging']).toBeUndefined();
  });
});
