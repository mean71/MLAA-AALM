// 검사 도구(zod)가 코드를 만들어 실행하지 않게 한다 — 내용 보안 정책이 막는 일이고, 막힌 시도가 위반으로 남는다.
// 검사 모양이 만들어지기 전에 정해야 한다. 묶은 화면에서는 검사 모양이 든 묶음이 앱 코드보다 먼저 실행되므로
// import로는 늦다 — 문서 머리의 작은 스크립트(root.tsx)로 도구가 읽는 전역 설정을 먼저 둔다.
// 전역 이름은 zod 안의 것이다: 판을 올릴 때는 정책 흐름 시험(content-security-policy)으로 확인한다.
export const ZOD_JITLESS_SCRIPT = 'globalThis.__zod_globalConfig={jitless:true}';
