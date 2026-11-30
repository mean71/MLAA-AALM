import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import prettier from 'prettier';

const webRoot = fileURLToPath(new URL('../', import.meta.url));
const header =
  '// 자동 생성 — design/front.json · 현재 API 계약 → scripts/gen-front.mjs. 손으로 고치지 않음.\n';
const json = (value) => JSON.stringify(value, null, 2);
const camel = (value) => value.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const allowed = (value, keys, label) => {
  if (!value || typeof value !== 'object' || Object.keys(value).some((k) => !keys.includes(k)))
    throw new Error(label + ': 허용하지 않은 칸');
};
const unique = (values, label) => {
  if (new Set(values).size !== values.length) throw new Error(label + ': 중복');
};

/** 공유 입력 · 화면 글에 실으면 안 되는 표기(개인 경로 · 내부 번호 · 도구 이름) */
export const FORBIDDEN_SOURCES = [
  '\\.personal' + '-ai',
  'gate' + '-candidate',
  'mvp' + '-run-1',
  '\\b(?:AR|REV|LE|DI|FD|SUBJ)-\\d+',
  '묶음\\s*[①-⑳]',
  '[A-Z]:[\\\\/]',
  '\\b(?:co-authored' + '-by|co' + 'dex|cl' + 'aude|chat' + 'gpt)\\b',
];

/**
 * 개발 서버 전용 경로 — 제품 화면이 아니라 입력(front.json)에 두지 않는다(화면 목록 · 접근 표 · 시연 안내 셈 밖).
 * vite 설정이 개발 서버에서만 MLAA_DEV_TOOLS=1로 두므로 빌드한 묶음에는 이 경로와 화면 파일이 없다.
 */
export const DEV_ROUTES = [
  "...(process.env.MLAA_DEV_TOOLS==='1'?[route('dev/mail','app/dev-tools/sent-mail.route.tsx',{id:'DEV-MAIL'})]:[])",
];

