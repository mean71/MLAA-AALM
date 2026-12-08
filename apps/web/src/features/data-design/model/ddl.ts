/**
 * PostgreSQL 정의 글(DDL) 읽개 — 순수 함수. `pg_dump --schema-only` 글이나 변경 파일을 차례대로 이어 붙인 글을 읽어 지금 구조를 낸다.
 * 읽는 것: 테이블 만들기 · 고치기(컬럼 더하기 · 빼기 · 형 · 널 · 기본값 · 이름 바꾸기, 제약 더하기 · 빼기) · 지우기 · 설명 달기.
 * 그 밖의 문(함수 · 트리거 · 색인 · 권한 · DO 블록 등)은 건너뛰고 수만 센다. 저장하지 않는다 — 계산에만 쓴다.
 */

export interface DbColumn {
  name: string;
  /** 정규화한 형(예: `character varying(200)` · `timestamp with time zone`) */
  type: string;
  notNull: boolean;
  default?: string;
  comment?: string;
}

export interface DbForeignKey {
  name?: string;
  columns: string[];
  /** 「스키마.테이블」 */
  refTable: string;
  refColumns: string[];
  onDelete: string;
}

export interface DbTable {
  /** 「스키마.테이블」 */
  key: string;
  schema: string;
  name: string;
  columns: DbColumn[];
  primaryKey: string[];
  uniques: string[][];
  foreignKeys: DbForeignKey[];
  comment?: string;
}

export interface DbSchema {
  tables: DbTable[];
  /** 읽은 문 수 · 건너뛴 문 수 · 읽지 못한 문(앞 80자) */
  statements: number;
  skipped: number;
  problems: string[];
}

interface Constraint {
  kind: 'pk' | 'unique' | 'fk' | 'check';
  table: string;
  columns: string[];
}

/** 주석을 걷고 문을 `;`로 나눈다 — 따옴표 글 · 달러 따옴표 본문 안의 `;`는 나누지 않는다 */
export function splitStatements(text: string): string[] {
  const out: string[] = [];
  let buf = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (ch === '-' && next === '-') {
      const end = text.indexOf('\n', i);
      i = end < 0 ? text.length : end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      buf += ' ';
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === "'" && text[j + 1] === "'") j += 2;
        else if (text[j] === "'") break;
        else j += 1;
      }
      buf += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === '"') {
      const end = text.indexOf('"', i + 1);
      const stop = end < 0 ? text.length : end + 1;
      buf += text.slice(i, stop);
      i = stop;
      continue;
    }
    if (ch === '$') {
      const tag = /^\$[A-Za-z_]*\$/.exec(text.slice(i));
      if (tag) {
        const end = text.indexOf(tag[0], i + tag[0].length);
        const stop = end < 0 ? text.length : end + tag[0].length;
        buf += text.slice(i, stop);
        i = stop;
        continue;
      }
    }
    if (ch === ';') {
      if (buf.trim()) out.push(buf.trim());
      buf = '';
      i += 1;
      continue;
    }
    buf += ch;
    i += 1;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/** 맨 바깥 쉼표로 나눈다(괄호 · 따옴표 안은 그대로) */
function splitTop(text: string, sep = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let buf = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (ch === sep && depth === 0) {
      out.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/** 이름 하나 — 따옴표면 그대로, 아니면 소문자 */
function ident(raw: string): string {
  const t = raw.trim();
  return t.startsWith('"') && t.endsWith('"')
    ? t.slice(1, -1).replace(/""/g, '"')
    : t.toLowerCase();
}

/** 「스키마.이름」 — 스키마가 없으면 public */
function qualified(raw: string): { schema: string; name: string; key: string } {
  const parts = raw.trim().match(/"(?:[^"]|"")*"|[^.]+/g) ?? [raw];
  const name = ident(parts[parts.length - 1]!);
  const schema = parts.length > 1 ? ident(parts[parts.length - 2]!) : 'public';
  return { schema, name, key: `${schema}.${name}` };
}

function names(list: string): string[] {
  return splitTop(list).map(ident);
}

const TYPE_ALIASES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^int4$|^int$/, 'integer'],
  [/^int8$/, 'bigint'],
  [/^int2$/, 'smallint'],
  [/^serial4?$/, 'integer'],
  [/^bigserial$|^serial8$/, 'bigint'],
  [/^bool$/, 'boolean'],
  [/^float8$/, 'double precision'],
  [/^float4$/, 'real'],
  [/^varchar/, 'character varying'],
  [/^char(?=\(|$)/, 'character'],
  [/^timestamptz/, 'timestamp with time zone'],
  [/^timestamp(?!.*time zone)/, 'timestamp without time zone'],
  [/^timetz/, 'time with time zone'],
  [/^decimal/, 'numeric'],
];

