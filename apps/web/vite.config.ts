import { availableParallelism } from 'node:os';
import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { stubApi } from './dev/stub-api.mjs';

// 화면 묶음에는 비밀을 넣지 않는다 — VITE_ 변수는 묶음에 그대로 박히므로 비밀처럼 보이는 이름이면 빌드를 멈춘다
const forbidden = Object.keys(process.env).filter(
  (name) => name.startsWith('VITE_') && /SECRET|PASSWORD|TOKEN|KEY/.test(name),
);
if (forbidden.length > 0) {
  throw new Error(`화면 환경변수에 비밀처럼 보이는 이름이 있다: ${forbidden.join(', ')}`);
}

// 개발 서버 전용 대역 응답 — 서버 없이 화면을 띄워 볼 때만 켠다(MLAA_DEV_STUB=1 pnpm dev).
// 빌드에서는 켤 수 없다: 켠 채 빌드하면 멈춘다. 빌드한 묶음에 흔적이 없는지는 scripts/check-no-dev-stub.mjs가 본다
const devStub = process.env.MLAA_DEV_STUB === '1';
if (devStub && process.argv.includes('build')) {
  throw new Error('MLAA_DEV_STUB는 개발 서버에서만 쓴다 — 빌드에서는 끈다');
}

// 시험(Vitest)에서는 라우터 플러그인 대신 React 플러그인만 쓴다 — 라우터 플러그인은 앱 빌드·개발 서버용이다
const testing = process.env.VITEST === 'true';

// 개발 서버 전용 도구(보낸 메일 보기 /dev/mail) — 개발 서버에서만 켜지고 빌드 · 시험에서는 늘 꺼진다.
// 경로 목록(src/routes.ts)은 MLAA_DEV_TOOLS로 경로를 더하고, 화면 코드는 __MLAA_DEV_TOOLS__로 링크를 그린다.
// 밖에서 준 값은 덮어쓴다 — 빌드한 묶음에 흔적이 없는지는 scripts/check-no-dev-stub.mjs가 본다
const devTools = !testing && !process.argv.includes('build');
process.env.MLAA_DEV_TOOLS = devTools ? '1' : '0';

export default defineConfig({
  plugins: [tailwindcss(), testing ? react() : reactRouter(), ...(devStub ? [stubApi()] : [])],
  define: {
    __MLAA_DEV_STUB__: JSON.stringify(devStub),
    __MLAA_DEV_TOOLS__: JSON.stringify(devTools),
  },
  server: {
    // 개발 서버는 IPv4 루프백에 뜬다 — IPv6 루프백에만 뜨면 Windows에서 브라우저가 새 연결을 열 때마다
    // IPv4 시도가 2초씩 기다린 뒤 넘어가 조회가 몇 초씩 늦는다
    host: '127.0.0.1',
    // 흐름 시험이 쓰는 기록 파일(화면 사진 · 추적 기록)은 소스가 아니다 — 지켜보면 시험 도중 페이지를 통째로 다시 읽어
    // 화면이 「불러오는 중」으로 돌아가고 시험이 흔들린다
    watch: { ignored: ['**/tests/e2e/.output/**', '**/build/**'] },
    // 개발 서버만 — /api를 로컬 서버로 넘긴다. 배포된 묶음에는 영향이 없다
    proxy: devStub
      ? undefined
      : { '/api': process.env.MLAA_DEV_API_PROXY ?? 'http://localhost:8080' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // 코어가 많은 PC에서 코어 수만큼 한꺼번에 돌리면 무거운 화면 시험이 제한 시간을 넘겨 매번 다른 시험이 떨어진다
    // — 동시에 도는 수를 묶고 제한 시간을 넉넉히 둔다. 코어가 적은 곳(원격 검사)은 그 코어 수를 그대로 쓴다
    maxWorkers: Math.min(4, availableParallelism()),
    testTimeout: 15_000,
  },
});
