import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findProblems, inspect } from './check-edit-guard.mjs';

const EDITOR = `export function A() { return <form><TextField label="이름" /><Button>저장</Button></form>; }`;
const GUARDED = `export function A() { useEditGuard(dirty); return <form><TextField label="이름" /><Button>저장</Button></form>; }`;

test('입력 칸과 저장이 있는데 틀을 안 쓰면 걸린다', () => {
  assert.equal(findProblems({ 'src/a.tsx': EDITOR }, {}).length, 1);
});
test('틀을 쓰면 통과한다', () => {
  assert.deepEqual(findProblems({ 'src/a.tsx': GUARDED }, {}), []);
});
test('예외 목록에 까닭이 있으면 통과하고, 까닭이 비면 걸린다', () => {
  assert.deepEqual(findProblems({ 'src/a.tsx': EDITOR }, { 'src/a.tsx': '거르기뿐' }), []);
  assert.equal(findProblems({ 'src/a.tsx': EDITOR }, { 'src/a.tsx': ' ' }).length, 1);
});
test('낡은 예외는 걸린다 — 없는 파일 · 이미 틀을 쓰는 파일 · 편집이 아닌 파일', () => {
  assert.equal(findProblems({}, { 'src/a.tsx': '까닭' }).length, 1);
  assert.equal(findProblems({ 'src/a.tsx': GUARDED }, { 'src/a.tsx': '까닭' }).length, 1);
  assert.equal(findProblems({ 'src/a.tsx': '<p>글</p>' }, { 'src/a.tsx': '까닭' }).length, 1);
});
test('새로 고침 · 이동 막기를 따로 지으면 걸리고, 공통 틀 안에서는 된다', () => {
  const own = `window.addEventListener('beforeunload', warn); const b = useBlocker(() => true);`;
  assert.equal(findProblems({ 'src/a.tsx': own }, {}).length, 1);
  assert.deepEqual(findProblems({ 'src/shared/ui/edit-guard/edit-guard.tsx': own }, {}), []);
});
test('주석의 낱말로는 걸리지 않는다', () => {
  assert.equal(inspect(`// 저장 <input\n/* beforeunload */ export const a = 1;`).editor, false);
  assert.equal(inspect(`/* beforeunload */ export const a = 1;`).private, false);
});
