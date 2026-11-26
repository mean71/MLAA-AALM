import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// 시험(Vitest)에서는 라우터 플러그인 대신 React 플러그인만 쓴다 — 라우터 플러그인은 앱 빌드·개발 서버용이다
const testing = process.env.VITEST === 'true';

export default defineConfig({
  plugins: [tailwindcss(), testing ? react() : reactRouter()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
