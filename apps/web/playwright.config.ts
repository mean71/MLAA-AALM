import { defineConfig } from '@playwright/test';

// 흐름 시험 — 진짜 서버(8080)와 화면 개발 서버(5173)를 띄워 둔 채 돈다. 둘을 스스로 띄우지 않는다.
// 패스키는 localhost에 묶이므로 화면 주소는 http://localhost:5173 이어야 한다.
// 브라우저는 PC에 설치된 Chrome을 쓴다(따로 내려받지 않는다).
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'tests/e2e/.output',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list']],
  use: {
    baseURL: process.env.MLAA_E2E_BASE_URL ?? 'http://localhost:5173',
    channel: 'chrome',
    headless: true,
    locale: 'ko-KR',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
});
