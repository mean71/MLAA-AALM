import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { IDENTITY_KINDS, identityCard, identityMark } from './identity-card';

const root = resolve(__dirname, '../../..');
const tokens = JSON.parse(readFileSync(resolve(root, 'design/tokens.json'), 'utf8')) as {
  base: Record<string, string>;
  dark: Record<string, string>;
};
const css = readFileSync(resolve(root, 'src/app/styles/globals.css'), 'utf8');
const source = (file: string) => readFileSync(resolve(root, 'src/app/layouts', file), 'utf8');

/** 밝기 대비(WCAG) — 색 둘의 상대 휘도 비 */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((at) => {
      const v = parseInt(hex.slice(at, at + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('정체성 카드의 색은 종류마다 시작 · 가운데 · 끝 세 토큰으로 있고 모양(밝은 · 어두운)과 무관하게 같다', () => {
  for (const kind of IDENTITY_KINDS) {
    for (const stop of ['from', 'via', 'to']) {
      const name = `color.identity.${kind}-${stop}`;
      expect(tokens.base[name], name).toMatch(/^#[0-9A-F]{6}$/);
      expect(tokens.dark[name], name).toBeUndefined();
    }
  }
  expect(tokens.base['color.identity.on']).toBe('#FFFFFF');
});

test('카드의 글자는 그라데이션의 시작과 가운데 색 위에서 대비 4.5 이상이다', () => {
  for (const kind of IDENTITY_KINDS) {
    for (const stop of ['from', 'via']) {
      const back = tokens.base[`color.identity.${kind}-${stop}`];
      expect(
        contrast(tokens.base['color.identity.on'], back),
        `${kind}-${stop}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('카드와 표지의 클래스는 종류마다 하나이고 색값 없이 토큰 변수로만 그린다', () => {
  for (const kind of IDENTITY_KINDS) {
    expect(identityCard(kind)).toBe(`identity-card identity-card-${kind}`);
    expect(identityMark(kind)).toBe(`identity-mark identity-mark-${kind}`);
    expect(css).toContain(`.identity-card-${kind}`);
    expect(css).toContain(`var(--mlaa-color-identity-${kind}-from)`);
    expect(css).toContain(`var(--mlaa-color-identity-${kind}-via)`);
    expect(css).toContain(`var(--mlaa-color-identity-${kind}-to)`);
  }
  const block = css.slice(css.indexOf('.identity-card'));
  expect(block.slice(0, block.indexOf('/* 정체성 카드 끝 */'))).not.toMatch(/#[0-9A-Fa-f]{3,6}\b/);
});

test('프로젝트 카드 · 조직 카드 · 에이전트 패널 머리가 정체성 카드 클래스를 쓴다', () => {
  expect(source('project-switcher.tsx')).toContain("identityCard('project')");
  expect(source('project-switcher.tsx')).not.toContain('bg-brand-primary p-3');
  expect(source('side-menu.tsx')).toContain("identityCard('org')");
  expect(source('agent-body.tsx')).toContain("identityCard('agent')");
});
