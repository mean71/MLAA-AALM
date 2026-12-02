import type { OpsInvitation } from '../../../../shared/api/generated/types.gen';
import type { StatusTone } from '../../../../shared/ui/base/status-badge';

export type Invitation = OpsInvitation;
export type InvitationStatus = Invitation['status'];

/** 초대 상태 — 거르는 조건의 차례 */
export const INVITATION_STATUSES: readonly InvitationStatus[] = [
  '안 쓰임',
  '쓰임',
  '기한 지남',
  '회수됨',
];

export const INVITATION_TONE: Record<InvitationStatus, StatusTone> = {
  '안 쓰임': 'info',
  쓰임: 'success',
  '기한 지남': 'neutral',
  회수됨: 'warning',
};

/** 기한 정책 값 — 기본은 만든 날부터 7일 뒤, 가장 길게 30일 뒤(서버가 같은 값으로 다시 본다) */
export const DEFAULT_DUE_DAYS = 7;
export const MAX_DUE_DAYS = 30;

/** 메모 · 회수 이유의 길이 상한(계약과 같은 값) */
export const MEMO_MAX = 500;
export const REVOKE_REASON_MAX = 1000;

const SERVICE_ZONE = 'Asia/Seoul';

/** 서비스 날짜(한국 시각)로 오늘에서 days일 뒤 — YYYY-MM-DD */
export function serviceDate(days: number, now: Date = new Date()): string {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: SERVICE_ZONE }).format(now);
  const [year, month, day] = today.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return moved.toISOString().slice(0, 10);
}

/** 고른 기한이 오늘부터 30일 뒤까지인가 */
export function validDue(value: string, now: Date = new Date()): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= serviceDate(0, now) &&
    value <= serviceDate(MAX_DUE_DAYS, now)
  );
}

/** 기한이 끝나는 시각 → 쓸 수 있는 마지막 날(서비스 날짜). 끝 시각은 다음 날 0시라 1초를 뺀다 */
export function dueDay(expiresAt: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: SERVICE_ZONE, dateStyle: 'medium' }).format(
    new Date(new Date(expiresAt).getTime() - 1000),
  );
}
