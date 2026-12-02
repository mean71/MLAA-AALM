import { t } from '../../../../shared/i18n/t';

/** 서비스 관리에서 게시하는 고지 문서 — 계약의 kind 값 그대로 */
/** 운영 고지 = 공개 페이지의 운영 주체 · 문의 주소 · 제공 범위 · 운영 기간 */
export const LEGAL_KINDS = ['이용약관', '개인정보 처리방침', '운영 고지'] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

/** 새 버전 양식 */
export interface LegalDraft {
  kind: LegalKind;
  /** 시행일(서비스 날짜 — 한국 시각, YYYY-MM-DD) */
  effectiveDate: string;
  summary: string;
  body: string;
  /** 이용자에게 불리한 변경 — 가입자가 있으면 안내 기간 30일(아니면 7일) */
  adverse: boolean;
}

/** 안내 기간(날) — 가입자가 있을 때 일반 변경 · 이용자에게 불리한 변경. 서버가 같은 값으로 강제한다 */
export const LEAD_DAYS = 7;
export const ADVERSE_LEAD_DAYS = 30;

/** 날짜 글(YYYY-MM-DD)에 날 수를 더한다 */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d! + days));
  return date.toISOString().slice(0, 10);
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

/** 표 한 줄 — 문서 종류의 버전 하나 */
export interface VersionRow {
  kind: LegalKind;
  version: number;
  effectiveAt: string;
  postedAt?: string;
  summary?: string;
  adverse?: boolean;
  current: number;
}

export type SortKey = 'effective-desc' | 'effective-asc' | 'posted-desc';

/** 찾기(보이는 열의 글자) · 거르기(문서) · 정렬 — 버전 줄은 몇 안 되어 화면에서 거른다 */
export function filterRows(
  rows: readonly VersionRow[],
  query: string,
  kind: LegalKind | '',
  sort: SortKey,
): VersionRow[] {
  const q = query.trim().toLowerCase();
  const found = rows.filter(
    (row) =>
      (kind === '' || row.kind === kind) &&
      (q === '' ||
        [
          row.kind,
          t('legal.option', { version: row.version }),
          serviceDate(row.effectiveAt),
          row.summary ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)),
  );
  const time = (value: string | undefined) => (value ? Date.parse(value) : 0);
  return found.sort((a, b) =>
    sort === 'effective-asc'
      ? time(a.effectiveAt) - time(b.effectiveAt) || a.version - b.version
      : sort === 'posted-desc'
        ? time(b.postedAt) - time(a.postedAt) || b.version - a.version
        : time(b.effectiveAt) - time(a.effectiveAt) || b.version - a.version,
  );
}
