/** 서비스 관리에서 게시하는 고지 문서 — 계약의 kind 값 그대로 */
export const LEGAL_KINDS = ['이용약관', '개인정보 처리방침'] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

/** 새 버전 양식 */
export interface LegalDraft {
  kind: LegalKind;
  /** 시행일(서비스 날짜 — 한국 시각, YYYY-MM-DD) */
  effectiveDate: string;
  summary: string;
  body: string;
}

export const SUMMARY_MAX = 2000;
export const BODY_MAX = 20000;

/** 오늘(서비스 날짜 — 한국 시각) YYYY-MM-DD */
export function serviceToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** 시각을 서비스 날짜(한국 시각)로 */
export function serviceDate(value: string): string {
  return serviceToday(new Date(value));
}

/** 버전의 처지 — 시행 예정 · 시행 중 · 지난 버전 */
export function versionState(
  version: number,
  effectiveAt: string,
  current: number,
  now = Date.now(),
): 'scheduled' | 'current' | 'past' {
  if (new Date(effectiveAt).getTime() > now) return 'scheduled';
  return version === current ? 'current' : 'past';
}

export type DraftErrors = Partial<Record<keyof LegalDraft, string>>;

/** 양식 검사 — 서버와 같은 조건(시행일은 오늘이나 뒤, 앞 버전의 시행일보다 이르지 않음, 길이) */
export function checkDraft(
  draft: LegalDraft,
  latestEffective: string | undefined,
  today = serviceToday(),
): DraftErrors {
  const errors: DraftErrors = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.effectiveDate)) errors.effectiveDate = 'date';
  else if (draft.effectiveDate < today) errors.effectiveDate = 'past';
  else if (latestEffective && draft.effectiveDate < serviceDate(latestEffective))
    errors.effectiveDate = 'beforeLatest';
  if (!draft.summary.trim()) errors.summary = 'empty';
  else if (draft.summary.length > SUMMARY_MAX) errors.summary = 'long';
  if (!draft.body.trim()) errors.body = 'empty';
  else if (draft.body.length > BODY_MAX) errors.body = 'long';
  return errors;
}
