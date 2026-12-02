import type { OpsServiceControls } from '../../../../shared/api/generated/types.gen';

/** 이 화면에서 바꾸는 운영 제어 — 주소의 열쇠와 운영 제어 이름 */
export const CONTROLS = {
  gate: { key: 'signup-gate', name: '가입 문' },
  signup: { key: 'signup-daily-limit', name: '하루 가입 상한' },
  code: { key: 'code-daily-limit', name: '인증번호 하루 상한' },
} as const;

export type ControlId = keyof typeof CONTROLS;
export type GateValue = '열림' | '초대만' | '닫힘';
export const GATE_VALUES: readonly GateValue[] = ['열림', '초대만', '닫힘'];

const GATE_ORDER: readonly string[] = ['닫힘', '초대만', '열림'];

/** 올리는 바꿈인가 — 이전 값 → 새 값의 순서(닫힘 < 초대만 < 열림 · 상한 작음 < 큼). 서버와 같은 계산 */
export function raises(control: ControlId, from: string, to: string): boolean {
  if (control === 'gate') {
    const before = GATE_ORDER.indexOf(from);
    return before < 0 || GATE_ORDER.indexOf(to) > before;
  }
  const a = Number(from);
  const b = Number(to);
  return !Number.isInteger(a) || b > a;
}

/** 0 이상의 정수 글인가 */
export function isCount(value: string): boolean {
  return /^[0-9]{1,9}$/.test(value.trim());
}

/** 키 차례로 적은 압축 JSON — 서버가 같은 꼴로 다시 적어 지문을 대조한다 */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return '[' + value.map(canonical).join(',') + ']';
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}';
  }
  return JSON.stringify(value);
}

/** 화면에 보일 숫자 */
export function count(n: number): string {
  return n.toLocaleString('ko-KR');
}

export type ServiceControls = OpsServiceControls;
