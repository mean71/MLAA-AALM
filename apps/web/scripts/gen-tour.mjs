import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import prettier from 'prettier';
import ts from 'typescript';
import { FORBIDDEN_SOURCES } from './gen-front.mjs';

// 시연 안내 · 기능 설명의 생성 자료 — 「지금 열리는 화면 · 해 볼 것 · 따라 해 볼 흐름 · 설계만 된 화면」.
// 입력: design/front.json(화면 줄) · design/screen-plan.json(정보 구조의 화면 이름) ·
//       design/tour.json(손 입력 — 눌러 볼 것 · 아직 안 되는 것 · 기능 묶음) · tests/e2e/*.spec.ts(흐름 · 단계 이름)
// 출력: src/shared/config/tour.generated.ts. 같은 입력이면 같은 출력(날짜 · 시각을 넣지 않음)

const webRoot = fileURLToPath(new URL('../', import.meta.url));
const OUTPUT = 'src/shared/config/tour.generated.ts';
const header =
  '// 자동 생성 — design/tour.json · front.json · screen-plan.json · tests/e2e → scripts/gen-tour.mjs. 손으로 고치지 않음.\n';

/** 화면에 보이는 글에 실으면 안 되는 표기 — 공유 입력의 금지 표기 + 화면 번호 · 정의 번호 · 작업 말 · 주소 · 메일 · 인증번호 모양 */
export const VISIBLE_FORBIDDEN = new RegExp(
  [
    ...FORBIDDEN_SOURCES,
    '\\bPG-[A-Z]+-\\d',
    '\\b(?:Q|CMD)-\\d{4}',
    '\\bR[12]\\b',
    '가설',
    '미폐쇄',
    'TODO',
    'localhost',
    '@',
    '\\d{6}',
    '\\b(?:LNB|GNB|SNB)\\b',
    '왼쪽 메뉴\\(',
  ].join('|'),
  'i',
);

/** 화면이 아니라 틀 부품인 정보 구조 종류 — 설계한 화면 셈에서 뺀다 */
const FRAME_KINDS = new Set(['틀']);

const isText = (node) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node));

/**
 * 흐름 시험 한 파일에서 흐름(test 이름)과 단계(test.step 이름)를 읽는다.
 * 이름이 글자 그대로가 아니면(이어 붙인 식 등) 멈춘다 — 화면에 보일 글이 계산 결과면 검사할 수 없다.
 */
