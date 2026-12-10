import { describe, expect, it } from 'vitest';

import { checkDraft } from '../../../foundation/records';
import {
  apiFieldScreen,
  fieldValuesToSave,
  newFieldValues,
  REQUEST_LOCS,
  sideOfLoc,
} from './api-field-screen';

const shown = (side: 'request' | 'response') =>
  apiFieldScreen(side)
    .fields.filter((field) => !field.readOnly)
    .map((field) => field.key);

describe('API 칸 화면 정의', () => {
  it('요청 칸은 위치를 고르고 상태 코드를 묻지 않는다', () => {
    expect(shown('request')).toEqual([
      'apf.loc',
      'apf.type',
      'apf.required',
      'apf.fmt',
      'apf.example',
      'apf.src',
      'apf.calc_rule',
    ]);
    const loc = apiFieldScreen('request').fields.find((field) => field.key === 'apf.loc');
    expect(loc?.options).toEqual(REQUEST_LOCS);
  });

  it('응답 칸은 위치를 묻지 않고 상태 코드를 묻는다', () => {
    expect(shown('response')).toEqual([
      'apf.status',
      'apf.type',
      'apf.required',
      'apf.fmt',
      'apf.example',
      'apf.src',
      'apf.calc_rule',
    ]);
  });

  it('어느 인터페이스의 칸인지와 칸 이름은 양식에 두지 않는다', () => {
    const hidden = apiFieldScreen('response')
      .fields.filter((field) => field.readOnly)
      .map((field) => field.key);
    expect(hidden).toEqual(['apf.api', 'apf.name', 'apf.loc']);
  });

  it('새 칸은 그 인터페이스와 쪽에서 시작한다', () => {
    expect(newFieldValues('api-1', 'request')).toEqual({
      'apf.api': 'api-1',
      'apf.loc': '질의',
      'apf.required': false,
    });
    expect(newFieldValues('api-1', 'response')).toEqual({
      'apf.api': 'api-1',
      'apf.loc': '응답 본문',
      'apf.required': false,
      'apf.status': '200',
    });
  });

  it('이름과 타입이 차면 걸리는 칸이 없고, 타입이 비면 그 칸에 알린다', () => {
    const screen = apiFieldScreen('request');
    const values = newFieldValues('api-1', 'request');
    expect(checkDraft(screen, { title: 'q', values: { ...values, 'apf.type': 'string' } })).toEqual(
      {},
    );
    expect(checkDraft(screen, { title: 'q', values })['apf.type']).toBe('타입을(를) 정해 주세요');
  });

  it('저장할 때 기록의 이름을 칸 이름으로 같이 넣는다', () => {
    expect(fieldValuesToSave(' page ', { 'apf.type': 'integer' })).toEqual({
      'apf.type': 'integer',
      'apf.name': 'page',
    });
  });

  it('위치에서 쪽을 읽는다', () => {
    expect(sideOfLoc('응답 본문')).toBe('response');
    expect(sideOfLoc('머리')).toBe('request');
  });
});
