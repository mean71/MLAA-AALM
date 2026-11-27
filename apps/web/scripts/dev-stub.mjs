// 개발 서버를 대역 응답으로 띄운다 — 서버 없이 화면만 볼 때. 쓰기: pnpm dev:stub
// (운영체제마다 환경변수 적는 법이 달라 스크립트로 둔다)
import { spawn } from 'node:child_process';

const child = spawn('pnpm', ['dev'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, MLAA_DEV_STUB: '1' },
});
child.on('exit', (code) => process.exit(code ?? 0));
