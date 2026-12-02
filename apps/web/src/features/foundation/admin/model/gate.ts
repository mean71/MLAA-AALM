import type {
  OpsGateItem,
  OpsGateResult,
  OpsServiceControls,
} from '../../../../shared/api/generated/types.gen';

/** 이 화면에서 바꾸는 운영 제어 — 주소의 열쇠와 운영 제어 이름 */
export const CONTROLS = {
  gate: { key: 'signup-gate', name: '가입 문' },
  signup: { key: 'signup-daily-limit', name: '하루 가입 상한' },
  code: { key: 'code-daily-limit', name: '인증번호 하루 상한' },
} as const;

export type ControlId = keyof typeof CONTROLS;
export type GateValue = '열림' | '초대만' | '닫힘';
export const GATE_VALUES: readonly GateValue[] = ['열림', '초대만', '닫힘'];
export type GateResultValue = OpsGateResult['result'];
export const RESULTS: readonly GateResultValue[] = ['통과', '줄임', '해당 없음'];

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

/** 편집 중인 관문 한 줄 */
export interface GateDraft {
  gate: string;
  result: GateResultValue | '';
  done: string;
  risk: string;
  owner: string;
  reviewOn: string;
}

export function emptyGates(checklist: readonly OpsGateItem[]): GateDraft[] {
  return checklist.map((item) => ({
    gate: item.gate,
    result: '',
    done: '',
    risk: '',
    owner: '',
    reviewOn: '',
  }));
}

/** 오늘(서비스 날짜 — 한국 시각) YYYY-MM-DD */
export function serviceToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** 관문 줄의 빈 곳 — 결과를 고르지 않은 줄, 줄임인데 넷 칸 가운데 빈 칸, 다시 볼 날이 오늘 뒤가 아닌 줄 */
export function gateProblems(rows: readonly GateDraft[], today: string = serviceToday()): number {
  let problems = 0;
  for (const row of rows) {
    if (!row.result) {
      problems += 1;
    } else if (row.result === '줄임') {
      const blank = [row.done, row.risk, row.owner, row.reviewOn].some((v) => !v.trim());
      if (blank || row.reviewOn <= today) {
        problems += 1;
      }
    }
  }
  return problems;
}

/** 보낼 관문 줄 — 줄임일 때만 넷 칸을 싣는다(앞뒤 빈칸을 뗀 값) */
export function gateResults(rows: readonly GateDraft[]): OpsGateResult[] {
  return rows.map((row) =>
    row.result === '줄임'
      ? {
          gate: row.gate,
          result: row.result,
          done: row.done.trim(),
          risk: row.risk.trim(),
          owner: row.owner.trim(),
          review_on: row.reviewOn,
        }
      : { gate: row.gate, result: row.result as GateResultValue },
  );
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

/** 「다시 볼 날」이 지난 줄인가 */
export function overdue(row: OpsGateResult, today: string = serviceToday()): boolean {
  return row.result === '줄임' && !!row.review_on && row.review_on <= today;
}

export type ServiceControls = OpsServiceControls;
