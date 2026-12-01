// 빌드한 묶음에 개발 전용 대역 응답 · 개발 서버 전용 도구가 섞이지 않았는지 본다 — 섞였으면 실패(종료 1).
// 쓰기: node scripts/check-no-dev-stub.mjs   (pnpm build 뒤)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../build/client');
/** 대역 응답 쪽에만 있는 글 — 표지 띠의 글, 대역 서버의 스위치 주소, 대역 패스키의 ID */
const MARKS = ['대역 응답', '__stub', 'dev-stub-credential', '시연 조직'];
/** 개발 서버 전용 도구(보낸 메일 보기)에만 있는 글 — 화면 · 링크 주소, 서버 조회 경로, 경로 ID, 띠 · 링크의 글 */
const DEV_TOOL_MARKS = ['/dev/mail', 'DEV-MAIL', '보낸 메일'];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const all = files(root);
const hits = [];
for (const file of all) {
  const text = readFileSync(file, 'utf8');
  for (const mark of [...MARKS, ...DEV_TOOL_MARKS]) {
    if (text.includes(mark)) {
      hits.push(`${file}: 「${mark}」`);
    }
  }
}
if (hits.length > 0) {
  console.error(`빌드한 묶음에 개발 전용 대역 응답 · 개발 도구가 들어 있다:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`대역 응답 · 개발 도구 흔적 없음 — 묶음 파일 ${all.length}개`);
