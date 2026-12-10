import {
  checkDraft,
  TITLE_KEY,
  type KindScreen,
  type RecordSnapshot,
} from '../../../foundation/records';

/** 오류 코드의 코드 칸 — 기록의 이름도 이 값으로 둔다(이름을 따로 묻지 않는다) */
export const CODE_KEY = 'erc.code';

/**
 * 종류 「오류 코드」의 화면 정의 — 편집 패널 · 저장 충돌이 이 정의 하나로 그린다.
 * 칸 키 · 글자 수는 서버의 종류 정의와 같다. 대응만 비워 둘 수 있다.
 */
export const ERROR_CODE_SCREEN: KindScreen = {
  kind: '오류 코드',
  noun: '오류 코드',
  fields: [
    {
      key: CODE_KEY,
      label: '오류 코드',
      type: 'text',
      required: true,
      max: 200,
      hint: '실패 응답에 담기는 이유 코드 — 예: stale_version',
    },
    {
      key: 'erc.http',
      label: 'HTTP 상태',
      type: 'text',
      required: true,
      max: 50,
      hint: '예: 409 — 여럿이면 「400 · 422」처럼 적습니다',
    },
    {
      key: 'erc.message',
      label: '보일 메시지',
      type: 'text',
      required: true,
      multiline: true,
      max: 2000,
      hint: '이 오류가 났을 때 사람에게 보이는 글',
    },
    {
      key: 'erc.action',
      label: '대응',
      type: 'text',
      multiline: true,
      max: 20000,
      hint: '이 오류를 받은 쪽이 할 일 — 다시 보냄 · 값을 고쳐 다시 · 관리자에게 알림',
    },
  ],
  peekFields: [CODE_KEY, 'erc.http'],
  detailFields: [CODE_KEY, 'erc.http', 'erc.message', 'erc.action'],
  lineArrays: [],
};

/** 그 판의 코드 — 앞뒤 빈칸을 뗀 글 */
export function codeOf(draft: RecordSnapshot): string {
  const value = draft.values[CODE_KEY];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 저장 전 검사 — 칸 검사(꼭 있어야 함 · 글자 수)에 「같은 코드가 이미 있음」을 더한다.
 * taken은 이 프로젝트의 다른 오류 코드(고치는 기록 자신은 뺀 것). 대소문자만 다른 것도 같은 코드로 본다.
 */
export function checkErrorCode(
  draft: RecordSnapshot,
  taken: readonly string[],
): Record<string, string> {
  const code = codeOf(draft);
  const errors = checkDraft(ERROR_CODE_SCREEN, { ...draft, title: code || '-' });
  delete errors[TITLE_KEY];
  if (code && taken.some((other) => other.trim().toLowerCase() === code.toLowerCase()))
    errors[CODE_KEY] = '같은 코드가 이미 있습니다 — 그 줄을 고치거나 다른 코드를 적어 주세요';
  return errors;
}
