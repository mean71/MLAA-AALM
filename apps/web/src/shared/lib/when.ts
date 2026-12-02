/** 시각을 화면 공통 날짜 꼴로 — 짧은 날짜와 시각(예: 26. 12. 2. 오후 5:04). 빈 값은 빈 글 */
export function formatWhen(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
    : '';
}

/** 날짜만 화면 공통 날짜 꼴로(예: 26. 12. 2.) — 시각이 뜻이 없는 값(가입한 날 · 인증한 날). 빈 값은 빈 글 */
export function formatDay(value: string | undefined): string {
  return value ? new Date(value).toLocaleDateString('ko-KR', { dateStyle: 'short' }) : '';
}

/** 시각만 화면 공통 꼴로(예: 오후 5:04) — 같은 날 안의 때(계산한 때 · 다시 보낼 수 있는 때). 빈 값은 빈 글 */
export function formatTime(value: string | undefined): string {
  return value ? new Date(value).toLocaleTimeString('ko-KR', { timeStyle: 'short' }) : '';
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** 서버가 형식 없이 보낸 시각 글(ISO 8601)인가 — 문서 칸처럼 값이 글로만 오는 곳에서 가린다 */
export function isIsoTime(value: string): boolean {
  return ISO_TIME.test(value) && !Number.isNaN(Date.parse(value));
}
