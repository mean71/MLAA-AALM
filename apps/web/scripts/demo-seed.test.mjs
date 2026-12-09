import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  changeOf,
  designBatches,
  designItem,
  designOrder,
  designRecordId,
  forbiddenIn,
  resolveRefs,
  validateDesignRecords,
  defaultStatePath,
  managementDigest,
  parseArgs,
  requirementDone,
  requirementFields,
  validateSeed,
  versionsBeforeRecheck,
} from './demo-seed-plan.mjs';

const example = () =>
  JSON.parse(readFileSync(new URL('./demo-seed.example.json', import.meta.url), 'utf8'));

test('예시 자료 파일은 검사를 지난다', () => {
  assert.deepEqual(validateSeed(example()), []);
});

test('요구를 쓴 계정이 그 요구를 승인하게 되면 막는다', () => {
  const data = example();
  data.requirements[0].author = 'approver';
  assert.ok(validateSeed(data).some((text) => text.includes('쓴 계정과 승인하는 계정이 같다')));
});

test('변경 요청을 올린 계정이 처리하게 되면 막는다', () => {
  const data = example();
  data.change_requests[0].decided_by = 'writer';
  assert.ok(validateSeed(data).some((text) => text.includes('올린 계정과 달라야')));
});

test('없는 기능 영역 · 없는 줄 · 승인본에 없는 줄을 가리키면 막는다', () => {
  const data = example();
  data.requirements[0].area = 'a99';
  data.requirements[1].versions[0].lines.push('9-9');
  data.change_requests[0].set_line.line = '9-9';
  const errors = validateSeed(data);
  assert.ok(errors.some((text) => text.includes('없는 기능 영역')));
  assert.ok(errors.some((text) => text.includes('없는 줄 9-9')));
  assert.ok(errors.some((text) => text.includes('승인본에 없는 줄')));
});

test('메일은 @ 앞부분만 둔다 — 주소 전체가 오면 막는다', () => {
  const data = example();
  data.accounts[1].email = 'writer@example.com';
  assert.ok(validateSeed(data).some((text) => text.includes('@ 앞부분')));
});

test('버전마다 제목이 다르면 막는다(다시 실을 때 제목으로 찾는다)', () => {
  const data = example();
  data.requirements[0].versions[1].title = '다른 제목';
  assert.ok(validateSeed(data).some((text) => text.includes('제목이 같아야')));
});

test('주소는 localhost로 — 127.0.0.1이면 패스키가 실패하므로 거부한다', () => {
  assert.throws(
    () => parseArgs(['--base', 'http://127.0.0.1:15973', '--data', 'seed.json']),
    /localhost/,
  );
});

test('로컬 주소는 보낸 메일 보기로, 시연 환경 주소는 물어서 인증번호를 받는다', () => {
  const local = parseArgs(['--base', 'http://localhost:15973/', '--data', 'd/seed.json']);
  assert.equal(local.base, 'http://localhost:15973');
  assert.equal(local.mail, 'dev');
  assert.equal(local.state, path.join(path.resolve('d'), 'seed-state-localhost_15973.json'));
  const remote = parseArgs(['--base', 'https://demo.example.org', '--data', 'seed.json']);
  assert.equal(remote.mail, 'prompt');
  assert.match(defaultStatePath('seed.json', remote.base), /seed-state-demo\.example\.org\.json$/);
  assert.throws(() => parseArgs(['--data', 'seed.json']), /--base/);
  assert.throws(() => parseArgs(['--base', 'http://localhost:1', '--data', 'a', '--x']), /모르는/);
});

test('고치는 버전은 서버의 줄 ID를 줄 번호로 이어 받고, 새 줄은 ID 없이 보낸다', () => {
  const req = example().requirements[0];
  const first = requirementFields(req, 0, 'area-1');
  assert.equal(first['req.group'], 'area-1');
  assert.deepEqual(
    first.aci_lines.map((line) => line['aci.line_no']),
    ['1-1'],
  );
  assert.deepEqual(first.aci_lines[0].verify_methods, ['시험']);
  const second = requirementFields(req, 1, 'area-1', [{ 'aci.line_no': '1-1', line_id: 7 }]);
  assert.equal(second.aci_lines[0].line_id, 7);
  assert.equal(second.aci_lines[1].line_id, undefined);
  assert.equal(second.aci_lines[1]['aci.moscow'], '권장');
  assert.equal('verify_methods' in second.aci_lines[1], false);
});

test('변경 요청은 줄 번호로 찾은 줄 ID의 칸을 바꾼다', () => {
  const cr = example().change_requests[0];
  assert.deepEqual(changeOf(cr, [{ 'aci.line_no': '1-2', line_id: 3 }]), [
    { path: { field: 'aci.moscow', array: 'aci_lines', line_id: 3 }, new_value: '필수' },
  ]);
  assert.throws(() => changeOf(cr, []), /줄 1-2이 없다/);
});

