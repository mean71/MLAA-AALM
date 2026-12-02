// 개발 서버 전용 — 로컬 서버가 「보낸」 메일(로그 방식)을 읽는다. 빌드한 묶음에는 들어가지 않는다.
// 제품 연산이 아니라 계약(생성 호출 코드)에 없다 — 그래서 화면의 HTTP 클라이언트를 거치지 않는다.

/** 로컬 서버의 조회 경로 */
export const SENT_MAIL_PATH = '/api/dev/mails';

/** 한 통 */
export interface SentMail {
  sentAt: string;
  to: string;
  subject: string;
  body: string;
}

/** 읽은 결과 — 서버가 이 기능을 싣지 않았으면 absent */
export type SentMailResult =
  { kind: 'ok'; capacity: number; mails: SentMail[] } | { kind: 'absent'; status: number };

/** 보낸 메일을 새것부터 읽는다. 받는 주소 부분 일치로 거른다 */
export async function readSentMail(to: string): Promise<SentMailResult> {
  const query = to.trim() ? `?to=${encodeURIComponent(to.trim())}` : '';
  // eslint-disable-next-line no-restricted-globals
  const response = await fetch(`${SENT_MAIL_PATH}${query}`, {
    headers: { Accept: 'application/json' },
  });
  // 실행 jar로 띄운 서버 · 이 기능 전의 서버는 로그인 요구(401) · 거부(403) · 없음(404)으로 답한다
  if ([401, 403, 404].includes(response.status)) {
    return { kind: 'absent', status: response.status };
  }
  if (!response.ok) {
    throw new Error(`보낸 메일을 읽지 못했다 — HTTP ${response.status}`);
  }
  const page = (await response.json()) as { capacity: number; mails: SentMail[] };
  return { kind: 'ok', capacity: page.capacity, mails: page.mails };
}

/** 본문 조각 — 글 · 인증번호(6자리) · 링크 */
export type BodyPart =
  { kind: 'text'; text: string } | { kind: 'code'; text: string } | { kind: 'link'; text: string };

const PATTERN = /(https?:\/\/[^\s]+|(?<!\d)\d{6}(?!\d))/g;

/** 본문을 글 · 인증번호 · 링크로 나눈다 */
export function splitBody(body: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let last = 0;
  for (const match of body.matchAll(PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) {
      parts.push({ kind: 'text', text: body.slice(last, index) });
    }
    const text = match[0];
    parts.push({ kind: /^https?:/.test(text) ? 'link' : 'code', text });
    last = index + text.length;
  }
  if (last < body.length) {
    parts.push({ kind: 'text', text: body.slice(last) });
  }
  return parts;
}
