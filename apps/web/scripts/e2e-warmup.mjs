// 흐름 시험 전에 화면 개발 서버를 데운다 — 개발 서버는 처음 여는 화면의 모듈을 그 자리에서 만들고, 새 의존성을 찾으면
// 묶음을 다시 만든 뒤 페이지를 통째로 다시 읽는다. 그 일이 첫 시험 안에서 일어나면 첫 시험만 느려지거나 흔들린다.
// 로그인 없이 여는 화면 몇 개를 브라우저로 두 번씩 열어 그 일을 시험 앞으로 당긴다(서버의 상태는 바꾸지 않는다 — 읽기만).
// 실행: MLAA_E2E_BASE_URL=http://localhost:5173 node scripts/e2e-warmup.mjs
import { chromium } from '@playwright/test';

const base = process.env.MLAA_E2E_BASE_URL ?? 'http://localhost:5173';
const channel = process.env.MLAA_E2E_CHANNEL ?? 'chrome';
const paths = ['/', '/login', '/signup', '/activate', '/ops/invitations'];

const browser = await chromium.launch({ channel, headless: true });
try {
  const page = await browser.newPage({ locale: 'ko-KR' });
  for (let round = 1; round <= 2; round += 1) {
    for (const path of paths) {
      const started = Date.now();
      await page.goto(new URL(path, base).toString(), {
        waitUntil: 'networkidle',
        timeout: 120_000,
      });
      console.log(`데움 ${round}회 ${path} ${Date.now() - started}ms`);
    }
  }
} finally {
  await browser.close();
}