test('다시 실을 때 — 버전 수와 승인본이 맞으면 끝난 것으로 본다', () => {
  const [approved, requested] = example().requirements;
  assert.equal(requirementDone(approved, undefined), false);
  assert.equal(requirementDone(approved, { version: 2 }), false);
  assert.equal(requirementDone(approved, { version: 2, approved_version: 2 }), true);
  assert.equal(requirementDone(approved, { version: 3, approved_version: 3 }), true);
  assert.equal(requirementDone(requested, { version: 1 }), true);
});

test('역할 주기의 입력 지문은 키 차례와 무관하게 같다', () => {
  const a = managementDigest({ role_id: 'r', subject_id: 's', scope_prj_id: null });
  const b = managementDigest({ scope_prj_id: null, subject_id: 's', role_id: 'r' });
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
});

test('줄 더하기는 새 줄 열쇠와 줄 전체, 줄 빼기는 그 줄 ID와 빈 값', () => {
  const data = example();
  const [req] = data.requirements;
  const add = data.change_requests.find((c) => c.add_line);
  assert.deepEqual(changeOf(add, [], req), [
    {
      path: { array: 'aci_lines', client_line_key: 'n1' },
      new_value: {
        'aci.text': '예시 기록의 지난 버전을 읽을 수 있다',
        'aci.line_no': '1-3',
        'aci.line_kind': '수용 기준',
        'aci.release': 'R1',
        'aci.moscow': '권장',
        'aci.cleanup': '정리 전',
      },
    },
  ]);
  const remove = { key: 'c09', remove_line: '1-2' };
  assert.deepEqual(changeOf(remove, [{ 'aci.line_no': '1-2', line_id: 4 }], req), [
    { path: { array: 'aci_lines', line_id: 4 }, new_value: null },
  ]);
  assert.throws(() => changeOf(remove, [], req), /줄 1-2이 없다/);
});

test('줄 더하기는 승인본에 없는 줄만, 줄 빼기는 승인본에 있는 줄만', () => {
  const data = example();
  data.change_requests[1].add_line = '1-2';
  data.change_requests.push({
    ...data.change_requests[0],
    key: 'c03',
    set_line: undefined,
    remove_line: '1-3',
  });
  delete data.change_requests[2].set_line;
  const problems = validateSeed(data);
  assert.ok(problems.some((p) => p.includes('승인본에 이미 있는 줄 1-2')));
  assert.ok(problems.some((p) => p.includes('승인본에 없는 줄 1-3')));
});

test('기능 영역 승인과 적용 분야 — 쓴 계정이 승인하거나 값 목록 밖이면 막는다', () => {
  const data = example();
  assert.deepEqual(requirementFields(data.requirements[0], 1, 'a')['rqa.area'], ['보안']);
  data.areas[0].author = 'approver';
  data.requirements[0].fields = ['보안', '접근성'];
  const problems = validateSeed(data);
  assert.ok(problems.some((p) => p.includes('기능 영역 a01: 쓴 계정과 승인하는 계정이 같다')));
  assert.ok(problems.some((p) => p.includes('적용 분야는 데이터 · 보안 · 성능')));
});

test('재확인 닫기 — 영향 없음은 이유, 갱신함은 마지막 버전을 미룬 요구에만, 링크가 있어야', () => {
  const data = example();
  data.recheck_closes.push({ target: 'r002', cause: 'r001', close: '갱신함', by: 'writer' });
  data.recheck_closes.push({ target: 'r001', cause: 'r002', close: '영향 없음', by: 'writer' });
  const problems = validateSeed(data);
  assert.ok(problems.some((p) => p.includes('갱신함은 마지막 버전을 미룬 요구에만')));
  assert.ok(problems.some((p) => p.includes('영향 없음은 이유가 있어야 한다')));
  assert.ok(problems.some((p) => p.includes('r001가 r002를 가리키는 링크가 없다')));
});

test('마지막 버전을 미룬 요구는 처음 싣는 단계에서 버전 하나 덜 만든다', () => {
  const req = {
    ...example().requirements[1],
    versions: [{}, {}],
    approval: 'none',
    defer_last: true,
  };
  assert.equal(versionsBeforeRecheck(req), 1);
  assert.equal(requirementDone(req, { version: 1 }), true);
  assert.equal(versionsBeforeRecheck(example().requirements[0]), 2);
});

test('한 번 쓰는 로그인 길 — 다시 연결할 계정 열쇠를 받는다', () => {
  const out = parseArgs([
    '--base',
    'http://localhost:5173',
    '--data',
    'd.json',
    '--relink',
    'approver',
  ]);
  assert.equal(out.relink, 'approver');
});

// ── 설계 산출물 기록 ──────────────────────────────────────────────
const designRecords = () => [
  {
    key: 'd-b',
    kind: '화면 설계서',
    author: 'owner',
    title: '목록 설계',
    fields: { 'sds.screen': { ref: 's-b' } },
  },
  {
    key: 's-b',
    kind: '화면',
    author: 'owner',
    title: '목록',
    fields: { 'scr.parent': { ref: 's-a' } },
  },
  { key: 's-a', kind: '화면', author: 'owner', title: '홈', fields: {} },
  {
    key: 'd-a',
    kind: '화면 설계서',
    author: 'owner',
    title: '홈 설계',
    fields: { 'sds.screen': { ref: 's-a' } },
  },
];

