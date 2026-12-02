import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  changeOf,
  defaultStatePath,
  managementDigest,
  parseArgs,
  requirementDone,
  requirementFields,
  validateSeed,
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
