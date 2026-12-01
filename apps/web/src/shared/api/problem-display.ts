import type { HttpError } from './http-error';

/**
 * 실패를 화면에 보이는 모양. 화면은 이 값으로 부품을 고른다.
 * - not-found: 없음 화면 — 권한 없음과 같은 화면(있다는 것을 드러내지 않는다)
 * - session-ended: 세션 끝남 덮개 — 다시 로그인 뒤 원래 주소
 * - action-blocked: 그 단추 자리에 이유와 다음 행동(화면은 그대로)
 * - reconfirm: 패스키로 다시 확인한 뒤 같은 요청을 다시
 * - stale-version: 내가 본 버전이 낡음 — 그 기능이 가진 대화 상자
 * - state-conflict: 이유 + [지금 상태 다시 읽기]
 * - resend: 같은 요청 번호로 잠시 뒤 다시 / 결과 다시 읽기(사용자 문구 없음)
 * - form-error: 칸 옆 글 + 아이콘
 * - limit: 한도에 닿음 — 이유와 다음 조치
 * - rate-limited: 다시 시도할 수 있는 시각
 * - disconnected: 끊김 + [다시 시도], 쓰던 입력은 그대로
 */
export type ProblemShape =
  | 'not-found'
  | 'session-ended'
  | 'action-blocked'
  | 'reconfirm'
  | 'stale-version'
  | 'state-conflict'
  | 'resend'
  | 'form-error'
  | 'limit'
  | 'rate-limited'
  | 'disconnected';

/** 이유 코드가 정한 모양 — 상태 코드보다 앞선다 */
const BY_CODE: Readonly<Record<string, ProblemShape>> = {
  not_visible: 'not-found',
  unauthenticated: 'session-ended',
  strong_confirmation_required: 'reconfirm',
  version_conflict: 'stale-version',
  rev_mismatch: 'stale-version',
  state_changed: 'stale-version',
  requirements_changed: 'stale-version',
  request_in_progress: 'resend',
  request_id_conflict: 'resend',
  limit_exceeded: 'limit',
  guest_limit_reached: 'limit',
  rate_limited: 'rate-limited',
  resend_too_soon: 'rate-limited',
  verification_code_locked: 'rate-limited',
  schema_violation: 'form-error',
  value_check_failed: 'form-error',
};

/** 이유 코드가 없거나 모르는 코드일 때 상태 코드로 고른다 */
function byStatus(status: number): ProblemShape {
  if (status === 401) return 'session-ended';
  if (status === 402) return 'limit';
  if (status === 403) return 'action-blocked';
  if (status === 404) return 'not-found';
  if (status === 409) return 'state-conflict';
  if (status === 429) return 'rate-limited';
  if (status === 400 || status === 422) return 'form-error';
  return 'disconnected';
}

/**
 * 영향 범위가 바뀜 — 승인할 때 본 영향 미리보기가 그사이 달라졌다(409 version_conflict + 영향 지문 칸).
 * 모양은 stale-version 그대로이고, 화면은 이 판정으로 미리보기를 다시 읽고 달라진 수를 띠로 보인다.
 */
export function isImpactChanged(error: Pick<HttpError, 'status' | 'code' | 'errors'>): boolean {
  return (
    error.status === 409 &&
    error.code === 'version_conflict' &&
    error.errors.some((item) => item.field === '/impact_fingerprint')
  );
}

export function problemShape(error: Pick<HttpError, 'status' | 'code'>): ProblemShape {
  if (error.code !== null && Object.hasOwn(BY_CODE, error.code)) {
    return BY_CODE[error.code];
  }
  return byStatus(error.status);
}
