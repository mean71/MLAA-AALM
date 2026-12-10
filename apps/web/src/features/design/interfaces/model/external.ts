import type { KindScreen } from '../../../foundation/records';

/** 외부 연계의 코드 값 — 서버 종류 정의와 같다 */
const DIRECTIONS = ['보냄', '받음', '주고받음'] as const;
const METHODS_OF_EXTERNAL = ['API', '파일', 'DB 연계', '메시지'] as const;

const long = (key: string, label: string, designId?: string) => ({
  key,
  label,
  type: 'text' as const,
  multiline: true,
  max: 20000,
  designId,
});
const short = (key: string, label: string, designId?: string) => ({
  key,
  label,
  type: 'text' as const,
  max: 200,
  designId,
});

export function externalScreen(names: ReadonlyMap<string, string> = new Map()): KindScreen {
  const fields = [
    {
      key: 'ext.partner',
      label: '상대 시스템',
      designId: 'PG-DSN-33:f-sys',
      type: 'id' as const,
      required: true,
      format: (value: unknown) => names.get(String(value)) ?? '이름을 모르는 기록',
    },
    {
      key: 'ext.dir',
      label: '방향',
      type: 'code' as const,
      options: DIRECTIONS,
      required: true,
      designId: 'PG-DSN-33:f-dir',
    },
    {
      key: 'ext.method',
      label: '방식',
      designId: 'PG-DSN-33:f-way',
      type: 'code' as const,
      options: METHODS_OF_EXTERNAL,
      required: true,
    },
    short('ext.proto', '프로토콜', 'PG-DSN-33:f-proto'),
    short('ext.cycle', '주기', 'PG-DSN-33:f-cycle'),
    short('ext.time', '시각'),
    short('ext.caller', '부르는 앱', 'PG-DSN-33:f-app'),
    long('ext.payload', '넘어가는 데이터', 'PG-DSN-33:f-data'),
    long('ext.error', '안 될 때의 처리', 'PG-DSN-33:f-fail'),
    long('ext.retry', '다시 처리'),
    long('ext.security', '보안', 'PG-DSN-33:f-sec'),
    long('ext.quota', '한도 · 요금', 'PG-DSN-33:f-lim'),
  ];
  return {
    kind: '외부 연계',
    noun: '외부 연계',
    fields,
    peekFields: ['ext.partner', 'ext.dir', 'ext.method'],
    detailFields: [...fields.map((field) => field.key), '@description'],
    lineArrays: [],
  };
}

/** 전문 항목 — 이름은 기록 이름을 그대로 쓴다(저장할 때 같이 채운다) */
export function messageFieldScreen(names: ReadonlyMap<string, string> = new Map()): KindScreen {
  return {
    kind: '전문 항목',
    noun: '전문 항목',
    fields: [
      { key: 'exf.type', label: '형', type: 'text', required: true, max: 200 },
      { key: 'exf.len', label: '길이', type: 'text', max: 200 },
      { key: 'exf.required', label: '꼭 있어야 함', type: 'boolean' },
      {
        key: 'exf.ours',
        label: '우리 쪽 컬럼',
        type: 'id',
        format: (value) => names.get(String(value)) ?? '이름을 모르는 기록',
      },
    ],
    peekFields: ['exf.type'],
    detailFields: ['exf.type', 'exf.len', 'exf.required', 'exf.ours'],
    lineArrays: [],
  };
}
