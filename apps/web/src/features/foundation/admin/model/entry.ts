import type { OpsServiceControls } from '../../../../shared/api/generated/types.gen';

/** 서비스 관리 입구의 주소 — 서비스 관리자 계정이 로그인하면 여기로 온다 */
export const OPS_ENTRY_PATH = '/ops';

/** 운영 제어 · 가입 초대의 주소 */
export const OPS_CONTROLS_PATH = '/ops/invitations';

/** 문제 보고 처리의 주소 */
export const OPS_REPORTS_PATH = '/ops/reports';

/** 입구 요약이 싣는 최근 운영 사건 줄 수 */
export const RECENT_EVENTS = 5;

/** 입구 요약을 보려면 있어야 하는 행위 — 값의 주인 화면(운영 제어)이 읽는 조회와 같은 판정 */
export const SUMMARY_ACTION = 'P-OP-SERVICE-CONTROL';

/** 서비스 관리 한눈에 — 가입 문 · 오늘 가입 · 오늘 보낸 인증번호 · 최근 운영 사건 */
export interface EntrySummary {
  gate: string;
  /** 오늘 실제로 받는 값이 저장한 값과 다르면 그 값(상한에 닿음) */
  gateToday: string | null;
  signup: { today: number; limit: string; reached: boolean };
  code: { today: number; limit: string; reached: boolean };
  recent: OpsServiceControls['history'];
}

/**
 * 가입 문 조회 한 번에서 입구 요약을 계산한다 — 새 조회 없이, 주인 화면(운영 제어 · 가입 초대)이 보는 값과 같은 값.
 * 최근 운영 사건은 운영 제어 바꿈의 앞 다섯 줄(새것이 위)이다.
 */
export function entrySummary(data: OpsServiceControls): EntrySummary {
  return {
    gate: data.gate.value,
    gateToday: data.gate.effective !== data.gate.value ? data.gate.effective : null,
    signup: {
      today: data.signup.today,
      limit: data.signup.limit,
      reached: data.signup.reached_today,
    },
    code: { today: data.code.today, limit: data.code.limit, reached: data.code.reached_today },
    recent: [...data.history]
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .slice(0, RECENT_EVENTS),
  };
}