test('설계 기록은 가리키는 종류 먼저, 같은 종류 안에서는 부모 먼저 싣는다', () => {
  assert.deepEqual(
    designOrder(designRecords()).map((r) => r.key),
    ['s-a', 's-b', 'd-b', 'd-a'],
  );
});

test('설계 기록의 검사 — 없는 기록 · 고리 · 없는 계정 · 금지 무늬를 막는다', () => {
  assert.deepEqual(validateDesignRecords(designRecords(), ['owner']), []);
  const bad = designRecords();
  bad[2].fields = { 'scr.parent': { ref: 's-b' } };
  bad[0].fields['sds.screen'] = { ref: '없음' };
  bad[3].author = 'nobody';
  bad[1].title = '목록 — C:/Users/someone/notes';
  const errors = validateDesignRecords(bad, ['owner']);
  assert.ok(errors.some((e) => e.includes('없는 기록 없음')));
  assert.ok(errors.some((e) => e.includes('고리')));
  assert.ok(errors.some((e) => e.includes('없는 계정 nobody')));
  assert.ok(errors.some((e) => e.includes('개인 작업 경로')));
  assert.deepEqual(forbiddenIn('결정 이유 — 담당이 정함'), []);
  assert.deepEqual(forbiddenIn('근거 ' + 'A' + 'R-12 · ' + 'Q' + '-0048-22'), ['내부 관리 번호']);
});

test('설계 기록 ID는 실은 적이 있으면 그 ID, 없으면 지금 시각의 7판 ID', () => {
  const now = Date.UTC(2026, 11, 8);
  const a = designRecordId({}, 's-a', now, Buffer.alloc(10, 0xab));
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(parseInt(a.replace(/-/g, '').slice(0, 12), 16), now);
  assert.equal(designRecordId({ 's-a': 'old' }, 's-a', now), 'old');
  assert.notEqual(designRecordId({}, 's-a'), designRecordId({}, 's-a'));
  assert.deepEqual(
    resolveRefs({ x: { ref: 's-a' }, y: [{ ref: 's-a' }], z: 1 }, () => 'ID'),
    {
      x: 'ID',
      y: ['ID'],
      z: 1,
    },
  );
});

test('서버에 없으면 만들고, 같으면 건너뛰고, 다르면 지금 버전에서 줄 ID를 이어 받아 고친다', () => {
  const record = { key: 'd-a', kind: '화면 설계서', title: '홈 설계' };
  const fields = { 'sds.screen': 'S', sci_lines: [{ 'sci.no': '1', 'sci.name': '제목' }] };
  assert.equal(designItem(record, 'ID', fields, null).op, '만들기');
  const existing = {
    title: '홈 설계',
    version: 3,
    field_values: {
      'sds.screen': 'S',
      sci_lines: [{ line_id: 7, 'sci.no': '1', 'sci.name': '제목' }],
    },
  };
  assert.equal(designItem(record, 'ID', fields, existing), null);
  const changed = { ...fields, sci_lines: [{ 'sci.no': '1', 'sci.name': '머리 제목' }] };
  const item = designItem(record, 'ID', changed, existing, { sci_lines: 'sci.no' });
  assert.equal(item.op, '고치기');
  assert.equal(item.base_version, 3);
  assert.deepEqual(item.field_values.sci_lines, [
    { line_id: 7, 'sci.no': '1', 'sci.name': '머리 제목' },
  ]);
});

test('일괄 쓰기는 같은 계정 · 종류끼리 50건씩, 같은 요청이면 같은 멱등 열쇠', () => {
  const items = Array.from({ length: 120 }, (_, i) => ({
    author: 'owner',
    kind: i < 110 ? '화면' : '화면 설계서',
    body: { op: '만들기', client_key: `k${i}` },
  }));
  const batches = designBatches(items);
  assert.deepEqual(
    batches.map((b) => [b.kind, b.request.items.length]),
    [
      ['화면', 50],
      ['화면', 50],
      ['화면', 10],
      ['화면 설계서', 10],
    ],
  );
  assert.equal(batches[0].request.mode, '전부 아니면 없음');
  assert.equal(designBatches(items)[1].idempotencyKey, batches[1].idempotencyKey);
  assert.notEqual(batches[0].idempotencyKey, batches[1].idempotencyKey);
});

test('서버가 칸 차례를 바꿔 돌려주거나 빈 배열을 더해도 같은 기록이면 건너뛴다', () => {
  const record = { key: 's', kind: '화면 설계서', title: '설계' };
  const fields = { a: 1, lines: [{ no: 1, name: 'x' }] };
  const existing = {
    version: 2,
    title: '설계',
    field_values: { empty: [], lines: [{ name: 'x', line_id: 'L1', no: 1 }], a: 1 },
  };
  assert.equal(designItem(record, 'id', fields, existing), null);
});
