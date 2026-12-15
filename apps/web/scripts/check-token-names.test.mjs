import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findUnknown, namesOf, unknownUtility } from './check-token-names.mjs';

const names = namesOf({
  prefix: '--mlaa-',
  base: {
    'color.text.default': '#000000',
    'color.tone.danger.fg': '#B1343E',
    'color.tone.warning.border': '#9A6200',
    'color.surface.border': '#D8DFEC',
    'font.size.md': '0.8125rem',
    'radius.md': '0.375rem',
    'shadow.sm': 'none',
    'space.1': '0.25rem',
  },
});

test('토큰에 있는 색 · 크기 · 모서리 · 그림자 이름은 통과한다', () => {
  for (const word of [
    'text-text-default',
    'text-tone-danger-fg',
    'tablet:hover:text-tone-danger-fg',
    'border-tone-warning-border',
    'border-b-surface-border',
    'bg-tone-danger-fg/10',
    'text-md',
    'rounded-md',
    'rounded-t-md',
    'shadow-sm',
  ])
    assert.equal(unknownUtility(word, names), null, word);
});

test('색이 아닌 Tailwind 낱말은 통과한다', () => {
  for (const word of [
    'text-left',
    'text-nowrap',
    'border',
    'border-b',
    'border-l-4',
    'border-dashed',
    'border-collapse',
    'bg-transparent',
    'bg-linear-to-br',
    'outline-offset-4',
    'ring-2',
    'shadow-none',
    'flex',
    'to-home',
  ])
    assert.equal(unknownUtility(word, names), null, word);
});

test('토큰에 없는 이름은 걸린다', () => {
  assert.match(
    unknownUtility('text-status-danger', names),
    /색 · 글자 크기 토큰에 없음: status-danger/,
  );
  assert.match(unknownUtility('border-status-warning', names), /색 토큰에 없음/);
  assert.match(unknownUtility('border-white/10', names), /색 토큰에 없음: white/);
  assert.match(unknownUtility('text-text-body', names), /글자 크기 토큰에 없음: text-body/);
  assert.match(unknownUtility('text-4xl', names), /글자 크기 토큰에 없음: 4xl/);
  assert.match(unknownUtility('rounded-control', names), /모서리 토큰에 없음: control/);
  assert.match(unknownUtility('shadow-glow', names), /그림자 토큰에 없음: glow/);
});

test('소스 글에서 줄 번호와 함께 찾는다 — 주석 · 따옴표 밖 글 · 임의 값은 보지 않는다', () => {
  const source = [
    '// text-status-danger 는 주석이라 보지 않는다',
    '<p className="text-md text-status-danger">',
    "const id = 'from-list';",
    '<div className="grid-cols-[1fr_2fr] bg-[var(--mlaa-color-nope)]" />',
    'color: var(--mlaa-color-text-default);',
    "const line = '0 0 0 2px var(--color-tone-danger-fg), var(--color-missing)';",
  ].join('\n');
  assert.deepEqual(
    findUnknown(source, names).map((hit) => `${hit.line} ${hit.word}`),
    ['2 text-status-danger', '4 --mlaa-color-nope', '6 --color-missing'],
  );
});
