/** 서버가 내는 문제 종류의 주소 앞부분 — 뒤에 이유 코드가 붙는다 */
const PROBLEM_BASE = 'https://mlaa.dev/problems/';

/** 서버가 응답 머리에 싣는 요청 번호(머리 이름은 대소문자를 가리지 않고 읽는다) */
const REQUEST_ID_HEADER = 'x-request-id';

/** 속도 제한 때 다시 시도할 수 있을 때까지의 초 */
const RETRY_AFTER_HEADER = 'retry-after';

/** 양식의 칸 하나에 붙는 오류 */
export interface FieldError {
  field: string;
  code: string | null;
  message: string | null;
}

/**
 * API 호출 실패를 한 모양으로 정리한 것. 화면은 이 값만 보고 무엇을 보일지 고른다.
 * - status: HTTP 상태. 응답을 받지 못했으면(연결 실패 등) 0
 * - code: 계약의 이유 코드(예: not_visible). 계약에 없는 실패면 null
 * - errors: 칸별 오류(양식 오류일 때)
 * - retryAfterSeconds: 다시 시도할 수 있을 때까지의 초(속도 제한일 때)
 * - requestId: 문의할 때 알려 줄 요청 번호
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly title: string;
  readonly detail: string | null;
  readonly errors: readonly FieldError[];
  readonly retryAfterSeconds: number | null;
  readonly requestId: string | null;

  constructor(fields: {
    status: number;
    code: string | null;
    title: string;
    detail: string | null;
    errors?: readonly FieldError[];
    retryAfterSeconds?: number | null;
    requestId: string | null;
  }) {
    super(fields.title);
    this.name = 'HttpError';
    this.status = fields.status;
    this.code = fields.code;
    this.title = fields.title;
    this.detail = fields.detail;
    this.errors = fields.errors ?? [];
    this.retryAfterSeconds = fields.retryAfterSeconds ?? null;
    this.requestId = fields.requestId;
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** 응답 머리에서 값을 읽는다 — 머리 이름은 대소문자를 가리지 않는다 */
function header(headers: object, name: string): string | null {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name) {
      return text(value);
    }
  }
  return null;
}

function fieldErrors(value: unknown): FieldError[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: FieldError[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const { field, code, message } = item as Record<string, unknown>;
    const name = text(field);
    if (name) {
      result.push({ field: name, code: text(code), message: text(message) });
    }
  }
  return result;
}

function seconds(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) {
    return null;
  }
  return Number(value);
}

/** 실패 응답의 모양 — HTTP 라이브러리의 형에 기대지 않고 모양만 본다(라이브러리 가져오기는 client.ts만) */
function failedResponse(error: unknown): { status: number; data: unknown; headers: object } | null {
  if (typeof error !== 'object' || error === null || !('response' in error)) {
    return null;
  }
  const response = error.response;
  if (typeof response !== 'object' || response === null) {
    return null;
  }
  const { status, data, headers } = response as Record<string, unknown>;
  if (typeof status !== 'number' || typeof headers !== 'object' || headers === null) {
    return null;
  }
  return { status, data, headers };
}

/** 무엇이 던져졌든 HttpError로 바꾼다 */
export function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) {
    return error;
  }
  const response = failedResponse(error);
  if (response) {
    const { status, data, headers } = response;
    const body: Record<string, unknown> =
      typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const type = text(body.type);
    return new HttpError({
      status,
      // 이유 코드는 본문의 code 칸이 먼저, 없으면 문제 종류 주소의 끝
      code:
        text(body.code) ??
        (type?.startsWith(PROBLEM_BASE) ? type.slice(PROBLEM_BASE.length) : null),
      title: text(body.title) ?? `요청이 실패했습니다(${status})`,
      detail: text(body.detail),
      errors: fieldErrors(body.errors),
      retryAfterSeconds: seconds(header(headers, RETRY_AFTER_HEADER)),
      requestId: header(headers, REQUEST_ID_HEADER),
    });
  }
  return new HttpError({
    status: 0,
    code: null,
    title: '서버에 연결하지 못했습니다',
    detail: null,
    requestId: null,
  });
}
