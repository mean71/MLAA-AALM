// 물리 이름 채우기 — 싣기 전 자료 파일(design_records)에 실제 DB의 테이블 · 컬럼 이름을 넣은 사본을 쓴다.
// 틀만 저장소에 둔다: 자료 파일 · 표지 표는 저장소 밖에서 받는다. 원본 자료 파일은 고치지 않는다.
//
//   node scripts/fill-physical-names.mjs --data <자료 파일.json> --ddl <정의 글 파일 또는 V 파일 폴더> --tags <표지 표.json> --out <사본.json>
//
// 표지 표: { "tables": { "<표지>": "<테이블 기록 열쇠>" }, "columns": { "<표지>": ["<컬럼 기록 열쇠>", …] } }
// 정의 글의 COMMENT에 붙은 [표지]로 잇는다. 폴더를 주면 V<번호>__*.sql을 번호 차례로 이어 읽는다.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { parseDdl } from '../src/features/data-design/model/ddl.ts';
import { fillPhysicalNames } from '../src/features/data-design/model/physical-names.ts';

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!['--data', '--ddl', '--tags', '--out'].includes(flag))
      throw new Error(`모르는 인자: ${flag}`);
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} 다음에 값이 없다`);
    out[flag.slice(2)] = value;
  }
  for (const need of ['data', 'ddl', 'tags', 'out'])
    if (!out[need]) throw new Error(`--${need}는 꼭 준다`);
  if (path.resolve(out.out) === path.resolve(out.data))
    throw new Error('--out은 원본 자료 파일과 달라야 한다');
  return out;
}

function ddlText(target) {
  if (!statSync(target).isDirectory()) return readFileSync(target, 'utf8');
  const version = (name) => Number(/^V(\d+)__/.exec(name)?.[1]);
  return readdirSync(target)
    .filter((name) => /^V\d+__.*\.sql$/.test(name))
    .sort((a, b) => version(a) - version(b))
    .map((name) => readFileSync(path.join(target, name), 'utf8'))
    .join('\n;\n');
}

const opt = args(process.argv.slice(2));
const data = JSON.parse(readFileSync(opt.data, 'utf8'));
const tags = JSON.parse(readFileSync(opt.tags, 'utf8'));
const db = parseDdl(ddlText(opt.ddl));
const { records, counts } = fillPhysicalNames(data.design_records ?? [], db, tags);
writeFileSync(opt.out, JSON.stringify({ ...data, design_records: records }, null, 1));
console.log(
  JSON.stringify({
    db: { tables: db.tables.length, problems: db.problems.length },
    filled: counts,
  }),
);
