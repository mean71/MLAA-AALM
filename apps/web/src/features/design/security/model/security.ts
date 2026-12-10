import type { KindScreen } from '../../../foundation/records';

/** 보안 설계의 코드 값 — 서버 종류 정의와 같다 */
export const LEVELS = ['상', '중', '하'] as const;
export type Level = (typeof LEVELS)[number];
export const STRIDE = ['위장', '변조', '부인', '정보 노출', '서비스 거부', '권한 상승'] as const;
const ASSET_KINDS = ['데이터', '기능', '자격 증명', '기반'] as const;
const SENSITIVITY = ['공개', '내부', '기밀', '개인정보'] as const;
const MEASURE_KINDS = ['예방', '탐지', '대응'] as const;

const WEIGHT: Record<string, number> = { 상: 3, 중: 2, 하: 1 };

/** 위험도 — 가능성 × 영향(1 ~ 9). 6 이상 상, 3 이상 중, 그 밖은 하. 둘 중 하나라도 없으면 없음 */
export function riskOf(likely: unknown, impact: unknown): Level | undefined {
  const score = (WEIGHT[String(likely)] ?? 0) * (WEIGHT[String(impact)] ?? 0);
  if (!score) return undefined;
  return score >= 6 ? '상' : score >= 3 ? '중' : '하';
}

export const SECURITY_VIEWS = [
  { id: 'asset', kind: '자산', label: '자산' },
  { id: 'boundary', kind: '신뢰 경계', label: '신뢰 경계' },
  { id: 'threat', kind: '위협', label: '위협' },
  { id: 'measure', kind: '대응책', label: '대응책' },
] as const;
export type SecurityView = (typeof SECURITY_VIEWS)[number]['id'];

export const viewOf = (value: string | null): SecurityView =>
  SECURITY_VIEWS.find((view) => view.id === value)?.id ?? 'threat';

export function assetScreen(): KindScreen {
  return {
    kind: '자산',
    noun: '자산',
    fields: [
      {
        key: 'ast.kind',
        label: '종류',
        type: 'code',
        options: ASSET_KINDS,
        required: true,
        designId: 'PG-DSN-06-D1:akind',
      },
      { key: 'ast.sens', label: '민감도', type: 'code', options: SENSITIVITY, required: true },
    ],
    peekFields: ['ast.kind', 'ast.sens'],
    detailFields: ['ast.kind', 'ast.sens', '@description'],
    lineArrays: [],
  };
}

export function boundaryScreen(): KindScreen {
  return {
    kind: '신뢰 경계',
    noun: '신뢰 경계',
    fields: [],
    peekFields: [],
    detailFields: ['@description'],
    lineArrays: [],
  };
}

export function threatScreen(names: ReadonlyMap<string, string> = new Map()): KindScreen {
  const name = (value: unknown) => names.get(String(value)) ?? '이름을 모르는 기록';
  return {
    kind: '위협',
    noun: '위협',
    fields: [
      {
        key: 'thr.stride',
        label: '분류',
        type: 'code',
        options: STRIDE,
        required: true,
        designId: 'PG-DSN-06-D1:stride',
      },
      {
        key: 'thr.scenario',
        label: '시나리오',
        type: 'text',
        multiline: true,
        required: true,
        max: 20000,
      },
      {
        key: 'thr.asset',
        label: '노리는 자산',
        type: 'id',
        format: name,
        designId: 'PG-DSN-06-D1:asset',
      },
      { key: 'thr.rel', label: '지나는 관계', type: 'id', format: name },
      {
        key: 'thr.likely',
        label: '가능성',
        type: 'code',
        options: LEVELS,
        required: true,
        designId: 'PG-DSN-06-D1:prob',
      },
      {
        key: 'thr.impact',
        label: '영향',
        type: 'code',
        options: LEVELS,
        required: true,
        designId: 'PG-DSN-06-D1:imp',
      },
      {
        key: 'thr.residual',
        label: '잔여 위험',
        type: 'code',
        options: LEVELS,
        designId: 'PG-DSN-06-D1:resid',
      },
    ],
    peekFields: ['thr.stride', 'thr.scenario'],
    detailFields: [
      'thr.stride',
      'thr.scenario',
      'thr.asset',
      'thr.rel',
      'thr.likely',
      'thr.impact',
      'thr.residual',
    ],
    lineArrays: [],
  };
}

export function measureScreen(): KindScreen {
  return {
    kind: '대응책',
    noun: '대응책',
    fields: [
      {
        key: 'ctm.kind',
        label: '종류',
        type: 'code',
        options: MEASURE_KINDS,
        required: true,
        designId: 'PG-DSN-06-D1:ckind',
      },
    ],
    peekFields: ['ctm.kind'],
    detailFields: ['ctm.kind', '@description'],
    lineArrays: [],
  };
}