export function validate(input) {
  allowed(input, ['version', 'layouts', 'routes', 'definitions', 'entities'], '입력');
  if (input.version !== 1 || !Array.isArray(input.routes) || !input.routes.length)
    throw new Error('입력 판·화면 없음');
  const text = json(input);
  const forbidden = new RegExp(FORBIDDEN_SOURCES.join('|'), 'i');
  if (forbidden.test(text)) throw new Error('공유 입력 금지 표기');
  if (
    !Array.isArray(input.entities) ||
    input.entities.some((e) => !/^[A-Z][A-Z0-9_]*$/.test(e)) ||
    !Array.isArray(input.layouts) ||
    !Array.isArray(input.definitions)
  )
    throw new Error('입력 목록 오류');
  unique(input.entities, '엔티티');
  unique(
    input.layouts.map((r) => r.id),
    '배치',
  );
  for (const r of input.layouts) {
    allowed(r, ['id', 'file', 'scope'], '배치');
    if (!/^[a-z]+$/.test(r.id) || !/^app\/layouts\/[a-z-]+\.tsx$/.test(r.file))
      throw new Error('배치 파일 오류');
    if (r.scope) {
      allowed(r.scope, ['id', 'path', 'file'], '범위');
      if (
        !/^app\/layouts\/[a-z-]+\.tsx$/.test(r.scope.file) ||
        !/^PG-[A-Z]+-\d{2}--scope$/.test(r.scope.id) ||
        !r.scope.path ||
        r.scope.path.startsWith('/') ||
        r.scope.path.includes('..')
      )
        throw new Error('범위 오류');
    }
  }
  unique(
    input.routes.map((r) => r.id),
    '화면',
  );
  unique(
    input.routes.map((r) => r.path),
    '주소',
  );
  unique(
    input.definitions.map((r) => r.id),
    '정의',
  );
  const defs = new Set(input.definitions.map((r) => r.id));
  for (const d of input.definitions) {
    allowed(d, ['id', 'entities', 'aggregate'], '정의');
    if (
      !/^(Q|CMD)-\d{4}-\d{2}$/.test(d.id) ||
      !Array.isArray(d.entities) ||
      d.entities.some((e) => !input.entities.includes(e)) ||
      typeof d.aggregate !== 'boolean'
    )
      throw new Error('정의 연결 오류');
  }
  for (const r of input.routes) {
    allowed(
      r,
      ['id', 'path', 'file', 'layout', 'access', 'queries', 'ownerQueries', 'actions'],
      '화면',
    );
    if (
      !/^PG-[A-Z]+-\d{2}$/.test(r.id) ||
      !(r.path === '*' || r.path.startsWith('/')) ||
      /[#?]|activationCode|inviteCode/.test(r.path)
    )
      throw new Error('화면 주소 오류');
    if (/^\/dev(\/|$)/.test(r.path)) throw new Error('개발 전용 주소는 화면 목록에 두지 않음');
    if (!/^pages\/[a-z0-9/-]+\.route\.tsx$/.test(r.file)) throw new Error('화면 파일 오류');
    if (r.layout !== null && !input.layouts.some((l) => l.id === r.layout))
      throw new Error('배치 없음');
    if (
      !['public', 'pre-auth', 'signed-in'].includes(r.access) &&
      !(Array.isArray(r.access) && r.access.length && r.access.every((a) => /^P-[A-Z*-]+$/.test(a)))
    )
      throw new Error('접근 오류');
    for (const key of ['queries', 'ownerQueries'])
      if (!Array.isArray(r[key]) || r[key].some((q) => !/^Q-/.test(q) || !defs.has(q)))
        throw new Error('조회 정의 없음');
    if (r.ownerQueries.some((q) => !r.queries.includes(q)))
      throw new Error('주인 조회가 조회에 없음');
    if (!Array.isArray(r.actions) || r.actions.some((a) => !/^P-[A-Z*-]+$/.test(a)))
      throw new Error('쓰기 행위 오류');
  }
}

export async function render(input, contract, sdkOptions) {
  validate(input);
  const definitions = new Map(input.definitions.map((d) => [d.id, d]));
  const operations = Object.entries(contract.paths).flatMap(([url, item]) =>
    Object.entries(item)
      .filter(([, op]) => op.operationId)
      .map(([method, op]) => ({ url, method, ...op })),
  );
  unique(
    operations.map((o) => o.operationId),
    '연산',
  );
  const queries = operations.filter(
    (o) => o.method === 'get' && /^Q-\d{4}-\d{2}$/.test(o['x-mlaa-definition']),
  );
  for (const o of queries) {
    if (!definitions.has(o['x-mlaa-definition']))
      throw new Error('계약 조회 정의 없음: ' + o.operationId);
    if (!sdkOptions.includes('export const ' + camel(o.operationId) + 'Options'))
      throw new Error('생성 옵션 없음: ' + o.operationId);
  }
  const reads = operations.filter((o) => /^Q-\d{4}-\d{2}$/.test(o['x-mlaa-definition']));
  const readGroups = Object.groupBy(reads, (o) => o['x-mlaa-definition']);
  const groups = Object.groupBy(queries, (o) => o['x-mlaa-definition']);
  const singles = Object.entries(groups).filter(([, items]) => items.length === 1);
  const missing = operations
    .filter((o) => !definitions.has(o['x-mlaa-definition']))
    .map((o) => o.operationId)
    .sort();
  const overlays = input.routes.filter((r) => r.layout === null);
  const routeExpr = (r, base = '') => {
    const p =
      r.path === '*' ? '*' : r.path.replace(/^\//, '').slice(base.length).replace(/^\//, '');
    return p
      ? 'route(' + json(p) + ',' + json(r.file) + ',{id:' + json(r.id) + '})'
      : 'index(' + json(r.file) + ',{id:' + json(r.id) + '})';
  };
  const routeText =
    header +
    "import {type RouteConfig,index,layout,route} from '@react-router/dev/routes';\nexport default [" +
    input.layouts
      .map((l) => {
        const children = input.routes.filter((r) => r.layout === l.id);
        const inner = children.map((r) => routeExpr(r, l.scope?.path ?? '')).join(',');
        return (
          'layout(' +
          json(l.file) +
          ',[' +
          (l.scope
            ? 'route(' +
              json(l.scope.path) +
              ',' +
              json(l.scope.file) +
              ',{id:' +
              json(l.scope.id) +
              '},[' +
              inner +
              '])'
            : inner) +
          '])'
        );
      })
      .concat(overlays.map((r) => routeExpr(r)))
      .concat(DEV_ROUTES)
      .join(',') +
    '] satisfies RouteConfig;\n';
  const access = Object.fromEntries(input.routes.map((r) => [r.id, r.access]));
  const guards =
    header +
    "export type RouteAccess='public'|'pre-auth'|'signed-in'|readonly string[];\nexport const ROUTE_ACCESS=" +
    json(access) +
    ' as const satisfies Record<string,RouteAccess>;\nexport type RouteId=keyof typeof ROUTE_ACCESS;\n';
  const entries = Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  const imports = queries.flatMap((o) => [
    camel(o.operationId) + 'Options',
    camel(o.operationId) + 'QueryKey',
  ]);
  let q =
    header +
    "import {useQuery} from '@tanstack/react-query';\nimport {" +
    imports.join(',') +
    "} from './generated/@tanstack/react-query.gen';\n";
  q +=
    'import {' +
    reads.map((o) => camel(o.operationId)).join(',') +
    "} from './generated/sdk.gen';\n";
  q +=
    'export const READ_CALLS={' +
    Object.entries(readGroups)
      .map(
        ([id, os]) =>
          'get ' +
          json(id) +
          '(){return ' +
          (os.length === 1
            ? camel(os[0].operationId)
            : '{' +
              os.map((o) => json(o.operationId) + ':' + camel(o.operationId)).join(',') +
              '}') +
          ';}',
      )
      .join(',') +
    '} as const;\n';
  q +=
    'export const QUERY_OPERATIONS=' +
    json(Object.fromEntries(entries.map(([id, os]) => [id, os.map((o) => o.operationId)]))) +
    ' as const;\n';
  q += 'export const UNMAPPED_OPERATIONS=' + json(missing) + ' as const;\n';
  q +=
    'export const QUERY_FACTORIES={' +
    entries
      .map(
        ([id, os]) =>
          json(id) +
          ':' +
          (os.length === 1
            ? camel(os[0].operationId) + 'Options'
            : '{' +
              os
                .map((o) => json(o.operationId) + ':' + camel(o.operationId) + 'Options')
                .join(',') +
              '}'),
      )
      .join(',') +
    '} as const;\n';
  q += 'type QuerySettings={enabled?:boolean;retry?:boolean;staleTime?:number;gcTime?:number};\n';
  for (const [id, os] of entries)
    for (const o of os) {
      const name = camel(o.operationId);
      const prefix =
        'id:' + json(id) + (os.length === 1 ? '' : ',operation:' + json(o.operationId));
      q +=
        'export function qOptions(' +
        prefix +
        ',...args:Parameters<typeof ' +
        name +
        'Options>):ReturnType<typeof ' +
        name +
        'Options>;\n';
    }
  q +=
    "export function qOptions(id:keyof typeof QUERY_FACTORIES,...args:unknown[]):unknown{const entry=QUERY_FACTORIES[id];const factory=typeof entry==='function'?entry:entry[args.shift() as keyof typeof entry];if(!factory)throw new Error('조회 연산 선택 필요');return (factory as (...values:unknown[])=>unknown)(...args); }\n";
  q +=
    'const QUERY_HOOKS={' +
    singles
      .map(
        ([id, [o]]) =>
          json(id) + ':use' + camel(o.operationId)[0].toUpperCase() + camel(o.operationId).slice(1),
      )
      .join(',') +
    '} as const;\n';
  for (const [id, [o]] of singles) {
    const name = camel(o.operationId);
    q +=
      'function use' +
      name[0].toUpperCase() +
      name.slice(1) +
      '(options:Parameters<typeof ' +
      name +
      'Options>[0],settings?:QuerySettings){return useQuery({...' +
      name +
      'Options(options),...settings});}\n';
  }
  for (const [id, [o]] of singles) {
    const name = camel(o.operationId);
    q +=
      'export function useQ(id:' +
      json(id) +
      ',options:Parameters<typeof ' +
      name +
      'Options>[0],settings?:QuerySettings):ReturnType<typeof use' +
      name[0].toUpperCase() +
      name.slice(1) +
      '>;\n';
  }
  q +=
    'export function useQ(id:keyof typeof QUERY_HOOKS,options:unknown,settings?:QuerySettings):unknown{const useQueryHook=QUERY_HOOKS[id] as typeof useGetMe;return useQueryHook(options as Parameters<typeof getMeOptions>[0],settings); }\n';
  q +=
    'export const QUERY_KEYS={' +
    queries.map((o) => json(o.operationId) + ':' + camel(o.operationId) + 'QueryKey').join(',') +
    '} as const;\n';
  const inv = {};
  for (const op of operations.filter((o) => /^CMD-/.test(o['x-mlaa-definition']))) {
    const def = definitions.get(op['x-mlaa-definition']);
    if (!def) throw new Error('계약 쓰기 정의 없음: ' + op.operationId);
    inv[op.operationId] = queries
      .filter((o) => {
        const d = definitions.get(o['x-mlaa-definition']);
        return d.aggregate || def.entities.some((e) => d.entities.includes(e));
      })
      .map((o) => o.operationId)
      .sort();
  }
  const invalidation =
    header +
    'export const INVALIDATION=' +
    json(inv) +
    ' as const;\nexport type WriteOperation=keyof typeof INVALIDATION;\n';
  const meta =
    header +
    'export const SCREEN_DATA=' +
    json(
      Object.fromEntries(
        input.routes.map((r) => [
          r.id,
          { queries: r.queries, ownerQueries: r.ownerQueries, actions: r.actions },
        ]),
      ),
    ) +
    ' as const;\n';
  const outputs = {
    'src/routes.ts': routeText,
    'src/shared/config/route-guards.generated.ts': guards,
    'src/shared/api/queries.generated.ts': q,
    'src/shared/api/invalidation.generated.ts': invalidation,
    'src/shared/config/screens.generated.ts': meta,
  };
  for (const [file, text] of Object.entries(outputs))
    outputs[file] = await prettier.format(text, {
      ...(await prettier.resolveConfig(path.join(webRoot, 'src/routes.ts'))),
      parser: 'typescript',
    });
  return outputs;
}

export async function generate({ root = webRoot, check = false } = {}) {
  const read = (p) => fs.readFile(path.join(root, p), 'utf8');
  const input = JSON.parse(await read('design/front.json'));
  const contract = JSON.parse(
    await fs.readFile(path.join(root, '../api/src/main/resources/openapi/mlaa.json'), 'utf8'),
  );
  const outputs = await render(
    input,
    contract,
    await read('src/shared/api/generated/@tanstack/react-query.gen.ts'),
  );
  for (const r of input.routes) await fs.access(path.join(root, 'src', r.file));
  for (const l of input.layouts) {
    await fs.access(path.join(root, 'src', l.file));
    if (l.scope) await fs.access(path.join(root, 'src', l.scope.file));
  }
  const stale = [];
  for (const [file, text] of Object.entries(outputs)) {
    if (check) {
      if ((await read(file).catch(() => null)) !== text) stale.push(file);
    } else await fs.writeFile(path.join(root, file), text);
  }
  if (stale.length) throw new Error('생성물 불일치: ' + stale.join(', '));
  console.log(
    '화면 생성물 ' + Object.keys(outputs).length + '개 ' + (check ? '대조 통과' : '생성'),
  );
  return outputs;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  await generate({ check: process.argv.includes('--check') });
