import type { GetOrgAccountsAccountIdActivationCodesResponse } from '../../../../shared/api/generated/types.gen';

/** 활성화 코드 한 줄 — 코드 원문과 해시는 서버가 돌려주지 않는다 */
export type CodeRow = GetOrgAccountsAccountIdActivationCodesResponse['items'][number];

export type CodeState = 'waiting' | 'used' | 'expired' | 'revoked';

/** 코드 상태 — 철회됨 › 씀 › 기한 지남 › 대기(서버가 준 시각에서 계산) */
export function codeState(code: CodeRow, now: Date = new Date()): CodeState {
  if (code.revoked_at) {
    return 'revoked';
  }
  if (code.used_at) {
    return 'used';
  }
  if (code.expires_at && new Date(code.expires_at).getTime() <= now.getTime()) {
    return 'expired';
  }
  return 'waiting';
}

export const CODE_TONE = {
  waiting: 'warning',
  used: 'success',
  expired: 'neutral',
  revoked: 'neutral',
} as const;

/**
 * 다시 보낼 코드 — 아직 쓰지 않은 코드 가운데 기한이 가장 늦은 것.
 * 쓴 코드가 있으면(패스키를 등록했으면) 다시 보내지 않는다 — null.
 */
export function resendTarget(codes: readonly CodeRow[]): CodeRow | null {
  if (codes.some((code) => code.used_at)) {
    return null;
  }
  const unused = [...codes].sort((a, b) => (b.expires_at ?? '').localeCompare(a.expires_at ?? ''));
  return unused[0] ?? null;
}
