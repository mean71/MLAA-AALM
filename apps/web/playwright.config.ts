import { defineConfig } from '@playwright/test';

// 흐름 시험 — 진짜 서버(8080)와 화면 개발 서버(5173)를 띄워 둔 채 돈다. 둘을 스스로 띄우지 않는다.
// 패스키는 localhost에 묶이므로 화면 주소는 http://localhost:5173 이어야 한다.
// 브라우저는 PC에 설치된 Chrome을 쓴다(따로 내려받지 않는다). GitHub 검사는 MLAA_E2E_CHANNEL=chromium으로
// Playwright가 내려받은 Chromium을 쓴다(판이 @playwright/test 판에 묶인다).
// 작업자는 하나 — 시험들이 서버 하나를 나눠 쓰고(일회용 링크 · 서비스 전체의 가입 문과 상한), 메일을 서버 로그 파일
// 하나에서 읽는다. 동시에 돌리면 서로의 상태를 본다.

/** 서비스 전체의 상태(가입 문 · 운영 제어 상한 · 고지 문서)를 바꾸는 시험 — 맨 끝 프로젝트에서 돈다 */
const SERVICE_WIDE = /operator-bootstrap\.spec\.ts$/;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'tests/e2e/.output',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 90_000,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'tests/e2e/.report' }]]
    : [['list']],
  use: {
    baseURL: process.env.MLAA_E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.MLAA_E2E_CHANNEL ?? 'chrome',
    headless: true,
    locale: 'ko-KR',
    // 브라우저는 사용자 쪽 시간대로 — 서버는 운영처럼 실행 기계의 시간대(GitHub 실행기는 UTC)
    timezoneId: 'Asia/Seoul',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  // 작업자가 하나라 프로젝트는 적은 차례대로 돈다. 의존(dependencies)으로 묶지 않는다 — 앞 프로젝트가 실패하면
  // 뒤 프로젝트를 건너뛰기 때문이다. 가입 문을 바꾸는 시험은 실패해도 스스로 되돌린다(afterEach) — 차례는 그 위의 덧댐이다
  projects: [
    { name: '흐름', testIgnore: SERVICE_WIDE },
    { name: '서비스 관리', testMatch: SERVICE_WIDE },
  ],
});
