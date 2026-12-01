import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { render, validate, generate } from './gen-front.mjs';

const web = new URL('../', import.meta.url);
const read = async (p) => fs.readFile(new URL(p, web), 'utf8');
const input = JSON.parse(await read('design/front.json'));
const contract = JSON.parse(await read('../api/src/main/resources/openapi/mlaa.json'));
const sdk = await read('src/shared/api/generated/@tanstack/react-query.gen.ts');
const copy = () => structuredClone(input);

test('같은 입력의 생성물은 같고 기존 서비스 주소·형 대응을 보존한다', async () => {
  const first = await render(input, contract, sdk);
  assert.deepEqual(first, await render(copy(), contract, sdk));
  assert.ok(first['src/routes.ts'].includes('changes/:changeRequestId'));
  assert.ok(first['src/routes.ts'].includes('org/users/:accountId'));
  assert.ok(first['src/routes.ts'].includes('documents/requirements'));
  assert.equal(Object.keys(first).length, 5);
  assert.match(first['src/shared/api/queries.generated.ts'], /Q-0023-02/);
  assert.match(first['src/shared/api/queries.generated.ts'], /READ_CALLS/);
  assert.match(first['src/shared/api/queries.generated.ts'], /postAuthActivationCheck/);
  assert.match(first['src/shared/api/queries.generated.ts'], /QUERY_HOOKS/);
  assert.match(first['src/shared/api/queries.generated.ts'], /get_api_v1_me_permissions/);
  assert.match(first['src/shared/config/route-guards.generated.ts'], /PG-ORG-07/);
});

test('개발 서버 전용 경로는 입력 밖에서 개발 서버 표지가 있을 때만 붙는다', async () => {
  const routes = (await render(input, contract, sdk))['src/routes.ts'];
  assert.match(routes, /process\.env\.MLAA_DEV_TOOLS === '1'\s*\?\s*\[\s*route\('dev\/mail'/);
  assert.ok(!input.routes.some((r) => r.path.startsWith('/dev')));
  assert.ok(!JSON.stringify(input).includes('DEV-MAIL'));
});

test('중복 경로·상속 잔재·조회 누락·주인 조회 불일치를 거부한다', () => {
  for (const change of [
    (x) => (x.routes[1].path = x.routes[0].path),
    (x) => (x.routes[0].access = '^'),
    (x) => (x.routes[0].queries = ['Q-9999-99']),
    (x) => (x.routes[0].ownerQueries = ['Q-0023-01']),
    (x) => (x.routes[0].file = '../outside.tsx'),
    (x) => (x.layouts[0].file = '../outside.tsx'),
    (x) => (x.definitions[0].entities = ['UNKNOWN_ENTITY']),
    (x) => (x.routes[0].unknown = 'value'),
    (x) => (x.routes[0].path = '/dev/mail'),
  ]) {
    const x = copy();
    change(x);
    assert.throws(() => validate(x));
  }
});

test('공유 입력에 내부 경로·검토 번호·임의 칸을 싣지 못한다', () => {
  for (const value of [
    'C:/private/source',
    '.' + 'personal' + '-ai',
    'gate' + '-candidate',
    'AR' + '-1234',
    'REV' + '-1234',
  ]) {
    const x = copy();
    x.routes[0].path = '/' + value;
    assert.throws(() => validate(x));
  }
  const x = copy();
  x.note = '메모';
  assert.throws(() => validate(x));
});

test('계약 정의·SDK 옵션이 빠지면 성공으로 생성하지 않는다', async () => {
  const x = copy();
  x.definitions = x.definitions.filter((d) => d.id !== 'Q-0023-02');
  await assert.rejects(render(x, contract, sdk));
  await assert.rejects(
    render(
      input,
      contract,
      sdk.replace('export const getRecordsRecordIdOptions', 'const missingOptions'),
    ),
  );
});

test('재생성 대조는 손 수정과 출력 파일 누락을 잡는다', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'front-generation-'));
  const target = path.join(temp, 'web');
  try {
    const put = async (p, s) => {
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.writeFile(p, s);
    };
    await put(path.join(target, 'design/front.json'), JSON.stringify(input));
    await put(
      path.join(temp, 'api/src/main/resources/openapi/mlaa.json'),
      JSON.stringify(contract),
    );
    await put(path.join(target, 'src/shared/api/generated/@tanstack/react-query.gen.ts'), sdk);
    for (const r of input.routes) await put(path.join(target, 'src', r.file), '');
    for (const l of input.layouts) {
      await put(path.join(target, 'src', l.file), '');
      if (l.scope) await put(path.join(target, 'src', l.scope.file), '');
    }
    await fs.mkdir(path.join(target, 'src/shared/config'), { recursive: true });
    await generate({ root: target });
    await generate({ root: target, check: true });
    await fs.appendFile(path.join(target, 'src/routes.ts'), '// 변경\n');
    await assert.rejects(generate({ root: target, check: true }), /생성물 불일치/);
    await generate({ root: target });
    await fs.unlink(path.join(target, 'src/shared/api/queries.generated.ts'));
    await assert.rejects(generate({ root: target, check: true }), /생성물 불일치/);
  } finally {
    assert.ok(path.resolve(temp).startsWith(path.resolve(os.tmpdir()) + path.sep));
    assert.ok(path.basename(temp).startsWith('front-generation-'));
    await fs.rm(temp, { recursive: true, force: true });
  }
});
