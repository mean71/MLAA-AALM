/** 정체성 카드의 종류 — 조직 · 프로젝트 · 에이전트. 종류마다 그라데이션 한 벌(시작 · 가운데 · 끝 토큰) */
export const IDENTITY_KINDS = ['org', 'project', 'agent'] as const;
export type IdentityKind = (typeof IDENTITY_KINDS)[number];

/** 카드 바탕 — 색은 토큰 변수로만 그린다(globals.css의 정체성 카드 묶음) */
export function identityCard(kind: IdentityKind): string {
  return `identity-card identity-card-${kind}`;
}

/** 카드 안의 글자 표지 — 흰 바탕에 그 종류의 시작 색 글자 */
export function identityMark(kind: IdentityKind): string {
  return `identity-mark identity-mark-${kind}`;
}
