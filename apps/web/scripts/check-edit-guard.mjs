// 편집 부품이 편집 공통 틀(떠날 때 확인)을 쓰는지 본다 — 안 쓰면 실패(종료 1).
// 규칙 1: 새로 고침 · 이동 막기를 공통 틀 밖에서 따로 짓지 않는다.
// 규칙 2: 입력 칸과 저장이 함께 있는 화면 소스는 공통 틀을 부르거나, 까닭과 함께 예외 목록(design/edit-guard-exempt.json)에 있어야 한다.
// 규칙 3: 예외 목록의 줄은 지금도 맞아야 한다(없는 파일 · 이미 틀을 쓰는 파일 · 까닭 빈 줄은 실패).
// 쓰기: node scripts/check-edit-guard.mjs
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GUARD_DIR = 'src/shared/ui/edit-guard/';
const INPUT = /<(input|textarea|select|TextField|TextareaField|SelectField|Checkbox)\b/;
const SAVE = /common\.save|저장|onSave\b|\bsaving\b/;
const PRIVATE = /\bbeforeunload\b|\buseBlocker\s*\(/;
const USES = /\buseEditGuard\s*\(/;

/** 주석을 걷는다 — 설명 글의 낱말로 걸리지 않게 */
export function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** 파일 하나의 판정 — { editor, uses, private } */
export function inspect(source) {
  const code = stripComments(source);
  return {
    editor: INPUT.test(code) && SAVE.test(code),
    uses: USES.test(code),
    private: PRIVATE.test(code),
  };
}

/** 파일 묶음({경로: 내용})과 예외 목록({경로: 까닭})에서 어긴 줄을 모은다 */
export function findProblems(files, exempt) {
  const problems = [];
  for (const [path, source] of Object.entries(files)) {
    const found = inspect(source);
    if (found.private && !path.startsWith(GUARD_DIR))
      problems.push(
        `${path}: 새로 고침 · 이동 막기를 따로 지었습니다 — 편집 공통 틀(useEditGuard)을 쓰세요`,
      );
    if (found.editor && !found.uses && !path.startsWith(GUARD_DIR) && !(path in exempt))
      problems.push(
        `${path}: 입력 칸과 저장이 있는데 편집 공통 틀을 쓰지 않습니다 — useEditGuard를 부르거나 예외 목록에 까닭을 적으세요`,
      );
  }
  for (const [path, reason] of Object.entries(exempt)) {
    if (!(path in files)) problems.push(`${path}: 예외 목록에 있지만 파일이 없습니다`);
    else if (inspect(files[path]).uses)
      problems.push(`${path}: 이미 편집 공통 틀을 씁니다 — 예외 목록에서 빼세요`);
    else if (!inspect(files[path]).editor)
      problems.push(`${path}: 입력 칸과 저장이 함께 있지 않습니다 — 예외 목록에서 빼세요`);
    if (typeof reason !== 'string' || !reason.trim())
      problems.push(`${path}: 예외의 까닭이 비었습니다`);
  }
  return problems;
}

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) out.push(full);
  }
  return out;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const files = {};
  for (const full of walk(join(root, 'src'), []))
    files[relative(root, full).replaceAll('\\', '/')] = readFileSync(full, 'utf8');
  const listPath = join(root, 'design/edit-guard-exempt.json');
  const exempt = existsSync(listPath) ? JSON.parse(readFileSync(listPath, 'utf8')).exempt : {};
  const problems = findProblems(files, exempt);
  const editors = Object.values(files).filter((source) => inspect(source).editor).length;
  if (problems.length) {
    for (const line of problems) console.error(line);
    console.error(`편집 공통 틀 검사: 어김 ${problems.length}`);
    process.exit(1);
  }
  console.log(
    `편집 공통 틀 검사: 어김 0 — 입력 칸과 저장이 있는 소스 ${editors}, 예외 ${Object.keys(exempt).length}`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
