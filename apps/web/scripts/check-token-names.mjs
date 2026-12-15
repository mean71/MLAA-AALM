// 화면 소스가 쓰는 토큰 이름이 토큰 데이터(design/tokens.json)에 있는지 본다 — 없는 이름이 있으면 실패(종료 1).
// 기본 색 묶음을 지우고 토큰만 남겼기 때문에, 틀린 이름의 유틸리티는 오류 없이 아무 값도 내지 않는다.
// 보는 것: CSS 변수(var(--mlaa-…) · var(--color-…)) · 색 유틸리티(text- · bg- · border- …) · 모서리(rounded-) · 그림자(shadow-).
// 쓰기: node scripts/check-token-names.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** 색이 아닌 값 — 접두어마다 Tailwind가 정한 낱말. 여기에도 토큰에도 없으면 걸린다 */
const KEYWORDS = {
  text: /^(left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$/,
  bg: /^(fixed|local|scroll|none|auto|cover|contain|center|top|bottom|left|right|repeat|no-repeat|(clip|origin|repeat|blend|linear|radial|conic|gradient|left|right)-.+)$/,
  border:
    /^(\d+|[xytrblse](-\d+)?|solid|dashed|dotted|double|hidden|none|collapse|separate|spacing-.+)$/,
  ring: /^(\d+|inset|offset-.+)$/,
  outline: /^(\d+|none|hidden|solid|dashed|dotted|double|offset-.+)$/,
  divide: /^([xy](-\d+|-reverse)?|solid|dashed|dotted|double|none)$/,
  decoration: /^(\d+|auto|from-font|solid|dashed|dotted|double|wavy|clone|slice)$/,
  fill: /^none$/,
  stroke: /^(\d+|none)$/,
  accent: /^auto$/,
  caret: /^$/,
  rounded: /^([trblse]{1,2})$/,
  shadow: /^(none|inner)$/,
};
/** 어느 접두어에서나 되는 색 값 */
const ANY_COLOR = /^(transparent|current|inherit)$/;

/** 토큰 데이터에서 이름 묶음을 만든다 */
export function namesOf(tokens) {
  const keys = Object.keys(tokens.base);
  const rest = (prefix) =>
    new Set(
      keys
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length).replaceAll('.', '-')),
    );
  return {
    variables: new Set(keys.map((k) => tokens.prefix + k.replaceAll('.', '-'))),
    color: rest('color.'),
    size: rest('font.size.'),
    radius: rest('radius.'),
    shadow: rest('shadow.'),
  };
}

/** 주석을 걷는다 — 줄 수는 그대로 둔다 */
const withoutComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/** 한 유틸리티 낱말이 토큰에 없는 이름을 쓰면 그 까닭을, 아니면 null */
export function unknownUtility(word, names) {
  const util = word.split(':').pop();
  const m = util.match(
    /^-?(text|bg|border|ring|outline|divide|decoration|fill|stroke|accent|caret|rounded|shadow)-([a-z0-9][a-z0-9-]*)(?:\/\d+)?$/,
  );
  if (!m) return null;
  const [, prefix, rawName] = m;
  let name = rawName;
  if (KEYWORDS[prefix].test(name) || ANY_COLOR.test(name)) return null;
  if (prefix === 'rounded') {
    name = name.replace(/^[trblse]{1,2}-/, '');
    return names.radius.has(name) ? null : `모서리 토큰에 없음: ${name}`;
  }
  if (prefix === 'shadow') {
    return names.shadow.has(name) || names.color.has(name) ? null : `그림자 토큰에 없음: ${name}`;
  }
  if (prefix === 'text' && names.size.has(name)) return null;
  // border-b-surface-border처럼 변 뒤에 색이 오는 꼴
  if (prefix === 'border' || prefix === 'divide') name = name.replace(/^[xytrblse]-/, '');
  if (prefix === 'ring' || prefix === 'outline') name = name.replace(/^offset-/, '');
  if (names.color.has(name)) return null;
  return prefix === 'text' ? `색 · 글자 크기 토큰에 없음: ${name}` : `색 토큰에 없음: ${name}`;
}

/** 한 파일의 글에서 걸린 것을 찾는다 — [{ line, word, why }] */
export function findUnknown(text, names) {
  const hits = [];
  const lines = withoutComments(text).split('\n');
  lines.forEach((line, index) => {
    for (const m of line.matchAll(/var\(\s*(--mlaa-[\w-]+)/g))
      if (!names.variables.has(m[1]))
        hits.push({ line: index + 1, word: m[1], why: '토큰에 없는 CSS 변수' });
    for (const m of line.matchAll(/var\(\s*--color-([\w-]+)/g))
      if (!names.color.has(m[1]))
        hits.push({ line: index + 1, word: `--color-${m[1]}`, why: '색 토큰에 없는 CSS 변수' });
    // 따옴표 안의 낱말만 본다(className · cn(…)의 글)
    for (const quoted of line.matchAll(/(['"`])((?:(?!\1).)*)\1/g)) {
      for (const word of quoted[2].split(/\s+/)) {
        if (!/^[a-z@!-]/.test(word) || /[[\](){}$=<>,;]/.test(word)) continue;
        const why = unknownUtility(word, names);
        if (why) hits.push({ line: index + 1, word, why });
      }
    }
  });
  return hits;
}

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'generated' ? [] : files(path);
    return /\.(tsx?|css)$/.test(name) && !/\.(test|generated)\.tsx?$/.test(name) ? [path] : [];
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const names = namesOf(JSON.parse(readFileSync(join(webRoot, 'design/tokens.json'), 'utf8')));
  const all = files(join(webRoot, 'src'));
  const hits = all.flatMap((file) =>
    findUnknown(readFileSync(file, 'utf8'), names).map(
      (hit) =>
        `${relative(webRoot, file).replaceAll('\\', '/')}:${hit.line}: ${hit.word} — ${hit.why}`,
    ),
  );
  if (hits.length > 0) {
    console.error(
      `토큰에 없는 이름 ${hits.length}곳 — 토큰 이름으로 바꾸거나, 색이 아닌 Tailwind 낱말이면 이 스크립트의 KEYWORDS에 더한다:\n${hits.join('\n')}`,
    );
    process.exit(1);
  }
  console.log(`토큰에 없는 이름 없음 — 소스 파일 ${all.length}개`);
}
