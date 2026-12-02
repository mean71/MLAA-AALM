import { messages, type MessageKey } from './ko/messages';

export type { MessageKey };

/**
 * 문구 함수 — 키로 문구를 찾고 {이름} 자리표를 채운다.
 * 화면 코드는 글을 직접 적지 않고 이 함수로 읽는다.
 */
export function t(key: MessageKey, slots?: Record<string, string | number>): string {
  const template: string = messages[key];
  if (!slots) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in slots ? String(slots[name]) : whole,
  );
}
