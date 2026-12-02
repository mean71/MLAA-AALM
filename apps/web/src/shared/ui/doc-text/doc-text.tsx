import { Fragment, type ReactNode } from 'react';

/**
 * 긴 문서 글(약관 · 처리방침)을 읽기 좋게 그린다 — 저장은 글 하나, 꾸밈은 몇 가지만 읽는다.
 * 빈 줄로 문단 · `# ` 제목 · `- ` 목록 · `| 칸 | 칸 |` 표 · `**굵게**` · 꺾쇠 안 글.
 * HTML · 스크립트로 해석하지 않는다 — 모든 글은 글자 그대로 React 글로 들어간다.
 */
export type DocBlock =
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'paragraph'; lines: string[] }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; head: string[] | null; rows: string[][] };

type LineKind = 'blank' | 'heading' | 'list' | 'table' | 'text';

function lineKind(line: string): LineKind {
  const s = line.trim();
  if (s === '') return 'blank';
  if (/^#{1,3}\s/.test(s)) return 'heading';
  if (/^[-*]\s+/.test(s)) return 'list';
  if (s.startsWith('|')) return 'table';
  return 'text';
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isSeparator(row: string[]): boolean {
  return row.length > 0 && row.every((cell) => /^:?-{2,}:?$/.test(cell));
}

/** 글을 덩어리로 나눈다 — 같은 종류의 이어진 줄이 한 덩어리, 빈 줄은 덩어리를 끊는다 */
export function parseDoc(text: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const kind = lineKind(lines[i]!);
    if (kind === 'blank') {
      i++;
      continue;
    }
    if (kind === 'heading') {
      const s = lines[i]!.trim();
      const hashes = /^#+/.exec(s)![0].length;
      blocks.push({
        kind: 'heading',
        level: hashes <= 2 ? 2 : 3,
        text: s.slice(hashes).trim(),
      });
      i++;
      continue;
    }
    const run: string[] = [];
    while (i < lines.length && lineKind(lines[i]!) === kind) {
      run.push(lines[i]!);
      i++;
    }
    if (kind === 'list') {
      blocks.push({ kind: 'list', items: run.map((l) => l.trim().replace(/^[-*]\s+/, '')) });
    } else if (kind === 'table') {
      const rows = run.map(cells);
      const head = rows.length > 1 && isSeparator(rows[1]!) ? rows[0]! : null;
      blocks.push({
        kind: 'table',
        head,
        rows: rows.slice(head ? 2 : 0).filter((row) => !isSeparator(row)),
      });
    } else {
      blocks.push({ kind: 'paragraph', lines: run.map((l) => l.trim()) });
    }
  }
  return blocks;
}

/** 줄 안의 꾸밈 — **굵게** · `글자 그대로` */
function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-bold text-text-strong">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={index} className="rounded-sm bg-surface-sunken px-1">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/** 문서 글 하나 — 제목 · 문단 · 목록 · 표. 넓은 표는 그 칸 안에서만 가로로 민다 */
export function DocText({ text, className }: { text: string; className?: string }) {
  const blocks = parseDoc(text);
  return (
    <div className={'flex flex-col gap-3 break-words ' + (className ?? '')}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'heading':
            return block.level === 2 ? (
              <h2 key={index} className="text-xl font-bold text-text-strong">
                {inline(block.text)}
              </h2>
            ) : (
              <h3 key={index} className="text-lg font-bold text-text-strong">
                {inline(block.text)}
              </h3>
            );
          case 'list':
            return (
              <ul key={index} className="flex list-disc flex-col gap-1 pl-5">
                {block.items.map((item, k) => (
                  <li key={k}>{inline(item)}</li>
                ))}
              </ul>
            );
          case 'table':
            return (
              <div key={index} className="max-w-full overflow-x-auto">
                <table className="min-w-full border-collapse text-md">
                  {block.head ? (
                    <thead>
                      <tr>
                        {block.head.map((cell, k) => (
                          <th
                            key={k}
                            scope="col"
                            className="border border-surface-border bg-surface-sunken px-2 py-1 text-left font-semibold text-text-strong"
                          >
                            {inline(cell)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  ) : null}
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, k) => (
                          <td
                            key={k}
                            className="border border-surface-border px-2 py-1 align-top text-text-default"
                          >
                            {inline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return (
              <p key={index}>
                {block.lines.map((line, k) => (
                  <Fragment key={k}>
                    {k > 0 ? <br /> : null}
                    {inline(line)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
