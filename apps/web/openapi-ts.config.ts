import { defineConfig } from '@hey-api/openapi-ts';

// API 계약(서버 앱 자원에 있는 OpenAPI 파일)에서 타입 · SDK · 조회 옵션 · 검증 스키마를 만든다.
// 생성물(src/shared/api/generated)은 커밋하고 손으로 고치지 않는다. 다시 만들기: pnpm gen:api
export default defineConfig({
  input: '../api/src/main/resources/openapi/mlaa.json',
  output: { path: 'src/shared/api/generated' },
  plugins: [
    // 생성 클라이언트는 우리 HTTP 클라이언트 하나(shared/api/client.ts)를 쓴다
    {
      name: '@hey-api/client-axios',
      runtimeConfigPath: './src/shared/api/generated-client-config',
    },
    '@hey-api/typescript',
    '@hey-api/sdk',
    '@tanstack/react-query',
    'zod',
  ],
});
