/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BUILD_ID?: string;
}

/** 개발 서버를 대역 응답으로 띄웠는가 — 빌드에서는 늘 거짓 */
declare const __MLAA_DEV_STUB__: boolean;
