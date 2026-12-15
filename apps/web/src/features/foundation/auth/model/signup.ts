import { t } from '../../../../shared/i18n/t';
import type { PostAuthSignupData } from '../../../../shared/api/generated/types.gen';
import { zPostAuthSignupBody } from '../../../../shared/api/generated/zod.gen';

/** 가입 문의 지금 값 */
export type SignupGate = '열림' | '초대만' | '닫힘';

/** 동의하는 문서의 지금 버전 */
export interface LegalVersions {
  terms: number;
  privacy: number;
}

type Consent = PostAuthSignupData['body']['consents'][number];

/**
 * 동의 기록으로 남길 줄을 만든다.
 * - 이용약관 동의 · 개인정보 처리방침 고지 확인은 그때의 문서 버전과 함께
 * - 만 14세 이상은 자기 확인으로만(생년월일을 받지 않는다)
 * - 선택 동의는 끄고 가입해도 된다 — 꺼도 「거부」로 남긴다
 */
export function buildConsents(versions: LegalVersions, newsMail: boolean): Consent[] {
  return [
    {
      item: '이용약관 동의',
      legal_kind: '이용약관',
      legal_version: versions.terms,
      choice: '동의',
    },
    {
      item: '개인정보 처리방침 고지 확인',
      legal_kind: '개인정보 처리방침',
      legal_version: versions.privacy,
      choice: '동의',
    },
    { item: '만 14세 이상 자기 확인', choice: '동의' },
    { item: '선택 동의(제품 소식 메일)', choice: newsMail ? '동의' : '거부' },
  ];
}

/** 칸의 형식 검사 — 계약에서 만든 검증 스키마만 쓴다(손으로 다시 쓰지 않는다) */
const FIELDS = zPostAuthSignupBody.shape;

export function validEmail(value: string): boolean {
  return FIELDS.email.safeParse(value.trim()).success;
}

export function validOrganizationName(value: string): boolean {
  return FIELDS.organization_name.safeParse(value.trim()).success;
}

export function validDisplayName(value: string): boolean {
  return FIELDS.display_name.safeParse(value.trim()).success;
}

export interface SignupInput {
  email: string;
  organizationName: string;
  displayName: string;
  flowToken: string;
  emailCodeId: string;
  invitationCode: string | null;
  versions: LegalVersions;
  newsMail: boolean;
}

/**
 * 주소의 # 조각에서 초대 코드를 읽는다 — # 뒤는 서버로 가지 않아 서버 기록에 남지 않는다.
 * 읽은 뒤에는 주소에서 지운다(부르는 쪽).
 */
export function readFragmentCode(hash: string): string | null {
  const value = decodeURIComponent(hash.startsWith('#') ? hash.slice(1) : hash).trim();
  return value.length > 0 && value.length <= 200 ? value : null;
}

/**
 * 운영 고지의 본문에서 문의 주소를 읽는다 — 「문의: …」 줄의 메일 주소나 웹 주소.
 * 운영 고지는 서비스 관리자가 게시한 글이라 그 줄이 없을 수 있다: 없으면 null(지어내지 않는다).
 */
export function contactAddress(noticeBody: string | undefined | null): string | null {
  if (typeof noticeBody !== 'string') return null;
  for (const line of noticeBody.split('\n')) {
    const found = /^[\s>*-]*문의[^:：]*[:：]\s*(.+)$/.exec(line);
    if (!found) continue;
    const address = /[^\s<>()[\]]+@[^\s<>()[\]]+\.[^\s<>()[\]]+|https?:\/\/[^\s<>()[\]]+/.exec(
      found[1],
    );
    return address ? address[0].replace(/[.,;]+$/, '') : null;
  }
  return null;
}

/**
 * 패스키를 모두 잃었을 때의 안내 — 지금은 스스로 복구하는 길이 없어 문의 주소로 받는다.
 * 문의 주소는 운영 고지에서 읽고, 읽지 못했거나 없으면 주소 없이 공개 페이지를 가리킨다.
 */
export function passkeyLossText(noticeBody: string | undefined | null): string {
  const address = contactAddress(noticeBody);
  return address ? t('signup.passkey.lost', { address }) : t('signup.passkey.lost.noAddress');
}
