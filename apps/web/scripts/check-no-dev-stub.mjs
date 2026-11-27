// 빌드한 묶음에 개발 전용 대역 응답이 섞이지 않았는지 본다 — 섞였으면 실패(종료 1).
// 쓰기: node scripts/check-no-dev-stub.mjs   (pnpm build 뒤)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../build/client');
/** 대역 응답 쪽에만 있는 글 — 표지 띠의 글, 대역 서버의 스위치 주소, 대역 패스키의 ID */
const MARKS = ['대역 응답', '__stub', 'dev-stub-credential', '시연 조직'];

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
  for (const mark of MARKS) {
    if (text.includes(mark)) {
      hits.push(`${file}: 「${mark}」`);
    }
  }
}
if (hits.length > 0) {
  console.error(`빌드한 묶음에 개발 전용 대역 응답이 들어 있다:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`대역 응답 흔적 없음 — 묶음 파일 ${all.length}개`);
