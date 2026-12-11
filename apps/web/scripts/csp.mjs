// 내용 보안 정책 — 빌드한 화면 문서에 넣는다.
// 정적 파일로 내는 화면이라 요청마다 값(nonce)을 줄 수 없다. 대신 문서에 박힌 스크립트의 해시를 빌드 때 계산해
// <meta>로 넣는다(해시는 빌드마다 바뀌어도 배포 설정은 그대로). meta로 할 수 없는 지시(끼워 넣기 금지 등)는
// CDN 응답 머리가 맡는다 — 응답 머리에는 script-src를 두지 않는다(둘 다 강제되어 해시 없는 쪽이 막는다).
// 끄기(되돌리기): MLAA_CSP=off 로 빌드한다.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MARK = 'data-mlaa-csp';

/** 문서에 박힌(src 없는) 스크립트의 해시. 브라우저는 줄바꿈을 LF로 맞춘 글로 센다 */
export function inlineScriptHashes(html) {
  const hashes = [];
  for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\ssrc\s*=/i.test(attributes)) continue;
    const text = body.replace(/\r\n?/g, '\n');
    hashes.push(`'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`);
  }
  return [...new Set(hashes)];
}

/** 이 정책에서 막히는 것 — 있으면 빌드를 멈춘다(느슨하게 풀지 않고 코드를 고친다) */
export function blockedMarkup(html) {
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2');
  const found = [];
  if (/<style\b/i.test(markup)) found.push('<style> 요소');
  if (/<[a-z][^>]*\sstyle\s*=/i.test(markup)) found.push('style 속성');
  if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(markup)) found.push('on… 처리 속성');
  return found;
}

export function policyOf(scriptHashes) {
  return [
    "default-src 'self'",
    ['script-src', "'self'", ...scriptHashes].join(' '),
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-src 'none'",
    "worker-src 'none'",
    "form-action 'self'",
  ].join('; ');
}

/** 정책을 문자 집합 선언 바로 뒤(모든 스크립트 · 자원 앞)에 넣는다. 다시 돌려도 하나만 남는다 */
export function withPolicy(html) {
  const bare = html.replace(new RegExp(`<meta ${MARK}[^>]*>`, 'g'), '');
  const blocked = blockedMarkup(bare);
  if (blocked.length > 0) {
    throw new Error(`내용 보안 정책에서 막히는 것이 문서에 있다: ${blocked.join(', ')}`);
  }
  const charset = /<meta\s+charset\s*=\s*["']?utf-8["']?\s*\/?>/i.exec(bare);
  if (!charset) throw new Error('문자 집합 선언을 찾지 못해 정책을 넣을 자리를 모른다');
  const at = charset.index + charset[0].length;
  if (/<script\b/i.test(bare.slice(0, at))) throw new Error('정책보다 앞에 스크립트가 있다');
  const meta = `<meta ${MARK} http-equiv="Content-Security-Policy" content="${policyOf(inlineScriptHashes(bare))}"/>`;
  return bare.slice(0, at) + meta + bare.slice(at);
}

function main() {
  if (process.env.MLAA_CSP === 'off') {
    console.log('내용 보안 정책 — 껐음(MLAA_CSP=off), 문서를 그대로 둔다');
    return;
  }
  const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'client');
  const documents = readdirSync(out).filter((name) => name.endsWith('.html'));
  if (!documents.includes('index.html')) throw new Error(`빌드한 문서가 없다: ${out}`);
  for (const name of documents) {
    const file = path.join(out, name);
    const html = withPolicy(readFileSync(file, 'utf8'));
    writeFileSync(file, html);
    console.log(
      `내용 보안 정책 — ${name}: 박힌 스크립트 해시 ${inlineScriptHashes(html).length}개`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