/** 형 이름을 pg_dump가 쓰는 꼴로 맞춘다 — 견주기에 쓴다 */
export function normalizeType(raw: string): string {
  let t = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*\(\s*/g, '(')
    .replace(/\s*,\s*/g, ',')
    .replace(/\s*\)/g, ')');
  t = t.replace(/^(pg_catalog|public)\./, '');
  for (const [pattern, name] of TYPE_ALIASES) {
    if (pattern.test(t)) {
      t = t.replace(pattern, name);
      break;
    }
  }
  return t.replace(/^timestamp without time zone without time zone/, 'timestamp without time zone');
}

const COLUMN_STOP =
  /\s+(?:not\s+null|null|default|constraint|primary\s+key|unique|references|check|collate|generated)\b/i;

function onDeleteOf(text: string): string {
  const m = /\bon\s+delete\s+(cascade|restrict|no\s+action|set\s+null|set\s+default)/i.exec(text);
  return m ? m[1]!.toLowerCase().replace(/\s+/g, ' ') : 'no action';
}

/** 기본값 글 — DEFAULT 뒤에서 다음 조항 앞까지 */
function defaultOf(text: string): string | undefined {
  const m = /\bdefault\s+/i.exec(text);
  if (!m) return undefined;
  const rest = text.slice(m.index + m[0].length);
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < rest.length; i += 1) {
    const ch = rest[i]!;
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'") quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (depth === 0 && /\s/.test(ch)) {
      const tail = rest.slice(i);
      if (
        /^\s+(?:not\s+null|null|constraint|primary\s+key|unique|references|check|collate|generated)\b/i.test(
          tail,
        )
      )
        return rest.slice(0, i).trim();
    }
  }
  return rest.trim();
}

class Reader {
  tables = new Map<string, DbTable>();
  constraints = new Map<string, Constraint>();
  problems: string[] = [];
  skipped = 0;

  table(key: string): DbTable | undefined {
    return this.tables.get(key);
  }

