import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import prettier from 'prettier';
import { FORBIDDEN_SOURCES } from './gen-front.mjs';

// 화면 설계 항목 ↔ 구현 요소 대조.
// 입력: design/screen-items.json(손 입력 — 설계 화면마다 항목과 판정) · design/front.json(열린 화면 줄) ·
//       src의 소스(data-design-id에 다는 「<화면 ID>:<항목 ID>」 · 「<틀>:<항목 ID>」 글자)
// 검사(하나라도 걸리면 멈춤): 판정이 「구현」인 항목이 소스에 없음 · 소스에 달린 ID가 목록에 없음 ·
//       판정이 정해진 셋(구현 · 서버 없음 · 미룸) 밖 · 「서버 없음」 「미룸」에 까닭 없음 · 열린 화면에 없는 주소 ·
//       겹친 항목 · 꼴이 다른 ID · 금지 표기.
// 목록이 없는 열린 화면은 세어 보이기만 한다(실패 아님).
// --design <화면 설계 screens 폴더>: 설계 정본의 항목(ID · 이름 · 유형)과 목록을 대조한다.
//       --write를 함께 주면 목록의 이름 · 유형을 설계대로 고치고, 새 항목은 판정 없이 더하고(검사가 멈춤 — 손으로 판정),
//       설계에서 없어진 항목은 뺀다. --add <설계 화면 ID>=<열린 화면 ID>로 화면을 목록에 더한다.

const webRoot = fileURLToPath(new URL('../', import.meta.url));
const LIST = 'design/screen-items.json';
export const STATUSES = ['구현', '서버 없음', '미룸'];
const SCREEN_ID = 'PG-[A-Z]+-\\d+(?:-[A-Z]+\\d+)*';
const ITEM_ID = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*';

/** 목록의 한 항목이 구현에 달릴 ID — 틀 항목은 틀 이름, 나머지는 화면 ID */
export const implId = (screen, item) => `${item.frame ?? screen.id}:${item.id}`;

/** 소스 글에서 설계 ID 꼴의 글자를 모두 뽑는다(속성 값 · 단계 표 · 인자 모두). 꼴이 다른 속성 값은 따로 */
export function extractIds(text, frames) {
  const prefix = [SCREEN_ID, ...frames].join('|');
  const shape = new RegExp(`^(?:${prefix}):${ITEM_ID}$`);
  const ids = new Set();
  for (const m of text.matchAll(/(['"`])([^'"`\n]{3,80})\1/g)) if (shape.test(m[2])) ids.add(m[2]);
  const bad = [];
  for (const m of text.matchAll(/data-design-id=(?:"([^"]*)"|'([^']*)')/g)) {
    const value = m[1] ?? m[2];
    if (!shape.test(value)) bad.push(value);
  }
  return { ids, bad };
}

/** 목록 · 열린 화면 · 소스 ID에서 수와 걸린 것을 계산한다 */
export function check({ list, front, sources }) {
  const problems = [];
  if (list?.version !== 1 || !Array.isArray(list.screens) || typeof list.frames !== 'object')
    throw new Error('screen-items.json 모양 오류');
  if (new RegExp(FORBIDDEN_SOURCES.join('|'), 'i').test(JSON.stringify(list)))
    problems.push('목록에 금지 표기');
  const frames = Object.keys(list.frames);
  const routes = new Set(front.routes.map((r) => r.id));
  const listed = new Map();
  const seenScreens = new Set();
  const counts = { items: 0, 구현: 0, '서버 없음': 0, 미룸: 0, unclassified: 0 };
  for (const screen of list.screens) {
    if (seenScreens.has(screen.id)) problems.push('겹친 화면: ' + screen.id);
    seenScreens.add(screen.id);
    if (!new RegExp(`^${SCREEN_ID}$`).test(screen.id ?? ''))
      problems.push('꼴이 다른 화면 ID: ' + screen.id);
    if (!routes.has(screen.route))
      problems.push(`${screen.id}: 열린 화면에 없는 주소 ${screen.route}`);
    const seenItems = new Set();
    for (const item of screen.items ?? []) {
      const where = `${screen.id}:${item.id}`;
      counts.items += 1;
      if (seenItems.has(item.id)) problems.push('겹친 항목: ' + where);
      seenItems.add(item.id);
      if (item.frame !== undefined && !frames.includes(item.frame))
        problems.push(`${where}: 없는 틀 ${item.frame}`);
      if (!STATUSES.includes(item.status)) {
        counts.unclassified += 1;
        problems.push(`${where}: 판정이 없거나 셋 밖 — ${item.status ?? '(없음)'}`);
        continue;
      }
      counts[item.status] += 1;
      if (item.status !== '구현' && !(typeof item.why === 'string' && item.why.trim()))
        problems.push(`${where}: 「${item.status}」에 까닭이 없음`);
      const id = implId(screen, item);
      if (!listed.has(id)) listed.set(id, []);
      listed.get(id).push(item.status);
    }
  }
  const found = new Set();
  for (const source of sources) {
    const { ids, bad } = extractIds(source.text, frames);
    for (const value of bad) problems.push(`${source.file}: 꼴이 다른 data-design-id ${value}`);
    for (const id of ids) {
      found.add(id);
      if (!listed.has(id)) problems.push(`${source.file}: 목록에 없는 ID ${id}`);
    }
  }
  for (const [id, statuses] of listed)
    if (statuses.includes('구현') && !found.has(id))
      problems.push('구현에 없는 「구현」 항목: ' + id);
  const covered = new Set(list.screens.map((s) => s.route));
  const unlisted = front.routes.filter((r) => !covered.has(r.id)).map((r) => r.id);
  return { counts, implemented: found.size, unlisted, problems };
}

/** 설계 정본의 화면 하나에서 목록 칸(ID · 이름 · 유형)을 뽑는다 */
export function designItems(design) {
  return design['항목'].map((i) => ({ id: i.id, name: i['이름'], type: i['유형'] }));
}

/** 설계 정본과 목록의 차이. write면 목록을 설계에 맞춘 새 판도 낸다(판정 · 까닭 · 틀은 남긴다) */
export function compareDesign(list, designs) {
  const diffs = [];
  const screens = list.screens.map((screen) => {
    const design = designs.get(screen.id);
    if (!design) {
      diffs.push(`${screen.id}: 설계 정본에 화면이 없음`);
      return screen;
    }
    const byId = new Map(screen.items.map((i) => [i.id, i]));
    const items = designItems(design).map((d) => {
      const had = byId.get(d.id);
      if (!had) {
        diffs.push(`${screen.id}:${d.id}: 설계에 새로 있음 — ${d.name}`);
        return { ...d, status: '' };
      }
      for (const key of ['name', 'type'])
        if (had[key] !== d[key])
          diffs.push(`${screen.id}:${d.id}: ${key} 「${had[key]}」 → 「${d[key]}」`);
      return { ...had, name: d.name, type: d.type };
    });
    const kept = new Set(items.map((i) => i.id));
    for (const i of screen.items)
      if (!kept.has(i.id)) diffs.push(`${screen.id}:${i.id}: 설계에서 없어짐`);
    return { ...screen, items };
  });
  return { diffs, next: { ...list, screens } };
}

async function sourceFiles(dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'generated') out.push(...(await sourceFiles(full)));
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|generated)\.tsx?$/.test(entry.name))
      out.push(full);
  }
  return out.sort();
}

