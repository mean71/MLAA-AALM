import { BODY_KEY, type FieldValues, type KindScreen } from '../../../foundation/records';
import type { RecordNames } from './api-screen';

/** 칸이 놓이는 쪽 — 요청(경로 · 질의 · 머리 · 요청 본문) · 응답(응답 본문) */
export type FieldSide = 'request' | 'response';

export const REQUEST_LOCS = ['경로', '질의', '머리', '요청 본문'] as const;
export const NAME_KEY = 'apf.name';

/**
 * 종류 「API 칸」의 화면 정의 — 편집 패널 · 저장 충돌이 이 정의 하나로 그린다.
 * 칸 키 · 글자 수는 서버의 종류 정의와 같다. 칸 이름은 기록의 이름으로 묻고 저장할 때 이름 칸에 같이 넣는다.
 * 어느 API의 칸인지와 응답 칸의 위치는 사람이 적지 않는다 — 더하는 자리에서 정해진다.
 */
export function apiFieldScreen(side: FieldSide, names: RecordNames = new Map()): KindScreen {
  const name = (value: unknown) => names.get(String(value)) ?? '이름을 모르는 기록';
  return {
    kind: 'API 칸',
    noun: side === 'request' ? '요청 칸' : '응답 칸',
    fields: [
      { key: 'apf.api', label: '인터페이스', type: 'id', format: name, readOnly: true },
      { key: NAME_KEY, label: '칸 이름', type: 'text', readOnly: true },
      side === 'request'
        ? {
            key: 'apf.loc',
            label: '위치',
            type: 'code',
            options: REQUEST_LOCS,
            required: true,
          }
        : { key: 'apf.loc', label: '위치', type: 'code', readOnly: true },
      ...(side === 'response'
        ? [
            {
              key: 'apf.status',
              label: '상태 코드',
              type: 'text' as const,
              max: 10,
              hint: '예: 200',
            },
          ]
        : []),
      {
        key: 'apf.type',
        label: '타입',
        type: 'text',
        required: true,
        max: 200,
        hint: '예: string · integer · boolean · array · object',
        designId: 'PG-DSN-31-T1:f-ctype',
      },
      {
        key: 'apf.required',
        label: '꼭 있어야 하는 칸',
        type: 'boolean',
        designId: 'PG-DSN-31-T1:f-creq',
      },
      { key: 'apf.fmt', label: '형식', type: 'text', max: 200, hint: '예: uuid · date-time' },
      { key: 'apf.example', label: '예시 값', type: 'text', max: 500 },
      {
        key: 'apf.src',
        label: '원천 컬럼',
        type: 'id',
        format: name,
        designId: 'PG-DSN-31-T1:f-csrc',
      },
      {
        key: 'apf.calc_rule',
        label: '계산 규칙',
        type: 'text',
        multiline: true,
        max: 20000,
        hint: '컬럼 하나에서 오지 않는 값이면 어떻게 만드는지',
        designId: 'PG-DSN-31-T1:f-crule',
      },
    ],
    peekFields: ['apf.type'],
    detailFields: [BODY_KEY, 'apf.loc', 'apf.type', 'apf.required', 'apf.src', 'apf.calc_rule'],
    lineArrays: [],
  };
}

/** 새 칸의 처음 값 — 어느 API의 어느 쪽인지. 필수 여부는 「아니요」에서 시작한다 */
export function newFieldValues(apiId: string, side: FieldSide): FieldValues {
  return {
    'apf.api': apiId,
    'apf.loc': side === 'request' ? '질의' : '응답 본문',
    'apf.required': false,
    ...(side === 'response' ? { 'apf.status': '200' } : {}),
  };
}

/** 저장할 값 — 기록의 이름을 칸 이름으로 같이 넣는다 */
export function fieldValuesToSave(title: string, values: FieldValues): FieldValues {
  return { ...values, [NAME_KEY]: title.trim() };
}

/** 칸의 위치에서 쪽을 읽는다 */
export function sideOfLoc(loc: unknown): FieldSide {
  return loc === '응답 본문' ? 'response' : 'request';
}
