/**
 * 화면 환경 값 — 화면 코드는 환경변수를 직접 읽지 않고 이것만 읽는다.
 * 환경 이름 · 주소 · 비밀은 묶음에 넣지 않는다(환경 이름은 서버가 실행 때 알려 준다).
 */
export interface Env {
  /** 빌드 번호(커밋 해시). 로컬 개발 서버는 dev */
  buildId: string;
}

export function readEnv(source: Record<string, unknown>): Env {
  const buildId = source.VITE_BUILD_ID;
  return { buildId: typeof buildId === 'string' && buildId.length > 0 ? buildId : 'dev' };
}

export const env: Env = readEnv(import.meta.env);