export function readFlows(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const flows = [];
  const problems = [];
  const isTestCall = (node) =>
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'test';
  const isStepCall = (node) =>
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === 'test' &&
    node.expression.name.text === 'step';
  const line = (node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const collectSteps = (node, steps) => {
    if (isStepCall(node)) {
      if (isText(node.arguments[0])) steps.push(node.arguments[0].text);
      else problems.push(`${file}:${line(node)} 단계 이름이 글자 그대로가 아님`);
    }
    ts.forEachChild(node, (child) => collectSteps(child, steps));
  };
  const visit = (node) => {
    if (isTestCall(node)) {
      if (!isText(node.arguments[0])) {
        problems.push(`${file}:${line(node)} 흐름 이름이 글자 그대로가 아님`);
        return;
      }
      const steps = [];
      node.arguments.slice(1).forEach((arg) => collectSteps(arg, steps));
      flows.push({ title: node.arguments[0].text, steps });
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { flows, problems };
}

/** 주소로 여는 길 — 매개변수가 없으면 그 주소, 프로젝트만 있으면 프로젝트를 연 뒤, 그 밖의 매개변수는 목록에서 */
export function openWay(routePath) {
  const params = [...routePath.matchAll(/:(\w+)/g)].map((m) => m[1]);
  if (!params.length) return 'direct';
  return params.every((p) => p === 'projectId') ? 'in-project' : 'from-list';
}

/** 여는 사람 — 접근 값을 낱말로. 모르는 값이면 멈춘다(대응을 더하게) */
export function whoOpens(access) {
  if (access === 'pre-auth' || access === 'signed-in') return access;
  if (Array.isArray(access)) {
    // 서비스 관리 화면 — 서비스 관리 행위(P-OP-…)로만 열린다
    if (access.length && access.every((a) => a.startsWith('P-OP-'))) return 'service-admin';
    if (access.includes('P-ACCOUNT-ISSUE')) return 'org-admin';
    if (access.includes('P-VIEW-CONTENT') || access.includes('P-VIEW-META')) return 'project-role';
  }
  throw new Error('여는 사람을 정할 수 없는 접근 값: ' + JSON.stringify(access));
}

const strings = (value, min, max) =>
  Array.isArray(value) &&
  value.length >= min &&
  value.length <= max &&
  value.every((s) => typeof s === 'string' && s.trim().length > 0);

/** 입력 넷에서 생성 자료를 계산한다. 걸린 것을 모두 모아 한 번에 멈춘다 */
export function build({ front, plan, tour, specs }) {
  const problems = [];
  if (tour?.version !== 1 || !Array.isArray(tour.features) || typeof tour.screens !== 'object')
    throw new Error('tour.json 모양 오류');
  if (plan?.version !== 1 || !Array.isArray(plan.screens))
    throw new Error('screen-plan.json 모양 오류');
  const excluded = new Set((tour.excludeSpecs ?? []).map((s) => s.file));
  for (const s of tour.excludeSpecs ?? [])
    if (!s.file || !s.why) problems.push('뺄 시험 파일에 까닭이 없음: ' + (s.file ?? '?'));

  const planById = new Map(plan.screens.map((s) => [s.id, s]));
  const routes = front.routes.filter((r) => r.path !== '*');
  // 라우트 줄 없이 그리는 화면(같은 주소를 다른 화면과 나눠 가짐) — 까닭과 함께 손으로 적고, 열린 화면 셈에 넣는다
  const withoutRoute = tour.withoutRoute ?? [];
  for (const w of withoutRoute) {
    if (!w.id || !w.path || !w.why) problems.push('라우트 없는 화면에 빈 칸: ' + (w.id ?? '?'));
    if (routes.some((r) => r.id === w.id))
      problems.push('라우트 줄이 있는데 라우트 없는 화면으로 적음: ' + w.id);
    if (!routes.some((r) => r.path === w.path))
      problems.push(`라우트 없는 화면의 주소를 맡은 라우트가 없음: ${w.id} ${w.path}`);
  }
  const implemented = new Set([...routes.map((r) => r.id), ...withoutRoute.map((w) => w.id)]);
  // 틀 부품(왼쪽 메뉴 같은 것)의 입구 주소는 화면이 아니다 — 열린 화면 목록 · 손 칸 · 셈에 넣지 않는다
  const frameIds = new Set(plan.screens.filter((s) => FRAME_KINDS.has(s.kind)).map((s) => s.id));
  const open = routes.filter((r) => r.layout !== 'public' && !frameIds.has(r.id));
  const openIds = new Set(open.map((r) => r.id));
  const featureKeys = new Set(tour.features.map((f) => f.key));

  for (const f of tour.features) {
    if (!/^[a-z]+$/.test(f.key ?? '')) problems.push('기능 묶음 키 오류: ' + f.key);
    for (const field of ['name', 'headline', 'body'])
      if (typeof f[field] !== 'string' || !f[field].trim())
        problems.push(`기능 묶음 ${field} 없음: ${f.key}`);
    if ('closed' in f)
      problems.push('기능 묶음의 열림은 화면에서 계산한다 — closed를 적지 않는다: ' + f.key);
    if (!Array.isArray(f.screens) || !f.screens.length)
      problems.push('기능 묶음에 화면이 없음: ' + f.key);
    for (const id of f.screens ?? [])
      if (!planById.has(id) && !implemented.has(id))
        problems.push(`기능 묶음 ${f.key}가 없는 화면을 가리킴: ${id}`);
  }
  const screens = [];
  for (const r of open) {
    const hand = tour.screens[r.id];
    const named = planById.get(r.id);
    if (!named) problems.push('화면 이름 없음(화면 계획에 없음): ' + r.id);
    if (!hand) {
      problems.push('열린 화면의 손 칸 없음(tour.json screens): ' + r.id);
      continue;
    }
    if (!strings(hand.try, 1, 3)) problems.push('눌러 볼 것은 1~3줄: ' + r.id);
    if (hand.notYet !== undefined && !strings(hand.notYet, 0, 3))
      problems.push('아직 안 되는 것은 0~3줄: ' + r.id);
    if (!featureKeys.has(hand.feature)) problems.push(`없는 기능 묶음: ${r.id} → ${hand.feature}`);
    let who = null;
    try {
      who = whoOpens(r.access);
    } catch (error) {
      problems.push(error.message + ' (' + r.id + ')');
    }
    screens.push({
      id: r.id,
      title: named?.title ?? '',
      path: r.path,
      open: openWay(r.path),
      who,
      feature: hand.feature,
      try: hand.try ?? [],
      notYet: hand.notYet ?? [],
    });
  }
  for (const id of Object.keys(tour.screens))
    if (!openIds.has(id)) problems.push('낡은 손 칸(열린 화면에 없음): ' + id);

  const flows = [];
  for (const spec of [...specs].sort((a, b) => a.file.localeCompare(b.file))) {
    if (excluded.has(spec.file)) continue;
    const read = readFlows(spec.file, spec.text);
    problems.push(...read.problems);
    flows.push(...read.flows);
  }
  // 보일 이름(선택) — 시험 제목은 그대로 두고, 사람이 읽을 이름이 있으면 그것을 보인다
  const flowNames = tour.flowNames ?? {};
  for (const [title, name] of Object.entries(flowNames)) {
    const flow = flows.find((f) => f.title === title);
    if (!flow) problems.push('낡은 흐름 보일 이름(그 시험 제목이 없음): ' + title);
    else if (typeof name !== 'string' || !name.trim())
      problems.push('흐름 보일 이름이 빔: ' + title);
    else flow.title = name;
  }
  // 묶음의 상태: 그 묶음을 여는 화면이 하나라도 열렸으면 지금 쓸 수 있음(open), 없으면 준비 중.
  // 손으로 적는 「닫힘」 표지는 받지 않는다 — 기능을 켠 뒤에도 표지가 남아 공개 화면이 사실과 달라진다.
  // 시연 안내에서 갈 곳 — 그 묶음으로 나눈 화면이 있으면 그 묶음, 없으면 그 묶음을 여는 첫 화면이 든 묶음(준비 중이면 없음)
  const features = tour.features.map((f) => {
    const opened = (f.screens ?? []).filter((id) => openIds.has(id));
    const anchor = screens.some((s) => s.feature === f.key)
      ? f.key
      : (screens.find((s) => s.id === opened[0])?.feature ?? null);
    return {
      key: f.key,
      name: f.name,
      headline: f.headline,
      body: f.body,
      open: opened.length > 0,
      anchor,
    };
  });
  if (!flows.length) problems.push('따라 해 볼 흐름이 없음');
  if (!features.some((f) => f.open)) problems.push('열린 기능 묶음이 없음');

  // 설계한 화면의 셈 — 정보 구조의 첫 공개 줄 가운데 틀 부품(메뉴 · 머리 같은 것)은 화면이 아니라 세지 않는다.
  // 묶음 이름은 tour.json planGroups에서 사람이 아는 이름으로 바꾼다 — 대응이 없는 묶음은 멈춘다
  const counted = plan.screens.filter((s) => !FRAME_KINDS.has(s.kind));
  const groupNames = new Map((tour.planGroups ?? []).map((g) => [g.from, g.name]));
  for (const g of tour.planGroups ?? [])
    if (!g.from || !g.name) problems.push('설계한 화면 묶음 이름 바꿈에 빈 칸: ' + (g.from ?? '?'));
  const groups = [];
  for (const s of counted) {
    const name = groupNames.get(s.group);
    if (!name) {
      if (!problems.includes('모르는 설계 묶음(tour.json planGroups에 없음): ' + s.group))
        problems.push('모르는 설계 묶음(tour.json planGroups에 없음): ' + s.group);
      continue;
    }
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push((g = { name, total: 0, open: 0, titles: [] }));
    g.total += 1;
    if (implemented.has(s.id)) g.open += 1;
    else g.titles.push(s.title);
  }
  const usedGroups = new Set(counted.map((s) => s.group));
  for (const from of groupNames.keys())
    if (!usedGroups.has(from)) problems.push('낡은 설계 묶음 이름 바꿈(화면 계획에 없음): ' + from);
  const planned = {
    total: counted.length,
    open: counted.filter((s) => implemented.has(s.id)).length,
    groups,
  };

  const visible = [
    ...screens.flatMap((s) => [s.title, ...s.try, ...s.notYet]),
    ...flows.flatMap((f) => [f.title, ...f.steps]),
    ...groups.flatMap((g) => [g.name, ...g.titles]),
    ...features.flatMap((f) => [f.name ?? '', f.headline ?? '', f.body ?? '']),
  ];
  for (const text of visible)
    if (VISIBLE_FORBIDDEN.test(text)) problems.push('화면 글 금지 표기: ' + text);

  if (problems.length) throw new Error('시연 안내 생성 검사 실패\n- ' + problems.join('\n- '));
  return { version: 1, screens, flows, features, planned };
}

export async function render(data, root = webRoot) {
  const text = header + 'export const TOUR = ' + JSON.stringify(data, null, 2) + ' as const;\n';
  return prettier.format(text, {
    ...(await prettier.resolveConfig(path.join(root, OUTPUT))),
    parser: 'typescript',
  });
}

export async function generate({ root = webRoot, check = false } = {}) {
  const read = (p) => fs.readFile(path.join(root, p), 'utf8');
  const specDir = path.join(root, 'tests/e2e');
  const specFiles = (await fs.readdir(specDir)).filter((f) => f.endsWith('.spec.ts')).sort();
  const specs = await Promise.all(
    specFiles.map(async (file) => ({
      file,
      text: await fs.readFile(path.join(specDir, file), 'utf8'),
    })),
  );
  const data = build({
    front: JSON.parse(await read('design/front.json')),
    plan: JSON.parse(await read('design/screen-plan.json')),
    tour: JSON.parse(await read('design/tour.json')),
    specs,
  });
  const text = await render(data, root);
  if (check) {
    if ((await read(OUTPUT).catch(() => null)) !== text)
      throw new Error('생성물 불일치: ' + OUTPUT + ' — pnpm gen:tour로 다시 낸다');
  } else await fs.writeFile(path.join(root, OUTPUT), text);
  console.log(
    `시연 안내 생성물 ${check ? '대조 통과' : '생성'} — 열린 화면 ${data.screens.length} · 흐름 ${data.flows.length} · 설계한 화면 ${data.planned.total}`,
  );
  return data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  await generate({ check: process.argv.includes('--check') });
