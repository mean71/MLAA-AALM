import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// 화면 묶음에는 비밀을 넣지 않는다 — VITE_ 변수는 묶음에 그대로 박히므로 비밀처럼 보이는 이름이면 빌드를 멈춘다
const forbidden = Object.keys(process.env).filter(
  (name) => name.startsWith('VITE_') && /SECRET|PASSWORD|TOKEN|KEY/.test(name),
);
if (forbidden.length > 0) {
  throw new Error(`화면 환경변수에 비밀처럼 보이는 이름이 있다: ${forbidden.join(', ')}`);
}

// 시험(Vitest)에서는 라우터 플러그인 대신 React 플러그인만 쓴다 — 라우터 플러그인은 앱 빌드·개발 서버용이다
const testing = process.env.VITEST === 'true';

export default defineConfig({
  plugins: [tailwindcss(), testing ? react() : reactRouter()],
  server: {
    // 개발 서버만 — /api를 로컬 서버로 넘긴다. 배포된 묶음에는 영향이 없다
    proxy: { '/api': process.env.MLAA_DEV_API_PROXY ?? 'http://localhost:8080' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
