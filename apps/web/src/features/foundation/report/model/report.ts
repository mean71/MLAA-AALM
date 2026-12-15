import { HttpError } from '../../../../shared/api/http-error';
import { problemShape } from '../../../../shared/api/problem-display';
import type { ReportSubmit } from '../../../../shared/api/generated/types.gen';
import type { MessageKey } from '../../../../shared/i18n/t';

/** 보고의 종류 — 계약의 kind 값 그대로 */
export type ReportKind = NonNullable<ReportSubmit['kind']>;

/** 종류 — 고르는 차례. 앞의 것이 기본 */
export const REPORT_KINDS: readonly ReportKind[] = ['일반 문의', '개선 의견'];

/** 종류의 화면 글 — 계약 값 「일반 문의」는 화면에서 「문제 보고」로 보인다 */
export const REPORT_KIND_LABEL: Record<ReportKind, MessageKey> = {
  '일반 문의': 'report.kind.problem',
  '개선 의견': 'report.kind.idea',
};

/** 길이 상한(계약과 같은 값) */
export const TITLE_MAX = 500;
export const BODY_MAX = 20000;
export const PAGE_MAX = 500;
const VERSION_MAX = 100;

/** 전송본에서 보던 화면의 주소 줄 앞에 붙는 글 — 서버가 저장하는 글과 같다 */
export const PAGE_LINE = '보던 화면: ';

/** 적는 값 */
export interface ReportDraft {
  kind: ReportKind;
  title: string;
  body: string;
}

/** 자동으로 붙는 값 — 사람이 편집하지 않는다 */
export interface ReportContext {
  /** 지금 화면의 주소(경로와 물음표 뒤). 실을 수 없으면 없음 */
  page?: string;
  webVersion?: string;
  /** 브라우저 — 서버가 요청 머리에서 읽는다. 화면은 같은 값을 보이기만 한다 */
  browser?: string;
  region?: string;
}

/**
 * 보던 화면의 주소 — 경로와 물음표 뒤만(# 뒤는 싣지 않는다).
 * 계약이 받지 않는 꼴(/로 시작하지 않음 · 제어 문자 · 상한 넘음)이면 싣지 않는다.
 */
export function pageAddress(pathname: string, search: string): string | undefined {
  const page = pathname + search;
  const controls = [...page].some((letter) => letter.charCodeAt(0) < 0x20);
  if (!page.startsWith('/') || page.includes('#') || controls || page.length > PAGE_MAX) {
    return undefined;
  }
  return page;
}

function clip(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text ? text.slice(0, VERSION_MAX) : undefined;
}

/** 지금 화면과 브라우저에서 읽은 값 */
export function readContext(
  where: { pathname: string; search: string },
  buildId: string,
  browser: { userAgent?: string; language?: string },
): ReportContext {
  return {
    page: pageAddress(where.pathname, where.search),
    webVersion: clip(buildId),
    browser: browser.userAgent?.trim() || undefined,
    region: clip(browser.language),
  };
}

/** 최종 전송본의 내용 — 내용 뒤에 빈 줄과 보던 화면의 주소 한 줄(주소가 없으면 그 줄 없음). 서버가 저장하는 글과 글자 그대로 같다 */
export function finalCopy(body: string, page: string | undefined): string {
  const content = body.trim();
  return page ? `${content}\n\n${PAGE_LINE}${page}` : content;
}

export type DraftErrors = Partial<Record<'title' | 'body', MessageKey>>;

/** 전송본을 보기 전의 검사 — 걸린 칸과 그 글 */
export function checkDraft(draft: ReportDraft, page: string | undefined): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.title.trim()) errors.title = 'report.title.required';
  if (!draft.body.trim()) errors.body = 'report.body.required';
  else if (finalCopy(draft.body, page).length > BODY_MAX) errors.body = 'report.body.tooLong';
  return errors;
}

/** 보내는 본문 — 계약 꼴. 요청 번호는 양식을 열 때 만든 값을 다시 보낼 때도 그대로 쓴다 */
export function submitBody(
  requestId: string,
  draft: ReportDraft,
  context: ReportContext,
): ReportSubmit {
  return {
    request_id: requestId,
    kind: draft.kind,
    title: draft.title.trim(),
    body: draft.body.trim(),
    ...(context.page ? { page: context.page } : {}),
    ...(context.webVersion ? { web_version: context.webVersion } : {}),
    ...(context.region ? { region: context.region } : {}),
  };
}

/** 서버가 가리킨 칸 → 양식의 칸. 화면 주소 줄은 내용 칸에 붙여 보인다 */
const FIELD_OF: Readonly<Record<string, 'title' | 'body'>> = {
  '/title': 'title',
  '/body': 'body',
  '/page': 'body',
};

/** 보내지 못한 까닭 — 양식 위의 글(fallback은 화면이 고른 공통 글)과 칸마다의 글 */
export function failureOf(
  error: unknown,
  texts: { daily: string; field: string; fallback: (error: unknown) => string },
): { form: string; fields: Partial<Record<'title' | 'body', string>> } {
  if (!(error instanceof HttpError)) {
    return { form: texts.fallback(error), fields: {} };
  }
  if (error.status === 429) {
    return { form: texts.daily, fields: {} };
  }
  const fields: Partial<Record<'title' | 'body', string>> = {};
  for (const item of error.errors) {
    const field = FIELD_OF[item.field];
    if (field && item.message && !fields[field]) fields[field] = item.message;
  }
  if (Object.keys(fields).length > 0) {
    return { form: texts.field, fields };
  }
  const shape = problemShape(error);
  if (shape !== 'disconnected' && error.status < 500) {
    return { form: error.detail ?? error.title, fields: {} };
  }
  return { form: texts.fallback(error), fields: {} };
}
