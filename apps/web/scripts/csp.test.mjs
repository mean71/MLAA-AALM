import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { blockedMarkup, inlineScriptHashes, policyOf, withPolicy } from './csp.mjs';

const hash = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
const page = (head, body = '') =>
  `<!DOCTYPE html><html lang="ko"><head><meta charSet="utf-8"/>${head}</head><body>${body}</body></html>`;

test('문서에 박힌 스크립트만 해시한다 — 줄바꿈은 LF로 맞춘다', () => {
  const html = page(
    '',
    '<script>a\r\nb</script><script type="module" src="/assets/x.js"></script><script type="module" async="">c</script>',
  );
  assert.deepEqual(inlineScriptHashes(html), [hash('a\nb'), hash('c')]);
});

test('정책은 첫 스크립트 앞에 하나만 들어간다', () => {
  const once = withPolicy(page('<link rel="modulepreload" href="/a.js"/>', '<script>x</script>'));
  const twice = withPolicy(once);
  assert.equal(twice, once);
  assert.equal(once.match(/Content-Security-Policy/g).length, 1);
  assert.ok(once.indexOf('Content-Security-Policy') < once.indexOf('<link'));
  assert.ok(once.includes(`script-src 'self' ${hash('x')}`));
});

test('느슨한 허용을 넣지 않는다', () => {
  assert.ok(!/unsafe-(inline|eval)|\*/.test(policyOf([])));
});

test('정책에서 막히는 것이 있으면 멈춘다 — 스크립트 안의 글은 세지 않는다', () => {
  assert.deepEqual(blockedMarkup(page('', '<script>"<style>"</script>')), []);
  assert.throws(() => withPolicy(page('<style>p{}</style>')), /<style>/);
  assert.throws(() => withPolicy(page('', '<p style="color:red">x</p>')), /style 속성/);
  assert.throws(() => withPolicy(page('', '<img onerror="x()" src="/a.png">')), /on… 처리/);
});
