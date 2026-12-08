import { describe, expect, it } from 'vitest';

import type { GetApiV1MePermissionsResponse } from '../../../shared/api/generated/types.gen';
import type { DesignRecord } from './data-design';
import {
  canWriteDesign,
  draftOf,
  emptyDraft,
  keepOutside,
  nextOrder,
  toWrite,
  validate,
} from './forms';

describe('데이터 설계 양식', () => {
  it('새 테이블의 처음 값 — 고름은 첫 값, 예/아니오는 아니오, 나머지는 빈 칸', () => {
    const draft = emptyDraft('table', { 'tbl.subject': '회원' });
    expect(draft['tbl.type']).toBe('기본');
    expect(draft['tbl.view']).toBe('둘 다');
    expect(draft['tbl.subject']).toBe('회원');
    expect(draft['tbl.lname']).toBe('');
    expect(emptyDraft('column')['col.notnull']).toBe('아니오');
  });

  it('비울 수 없는 칸이 비면 · 수가 아니면 걸린다', () => {
    const draft = emptyDraft('table', { 'tbl.rows': '많음' });
    const errors = validate('table', draft);
    expect(Object.keys(errors).sort()).toEqual(['tbl.lname', 'tbl.rows']);
    expect(validate('table', { ...draft, 'tbl.lname': '회원', 'tbl.rows': '120' })).toEqual({});
  });

  it('저장할 값 — 제목은 논리 이름, 빈 선택 칸은 보내지 않고, 예/아니오 · 수는 제 꼴로', () => {
    const write = toWrite(
      'column',
      {
        ...emptyDraft('column'),
        'col.lname': '이메일',
        'col.order': '3',
        'col.pii': '예',
        description: '',
      },
      { 'col.table': 't1' },
    );
    expect(write.title).toBe('이메일');
    expect(write.description).toBeUndefined();
    expect(write.fieldValues).toEqual({
      'col.table': 't1',
      'col.lname': '이메일',
      'col.order': 3,
      'col.notnull': false,
      'col.pii': true,
      'col.enc': false,
      'col.view': '둘 다',
    });
  });

  it('규칙 제목은 규칙 글의 첫 줄, 관계 제목은 관계 이름 칸', () => {
    const rule = toWrite('rule', {
      ...emptyDraft('rule'),
      'itr.text': '탈퇴한 회원의 주문은 남긴다\n앱에서 지킴',
    });
    expect(rule.title).toBe('탈퇴한 회원의 주문은 남긴다');
    const relation = toWrite('relation', { ...emptyDraft('relation'), title: '회원 주문' });
    expect(relation.title).toBe('회원 주문');
    expect(relation.fieldValues).not.toHaveProperty('title');
  });

  it('저장된 기록을 양식 값으로 되돌리면 같은 값이 나온다', () => {
    const record: DesignRecord<object> = {
      id: 'c1',
      no: 'COL-0001',
      title: '이메일',
      version: 2,
      state: '초안',
      field_values: { 'col.lname': '이메일', 'col.order': 3, 'col.pii': true, 'col.enc': false },
    };
    const draft = draftOf('column', record);
    expect(draft['col.order']).toBe('3');
    expect(draft['col.pii']).toBe('예');
    expect(draft['col.notnull']).toBe('아니오');
    expect(toWrite('column', draft).fieldValues['col.pii']).toBe(true);
  });

  it('고쳐 저장할 때 양식 밖 칸은 지금 값을 두고 양식 칸은 새 값으로(비운 칸은 빠진다)', () => {
    const merged = keepOutside(
      'column',
      { 'col.range': '0 ~ 100', 'col.purge_mode': '값 비움', 'col.default': 'now()' },
      { 'col.lname': '점수' },
    );
    expect(merged).toEqual({
      'col.range': '0 ~ 100',
      'col.purge_mode': '값 비움',
      'col.lname': '점수',
    });
  });

  it('다음 컬럼 순서는 지금 가장 큰 순서 + 1', () => {
    const column = (order?: number): DesignRecord<{ 'col.order'?: number }> => ({
      id: String(order),
      no: '',
      version: 1,
      state: '초안',
      field_values: order === undefined ? {} : { 'col.order': order },
    });
    expect(nextOrder([])).toBe(1);
    expect(nextOrder([column(2), column(7), column()])).toBe(8);
  });

  it('쓰기 행위를 가졌을 때만 쓸 수 있다 — 종류에 걸린 행위를 먼저 본다', () => {
    const permissions = (actions: string[], kindActions?: Record<string, string>) =>
      ({ actions, record_kind_actions: kindActions }) as unknown as GetApiV1MePermissionsResponse;
    expect(canWriteDesign(undefined)).toBe(false);
    expect(canWriteDesign(permissions(['P-DATA-DESIGN-WRITE']))).toBe(true);
    expect(canWriteDesign(permissions(['P-DATA-DESIGN-WRITE'], { 테이블: 'P-OTHER' }))).toBe(false);
  });
});
