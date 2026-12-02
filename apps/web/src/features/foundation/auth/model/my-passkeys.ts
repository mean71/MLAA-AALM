import type { GetMePasskeysResponse } from '../../../../shared/api/generated/types.gen';

/** 내 패스키 한 줄 — 지운 것도 함께 온다(바뀐 일) */
export type MyPasskey = GetMePasskeysResponse['items'][number];

/** 바뀐 일 한 줄 — 패스키를 더하거나 지운 때 */
export interface PasskeyChange {
  key: string;
  at: string;
  what: 'added' | 'removed';
  passkey: MyPasskey;
}

/** 지금 쓸 수 있는 패스키(지우지 않은 것) — 등록한 차례 */
export function activePasskeys(items: readonly MyPasskey[]): MyPasskey[] {
  return items.filter((item) => !item.removed_at);
}

/** 지울 수 있는가 — 마지막 하나 남은 패스키는 지울 수 없다 */
export function canRemove(items: readonly MyPasskey[]): boolean {
  return activePasskeys(items).length > 1;
}

/** 바뀐 일 — 더한 때와 지운 때를 최근 것부터 */
export function passkeyChanges(items: readonly MyPasskey[]): PasskeyChange[] {
  const changes: PasskeyChange[] = [];
  for (const item of items) {
    changes.push({ key: `${item.id}:added`, at: item.added_at, what: 'added', passkey: item });
    if (item.removed_at) {
      changes.push({
        key: `${item.id}:removed`,
        at: item.removed_at,
        what: 'removed',
        passkey: item,
      });
    }
  }
  return changes.sort((a, b) => b.at.localeCompare(a.at));
}

/** 기기 이름 칸의 값 — 앞뒤 빈칸을 떼고, 비면 보내지 않는다 */
export function labelInput(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** 패스키 다시 확인에 묶을 입력의 지문 — 더하기 · 지우기는 입력이 없어 빈 묶음(「{}」)의 SHA-256 */
export async function emptyInputDigest(): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('{}'));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
