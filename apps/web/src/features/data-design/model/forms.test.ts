import { describe, expect, it } from 'vitest';

import type { GetApiV1MePermissionsResponse } from '../../../shared/api/generated/types.gen';
import { checkDraft } from '../../foundation/records';
import type { DesignRecord } from './data-design';
import { canWriteDesign, designScreen, nameOf, newValues, nextOrder, toSave } from './forms';

describe('데이터 설계 편집 정의', () => {
  it('새 테이블의 처음 값 — 꼭 고를 칸은 첫 값, 예/아니오는 아니오, 나머지는 비움', () => {
    const values = newValues('table', { 'tbl.subject': '회원' });
    expect(values['tbl.type']).toBe('기본');
    expect(values['tbl.view']).toBe('둘 다');
    expect(values['tbl.subject']).toBe('회원');
    expect(values).not.toHaveProperty('tbl.pname');
    expect(newValues('column')['col.notnull']).toBe(false);
    expect(newValues('relation')).not.toHaveProperty('trl.on_delete');
  });

  it('공통 틀의 칸 검사 — 이름이 비거나 꼭 고를 칸이 비면 걸린다', () => {
    const screen = designScreen('relation');
    const errors = checkDraft(screen, { title: '', values: newValues('relation') });
    expect(Object.keys(errors).sort()).toEqual(['@title', 'trl.child', 'trl.parent']);
    expect(
      checkDraft(screen, {
        title: '회원 주문',
        values: newValues('relation', { 'trl.parent': 't1', 'trl.child': 't2' }),
      }),
    ).toEqual({});
  });

  it('저장할 값 — 이름을 논리 이름에 넣고, 비운 예/아니오는 아니오, 편집 밖 칸은 그대로', () => {
    const values = toSave('column', ' 이메일 ', {
      'col.table': 't1',
      'col.order': 3,
      'col.pii': true,
      'col.range': '0 ~ 100',
    });
    expect(values).toEqual({
      'col.table': 't1',
      'col.order': 3,
      'col.lname': '이메일',
      'col.notnull': false,
      'col.pii': true,
      'col.enc': false,
      'col.range': '0 ~ 100',
    });
    expect(toSave('rule', '주문 보존', { 'itr.text': '탈퇴해도 주문은 남긴다' })).toEqual({
      'itr.text': '탈퇴해도 주문은 남긴다',
    });
  });

  it('고칠 때의 처음 이름 — 논리 이름이 있으면 그것, 없으면 기록 제목', () => {
    expect(nameOf('table', { title: 'TBL', field_values: { 'tbl.lname': '회원' } })).toBe('회원');
    expect(nameOf('table', { title: '회원', field_values: {} })).toBe('회원');
    expect(nameOf('relation', { title: '회원 주문', field_values: {} })).toBe('회원 주문');
  });

  it('가리키는 칸은 이름으로 보인다 — 모르는 ID는 그대로', () => {
    const screen = designScreen('table', new Map([['t9', 'TBL-0009 회원']]));
    const field = screen.fields.find((item) => item.key === 'tbl.super');
    expect(field?.format?.('t9')).toBe('TBL-0009 회원');
    expect(field?.format?.('x')).toBe('x');
    expect(designScreen('rule').detailFields).toEqual([]);
    expect(designScreen('column').detailFields).toEqual(['@description']);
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

describe('인덱스 · 테이블 제약 편집 정의', () => {
  it('컬럼 줄은 고른 차례대로 담는 줄 배열이다', () => {
    expect(designScreen('index').lineArrays).toMatchObject([
      { name: 'idxc_lines', pick: { field: 'idc.col', ordered: true, required: true } },
    ]);
    expect(designScreen('constraint').lineArrays).toMatchObject([
      { name: 'tcnc_lines', pick: { field: 'tcc.col' } },
    ]);
    expect(designScreen('column').lineArrays).toEqual([]);
  });

  it('제약의 이름 칸은 제약 이름을 겸하고, 인덱스의 이름은 기록 이름뿐이다', () => {
    expect(toSave('constraint', ' pk_order ', { 'tcn.kind': '기본 키' })).toEqual({
      'tcn.kind': '기본 키',
      'tcn.pname': 'pk_order',
    });
    expect(toSave('index', 'ix_order', {})).toEqual({ 'idx.unique': false });
  });
});