export async function run({ root = webRoot, args = [] } = {}) {
  const read = (p) => fs.readFile(path.join(root, p), 'utf8');
  let list = JSON.parse(await read(LIST));
  const designAt = args.indexOf('--design');
  if (designAt >= 0) {
    const dir = args[designAt + 1];
    if (!dir) throw new Error('--design 뒤에 화면 설계 screens 폴더');
    for (let i = 0; i < args.length; i += 1)
      if (args[i] === '--add') {
        const [id, route] = (args[i + 1] ?? '').split('=');
        if (!id || !route) throw new Error('--add <설계 화면 ID>=<열린 화면 ID>');
        if (!list.screens.some((s) => s.id === id)) list.screens.push({ id, route, items: [] });
      }
    const designs = new Map();
    for (const screen of list.screens) {
      const file = path.join(dir, screen.id + '.json');
      const text = await fs.readFile(file, 'utf8').catch(() => null);
      if (text) {
        const design = JSON.parse(text);
        designs.set(screen.id, design);
        if (!screen.name) screen.name = design['이름'];
      }
    }
    const { diffs, next } = compareDesign(list, designs);
    for (const d of diffs) console.log('- ' + d);
    console.log(`설계 정본 대조 — 다른 줄 ${diffs.length}`);
    if (args.includes('--write')) {
      const text = await prettier.format(JSON.stringify(next, null, 2), {
        ...(await prettier.resolveConfig(path.join(root, LIST))),
        parser: 'json',
      });
      await fs.writeFile(path.join(root, LIST), text);
      list = next;
      console.log('목록을 설계에 맞춰 고침 — 판정이 빈 항목을 손으로 채운다');
    } else if (diffs.length)
      throw new Error('설계 정본과 목록이 다르다 — --write로 맞춘 뒤 판정을 확인한다');
  }
  const front = JSON.parse(await read('design/front.json'));
  const files = await sourceFiles(path.join(root, 'src'));
  const sources = await Promise.all(
    files.map(async (f) => ({
      file: path.relative(root, f).split(path.sep).join('/'),
      text: await fs.readFile(f, 'utf8'),
    })),
  );
  const result = check({ list, front, sources });
  const c = result.counts;
  const summary =
    `설계 항목 ${c.items} · 구현 ${c['구현']} · 서버 없음 ${c['서버 없음']} · 미룸 ${c['미룸']} · ` +
    `분류 안 됨 ${c.unclassified} — 구현에 달린 ID ${result.implemented}, ` +
    `목록 없는 열린 화면 ${result.unlisted.length}개`;
  if (result.problems.length)
    throw new Error('설계 항목 대조 실패\n- ' + result.problems.join('\n- ') + '\n' + summary);
  console.log('설계 항목 대조 통과 — ' + summary);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  await run({ args: process.argv.slice(2) });