  column(table: DbTable, def: string): void {
    const m = /^("(?:[^"]|"")*"|\S+)\s+([\s\S]*)$/.exec(def.trim());
    if (!m) return;
    const name = ident(m[1]!);
    const rest = m[2]!;
    const stop = COLUMN_STOP.exec(' ' + rest);
    const typeText = stop ? (' ' + rest).slice(0, stop.index) : rest;
    const tail = stop ? (' ' + rest).slice(stop.index) : '';
    const serial = /^(big)?serial/i.test(typeText.trim());
    const column: DbColumn = {
      name,
      type: normalizeType(typeText),
      notNull: /\bnot\s+null\b/i.test(tail) || /\bprimary\s+key\b/i.test(tail) || serial,
    };
    const value = defaultOf(tail);
    if (value !== undefined) column.default = value;
    else if (serial) column.default = 'nextval(…)';
    table.columns = table.columns.filter((c) => c.name !== name).concat(column);
    if (/\bprimary\s+key\b/i.test(tail)) table.primaryKey = [name];
    if (/\bunique\b/i.test(tail)) table.uniques.push([name]);
    const ref =
      /\breferences\s+("(?:[^"]|"")*"(?:\."(?:[^"]|"")*")?|[\w.$]+)\s*(?:\(([^)]*)\))?/i.exec(tail);
    if (ref)
      table.foreignKeys.push({
        columns: [name],
        refTable: qualified(ref[1]!).key,
        refColumns: ref[2] ? names(ref[2]) : [],
        onDelete: onDeleteOf(tail),
      });
  }

  constraint(table: DbTable, def: string): void {
    const named = /^constraint\s+("(?:[^"]|"")*"|\S+)\s+([\s\S]*)$/i.exec(def.trim());
    const name = named ? ident(named[1]!) : undefined;
    const body = named ? named[2]! : def.trim();
    const pk = /^primary\s+key\s*\(([^)]*)\)/i.exec(body);
    const uq = /^unique\s*(?:nulls\s+(?:not\s+)?distinct\s*)?\(([^)]*)\)/i.exec(body);
    const fk =
      /^foreign\s+key\s*\(([^)]*)\)\s*references\s+("(?:[^"]|"")*"(?:\."(?:[^"]|"")*")?|[\w.$]+)\s*(?:\(([^)]*)\))?/i.exec(
        body,
      );
    if (pk) {
      table.primaryKey = names(pk[1]!);
      if (name)
        this.constraints.set(name, { kind: 'pk', table: table.key, columns: table.primaryKey });
    } else if (uq) {
      const columns = names(uq[1]!);
      table.uniques.push(columns);
      if (name) this.constraints.set(name, { kind: 'unique', table: table.key, columns });
    } else if (fk) {
      const columns = names(fk[1]!);
      table.foreignKeys.push({
        ...(name ? { name } : {}),
        columns,
        refTable: qualified(fk[2]!).key,
        refColumns: fk[3] ? names(fk[3]) : [],
        onDelete: onDeleteOf(body),
      });
      if (name) this.constraints.set(name, { kind: 'fk', table: table.key, columns });
    } else if (/^check\b/i.test(body) || /^exclude\b/i.test(body)) {
      if (name) this.constraints.set(name, { kind: 'check', table: table.key, columns: [] });
    }
  }

  dropConstraint(table: DbTable, name: string): void {
    const known = this.constraints.get(name);
    this.constraints.delete(name);
    table.foreignKeys = table.foreignKeys.filter((fk) => fk.name !== name);
    if (!known) return;
    const same = (a: string[]) => a.join(',') === known.columns.join(',');
    if (known.kind === 'pk') table.primaryKey = [];
    if (known.kind === 'unique') table.uniques = table.uniques.filter((u) => !same(u));
  }

  create(statement: string): void {
    const m =
      /^create\s+(?:(?:global|local)\s+)?(?:(?:temporary|temp|unlogged)\s+)?table\s+(?:if\s+not\s+exists\s+)?("(?:[^"]|"")*"(?:\."(?:[^"]|"")*")?|[\w.$"]+)\s*\(([\s\S]*)\)[^)]*$/i.exec(
        statement,
      );
    if (!m) {
      this.skipped += 1;
      return;
    }
    const { schema, name, key } = qualified(m[1]!);
    if (this.tables.has(key) && /if\s+not\s+exists/i.test(statement)) return;
    const table: DbTable = {
      key,
      schema,
      name,
      columns: [],
      primaryKey: [],
      uniques: [],
      foreignKeys: [],
    };
    this.tables.set(key, table);
    for (const part of splitTop(m[2]!)) {
      if (/^(constraint|primary\s+key|unique|foreign\s+key|check|exclude)\b/i.test(part))
        this.constraint(table, part);
      else if (/^like\b/i.test(part)) this.problems.push(statement.slice(0, 80));
      else this.column(table, part);
    }
  }

  alter(statement: string): void {
    const m =
      /^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?("(?:[^"]|"")*"(?:\."(?:[^"]|"")*")?|[\w.$"]+)\s+([\s\S]*)$/i.exec(
        statement,
      );
    if (!m) {
      this.skipped += 1;
      return;
    }
    const target = qualified(m[1]!);
    const table = this.table(target.key);
    if (!table) {
      this.problems.push(statement.slice(0, 80));
      return;
    }
    const rest = m[2]!.trim();
    const rename = /^rename\s+to\s+(\S+)$/i.exec(rest);
    if (rename) {
      const name = ident(rename[1]!);
      this.tables.delete(table.key);
      table.name = name;
      table.key = `${table.schema}.${name}`;
      this.tables.set(table.key, table);
      return;
    }
    const renameColumn = /^rename\s+(?:column\s+)?(\S+)\s+to\s+(\S+)$/i.exec(rest);
    if (renameColumn && !/^rename\s+constraint/i.test(rest)) {
      const from = ident(renameColumn[1]!);
      const to = ident(renameColumn[2]!);
      const column = table.columns.find((c) => c.name === from);
      if (column) column.name = to;
      const swap = (list: string[]) => list.map((c) => (c === from ? to : c));
      table.primaryKey = swap(table.primaryKey);
      table.uniques = table.uniques.map(swap);
      for (const fk of table.foreignKeys) fk.columns = swap(fk.columns);
      for (const other of this.tables.values())
        for (const fk of other.foreignKeys)
          if (fk.refTable === table.key) fk.refColumns = swap(fk.refColumns);
      return;
    }
    if (/^rename\s+constraint/i.test(rest)) return;
    for (const action of splitTop(rest)) this.action(table, action.trim());
  }

  action(table: DbTable, action: string): void {
    let m: RegExpExecArray | null;
    if (
      (m =
        /^add\s+(constraint\s[\s\S]*|primary\s+key[\s\S]*|unique[\s\S]*|foreign\s+key[\s\S]*|check[\s\S]*|exclude[\s\S]*)$/i.exec(
          action,
        ))
    ) {
      this.constraint(table, m[1]!.replace(/\s+not\s+valid\s*$/i, ''));
    } else if ((m = /^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?([\s\S]+)$/i.exec(action))) {
      this.column(table, m[1]!);
    } else if ((m = /^drop\s+constraint\s+(?:if\s+exists\s+)?(\S+)/i.exec(action))) {
      this.dropConstraint(table, ident(m[1]!));
    } else if ((m = /^drop\s+(?:column\s+)?(?:if\s+exists\s+)?(\S+)/i.exec(action))) {
      const name = ident(m[1]!);
      table.columns = table.columns.filter((c) => c.name !== name);
      table.primaryKey = table.primaryKey.includes(name) ? [] : table.primaryKey;
      table.uniques = table.uniques.filter((u) => !u.includes(name));
      table.foreignKeys = table.foreignKeys.filter((fk) => !fk.columns.includes(name));
    } else if ((m = /^alter\s+(?:column\s+)?(\S+)\s+([\s\S]+)$/i.exec(action))) {
      const column = table.columns.find((c) => c.name === ident(m![1]!));
      const change = m[2]!.trim();
      if (!column) {
        this.problems.push(`${table.key} ${action.slice(0, 60)}`);
        return;
      }
      if (/^set\s+not\s+null/i.test(change)) column.notNull = true;
      else if (/^drop\s+not\s+null/i.test(change)) column.notNull = false;
      else if (/^drop\s+default/i.test(change)) delete column.default;
      else if (/^set\s+default\s+/i.test(change))
        column.default = change.replace(/^set\s+default\s+/i, '').trim();
      else if ((m = /^(?:set\s+data\s+)?type\s+([\s\S]+?)(?:\s+using\s[\s\S]*)?$/i.exec(change)))
        column.type = normalizeType(m[1]!.replace(/\s+collate\s+\S+/i, ''));
    } else if (
      /^(owner|enable|disable|force|no\s+force|set|reset|cluster|replica|inherit|no\s+inherit|validate|attach|detach)\b/i.test(
        action,
      )
    ) {
      // 구조와 무관
    } else {
      this.problems.push(`${table.key} ${action.slice(0, 60)}`);
    }
  }

  drop(statement: string): void {
    const m = /^drop\s+table\s+(?:if\s+exists\s+)?([\s\S]+?)(?:\s+(?:cascade|restrict))?$/i.exec(
      statement,
    );
    if (!m) return;
    for (const raw of splitTop(m[1]!)) this.tables.delete(qualified(raw).key);
  }

  comment(statement: string): void {
    const m = /^comment\s+on\s+(table|column)\s+([\s\S]+?)\s+is\s+(null|'(?:[^']|'')*')$/i.exec(
      statement,
    );
    if (!m) {
      this.skipped += 1;
      return;
    }
    const text =
      m[3]!.toLowerCase() === 'null' ? undefined : m[3]!.slice(1, -1).replace(/''/g, "'");
    if (m[1]!.toLowerCase() === 'table') {
      const table = this.table(qualified(m[2]!).key);
      if (table) table.comment = text;
      return;
    }
    const parts = m[2]!.match(/"(?:[^"]|"")*"|[^.]+/g) ?? [];
    const column = ident(parts.pop() ?? '');
    const table = this.table(qualified(parts.join('.')).key);
    const found = table?.columns.find((c) => c.name === column);
    if (found) found.comment = text;
    else this.problems.push(statement.slice(0, 80));
  }
}

/** 정의 글을 읽어 지금 구조를 낸다 — 같은 글이면 같은 결과(테이블은 「스키마.이름」 차례) */
export function parseDdl(text: string): DbSchema {
  const reader = new Reader();
  const statements = splitStatements(text);
  for (const raw of statements) {
    const statement = raw.replace(/\s+/g, ' ').trim();
    if (
      /^create\s+(?:(?:global|local)\s+)?(?:(?:temporary|temp|unlogged)\s+)?table\s/i.test(
        statement,
      ) &&
      !/\bas\s+select\b/i.test(statement)
    )
      reader.create(statement);
    else if (/^alter\s+table\s/i.test(statement)) reader.alter(statement);
    else if (/^drop\s+table\s/i.test(statement)) reader.drop(statement);
    else if (/^comment\s+on\s+(table|column)\s/i.test(statement)) reader.comment(statement);
    else reader.skipped += 1;
  }
  const tables = [...reader.tables.values()].sort((a, b) => a.key.localeCompare(b.key));
  return {
    tables,
    statements: statements.length,
    skipped: reader.skipped,
    problems: reader.problems,
  };
}
