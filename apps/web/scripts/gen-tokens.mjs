// 토큰 데이터(design/tokens.json)에서 CSS 변수 파일을 만든다 — 생성물은 커밋하지 않는다.
// 쓰기: node scripts/gen-tokens.mjs          → src/shared/styles/generated/tokens.css
//       node scripts/gen-tokens.mjs --print  → 표준 출력(시험용)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(resolve(here, '../design/tokens.json'), 'utf8'));

/** color.surface.bg → --mlaa-color-surface-bg */
const cssName = (token) => `${data.prefix}${token.replaceAll('.', '-')}`;
const block = (selector, tokens) =>
  `${selector} {\n${Object.entries(tokens)
    .map(([token, value]) => `  ${cssName(token)}: ${value};`)
    .join('\n')}\n}\n`;

/** Tailwind 테마 이름공간 — 토큰 묶음을 유틸리티 이름으로 잇는다. 기본 팔레트 · 중단점 · 글자 크기는 지운다 */
function tailwindTheme() {
  const lines = [
    '  --color-*: initial;',
    '  --breakpoint-*: initial;',
    '  --text-*: initial;',
    '  --radius-*: initial;',
    '  --shadow-*: initial;',
    '  --font-*: initial;',
  ];
  for (const [name, value] of Object.entries(data.screens)) {
    lines.push(`  --breakpoint-${name}: ${value};`);
  }
  for (const token of Object.keys(data.base)) {
    const variable = `var(${cssName(token)})`;
    const rest = (prefix) => token.slice(prefix.length).replaceAll('.', '-');
    if (token.startsWith('color.')) lines.push(`  --color-${rest('color.')}: ${variable};`);
    else if (token.startsWith('font.size.'))
      lines.push(`  --text-${rest('font.size.')}: ${variable};`);
    else if (token.startsWith('font.family.'))
      lines.push(`  --font-${rest('font.family.')}: ${variable};`);
    else if (token === 'font.numeric') lines.push(`  --font-numeric: ${variable};`);
    else if (token.startsWith('font.weight.'))
      lines.push(`  --font-weight-${rest('font.weight.')}: ${variable};`);
    else if (token.startsWith('font.line.'))
      lines.push(`  --leading-${rest('font.line.')}: ${variable};`);
    else if (token.startsWith('radius.')) lines.push(`  --radius-${rest('radius.')}: ${variable};`);
    else if (token.startsWith('shadow.')) lines.push(`  --shadow-${rest('shadow.')}: ${variable};`);
    else if (token.startsWith('z.')) lines.push(`  --z-index-${rest('z.')}: ${variable};`);
  }
  // 간격은 4px 한 단위 — p-1 = 4px, p-4 = 16px (토큰 space.1 · space.4와 같은 값)
  lines.push(`  --spacing: ${data.base['space.1']};`);
  return `@theme inline {\n${lines.join('\n')}\n}\n`;
}

function shadcnVars() {
  return `:root {\n${Object.entries(data.shadcn)
    .map(([name, token]) => `  ${name}: var(${cssName(token)});`)
    .join('\n')}\n}\n`;
}

// 컨테이너 질의에서는 CSS 변수를 쓸 수 없어 같은 토큰에서 경계값을 계산한다.
function bodySplit() {
  const min = parseFloat(data.base['size.panel.side-min']);
  const gap = parseFloat(data.base['space.4']);
  return `@container body-split (min-width: ${min * 2 + gap}px) {
  .split-pair { grid-template-columns: minmax(0, 1fr) minmax(0, min(var(--mlaa-size-panel-side), calc(100% - var(--mlaa-size-panel-side-min) - var(--mlaa-space-4)))); }
  .split-pair.split-toc { grid-template-columns: minmax(${min}px, ${min}px) minmax(0, 1fr); }
}
`;
}

/** 색 테마 — 덮는 값이 있는 것만 모양마다 선택자 하나. 기본 색 테마는 덮는 값이 없어 나가지 않는다 */
function paletteBlocks() {
  const options = data.palettes?.options ?? {};
  return Object.entries(options)
    .filter(([, option]) => Object.keys(option.light).length > 0)
    .map(
      ([id, option]) =>
        block(`:root[data-palette='${id}']`, option.light) +
        '\n' +
        block(`.dark[data-palette='${id}']`, option.dark),
    )
    .join('\n');
}

/** 테마 고르기의 색 견본 — 색 테마마다 그 테마의 브랜드 색 둘(모양마다). 견본은 고르기 전의 색도 보여야 해 따로 낸다 */
function swatchBlocks() {
  const options = data.palettes?.options ?? {};
  const pair = (theme, over) => {
    const tokens = { ...theme, ...over };
    return `--palette-swatch-from: ${tokens['color.brand.primary']}; --palette-swatch-to: ${tokens['color.brand.signal-2']};`;
  };
  return Object.entries(options)
    .map(
      ([id, option]) =>
        `[data-palette-swatch='${id}'] { ${pair(data.base, option.light)} }\n` +
        `.dark [data-palette-swatch='${id}'] { ${pair({ ...data.base, ...data.dark }, option.dark)} }\n`,
    )
    .join('');
}

export function render() {
  return [
    '/* 생성물 — scripts/gen-tokens.mjs가 design/tokens.json에서 만든다. 손으로 고치지 않는다 */',
    block(':root', data.base),
    block('.dark', data.dark),
    paletteBlocks(),
    swatchBlocks(),
    `@media (prefers-reduced-motion: reduce) {\n${block(':root', data.reducedMotion).replace(/^/gm, '  ')}}\n`,
    shadcnVars(),
    tailwindTheme(),
    bodySplit(),
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const css = render();
  if (process.argv.includes('--print')) {
    process.stdout.write(css);
  } else {
    const out = resolve(here, '../src/shared/styles/generated/tokens.css');
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, css);
    const sizes = Object.fromEntries(
      Object.entries(data.base)
        .filter(([key]) => key.startsWith('size.') || key === 'space.2' || key === 'space.4')
        .map(([key, value]) => [key, parseFloat(value)]),
    );
    const screens = Object.fromEntries(
      Object.entries(data.screens).map(([key, value]) => [
        key,
        value.endsWith('rem') ? parseFloat(value) * 16 : parseFloat(value),
      ]),
    );
    writeFileSync(
      resolve(dirname(out), 'layout-tokens.ts'),
      '// 토큰 생성물 — 직접 고치지 않는다.\nexport const layoutTokens = ' +
        JSON.stringify({ sizes, screens }, null, 2) +
        ' as const;\n',
    );
    const palettes = data.palettes ?? { default: 'default', order: [], options: {} };
    writeFileSync(
      resolve(dirname(out), 'palettes.ts'),
      '// 토큰 생성물 — 직접 고치지 않는다.\nexport const PALETTES = ' +
        JSON.stringify(
          palettes.order.map((id) => ({ id, name: palettes.options[id].name })),
          null,
          2,
        ) +
        ' as const;\nexport const DEFAULT_PALETTE = ' +
        JSON.stringify(palettes.default) +
        ';\n',
    );
    console.log(`토큰 CSS ${Object.keys(data.base).length}개 → ${out}`);
  }
}
