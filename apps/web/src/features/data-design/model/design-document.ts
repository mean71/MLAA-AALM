/**
 * 「데이터베이스 설계서」 — 지금 기록에서 문서 한 부를 만든다(저장하지 않는다). 화면 · 인쇄 · Markdown이 같은 결과를 읽어 장 차례와 열이 어긋나지 않는다.
 * 장 차례 · 열은 「공공기관의 데이터베이스 표준화 지침」 별표 2의 산출물을 따르고 앞에 개념 ERD, 뒤에 인덱스 정의서를 더한다(요구 0048).
 * 이 시스템이 기록하지 않는 항목은 열을 두지 않고, 값이 없으면 「—」.
 */
import {
  columnDetail,
  erdGraph,
  subjectMap,
  subjectOf,
  type ColumnRecord,
  type ConstraintRecord,
  type ErdBox,
  type ErdLine,
  type IndexRecord,
  type RelationRecord,
  type TableRecord,
} from './data-design';

export const CHAPTERS = [
  { id: 'cover', label: '표지 · 개정 이력 · 목차', on: true },
  { id: 'db', label: '데이터베이스 정의서', on: true },
  { id: 'concept', label: '개념 ERD', on: true },
  { id: 'logical', label: '논리 ERD', on: true },
  { id: 'entity', label: '엔터티 정의서', on: true },
  { id: 'attribute', label: '속성 정의서', on: true },
  { id: 'relation', label: '관계 정의서', on: true },
  { id: 'physical', label: '물리 ERD', on: true },
  { id: 'table', label: '테이블 정의서', on: true },
  { id: 'column', label: '컬럼 정의서', on: true },
  { id: 'constraint', label: '제약 정의서', on: true },
  { id: 'index', label: '인덱스 정의서', on: true },
] as const;
export type ChapterId = (typeof CHAPTERS)[number]['id'];

export const BASIS =
  '공공기관의 데이터베이스 표준화 지침 별표 2의 항목 가운데 이 시스템이 기록하지 않는 항목은 싣지 않았다';

const GUIDE = '지침 별표 2';
const PRACTICE = '실무 관행(추정)';

/** 장마다의 근거 양식 — 지어낸 양식이 아님을 장 제목 옆에 보인다 */
const BASES: Record<Exclude<ChapterId, 'cover'>, string> = {
  db: `${GUIDE} 「데이터베이스 정의서」`,
  concept: PRACTICE,
  logical: `${GUIDE} 「논리데이터모델 다이어그램」`,
  entity: `${GUIDE} 「엔터티정의서」`,
  attribute: `${GUIDE} 「애트리뷰트(속성)정의서」`,
  relation: PRACTICE,
  physical: `${GUIDE} 「물리데이터모델 다이어그램」`,
  table: `${GUIDE} 「테이블정의서」`,
  column: `${GUIDE} 「컬럼정의서」`,
  constraint: PRACTICE,
  index: PRACTICE,
};

export interface Figure {
  name: string;
  boxes: ErdBox[];
  lines: ErdLine[];
  bands: { id: string; label: string }[];
  /** 개념 ERD는 관계 끝 모양이 없다 */
  plain?: boolean;
}

/** 표의 줄 — 칸이 하나뿐인 줄은 묶음 머리(테이블 이름) */
export type Block =
  | { kind: 'table'; label: string; head: string[]; rows: string[][] }
  | { kind: 'figure'; figure: Figure }
  | { kind: 'none' };

export interface Chapter {
  id: ChapterId;
  /** 켠 장만 1부터 */
  number: number;
  title: string;
  /** 근거 양식 */
  basis: string;
  blocks: Block[];
}

export interface StoreInfo {
  id: string;
  name: string;
  description: string;
  tech: string;
  phase: string;
}

export interface Source {
  projectName: string;
  orgName: string;
  tables: readonly TableRecord[];
  columns: readonly ColumnRecord[];
  relations: readonly RelationRecord[];
  constraints: readonly ConstraintRecord[];
  indexes: readonly IndexRecord[];
  stores: readonly StoreInfo[];
}

export interface Options {
  include: ReadonlySet<ChapterId>;
  /** 저장 위치 ID — 비면 전부 */
  store: string;
  /** 주제 영역 — 비면 전부 */
  area: string;
}

export interface DesignDocument {
  cover: { pairs: [string, string][] };
  chapters: Chapter[];
}

const dash = (value: unknown) =>
  value === undefined || value === null || value === '' ? '—' : String(value);

const logical = (table: TableRecord) =>
  table.field_values?.['tbl.lname'] ?? table.title ?? table.no;
const physical = (table: TableRecord) => table.field_values?.['tbl.pname'] || '—';
const attribute = (column: ColumnRecord) =>
  column.field_values?.['col.lname'] ?? column.title ?? column.no;
const columnName = (column: ColumnRecord) => column.field_values?.['col.pname'] || '—';
/** 컬럼을 이어 적는 칸 — 물리 이름이 비면 논리 이름에 「물리 이름 미정」 */
const columnRef = (column: ColumnRecord) =>
  column.field_values?.['col.pname'] || `${attribute(column)} (물리 이름 미정)`;

const order = (column: ColumnRecord) => column.field_values?.['col.order'] ?? 0;
const byNo = (a: { no: string }, b: { no: string }) =>
  a.no.localeCompare(b.no, 'en', { numeric: true });

const two = (n: number) => String(n).padStart(2, '0');

const lineIds = <K extends string>(lines: readonly Record<K, string>[] | undefined, key: K) =>
  (lines ?? []).map((line) => line[key]);

function tableBlock(label: string, head: string[], rows: string[][]): Block {
  return rows.length ? { kind: 'table', label, head, rows } : { kind: 'none' };
}

export function buildDocument(source: Source, options: Options): DesignDocument {
  const tables = source.tables
    .filter(
      (table) =>
        (!options.store || table.field_values?.['tbl.store'] === options.store) &&
        (!options.area || subjectOf(table) === options.area),
    )
    .sort(
      (a, b) =>
        subjectOf(a).localeCompare(subjectOf(b), 'ko') ||
        logical(a).localeCompare(logical(b), 'ko'),
    );
  const inScope = new Set(tables.map((table) => table.id));
  const tableById = new Map(source.tables.map((table) => [table.id, table]));
  const columnById = new Map(source.columns.map((column) => [column.id, column]));
  const columnsOf = new Map<string, ColumnRecord[]>();
  for (const column of source.columns) {
    const id = column.field_values?.['col.table'] ?? '';
    columnsOf.set(id, [...(columnsOf.get(id) ?? []), column]);
  }
  for (const list of columnsOf.values()) list.sort((a, b) => order(a) - order(b));
  const constraintsOf = (id: string) =>
    source.constraints.filter((item) => item.field_values?.['tcn.table'] === id).sort(byNo);
  const indexesOf = (id: string) =>
    source.indexes.filter((item) => item.field_values?.['idx.table'] === id).sort(byNo);
  const relations = source.relations
    .filter(
      (relation) =>
        inScope.has(relation.field_values?.['trl.parent'] ?? '') ||
        inScope.has(relation.field_values?.['trl.child'] ?? ''),
    )
    .sort(byNo);

  /** 컬럼 ID → 「PK01」 · 「AK_1-01」 */
  const keys = new Map<string, { pk: string[]; ak: string[] }>();
  const mark = (id: string) => {
    let found = keys.get(id);
    if (!found) keys.set(id, (found = { pk: [], ak: [] }));
    return found;
  };
  for (const table of source.tables) {
    let unique = 0;
    for (const item of constraintsOf(table.id)) {
      const ids = lineIds(item.field_values?.tcnc_lines, 'tcc.col');
      if (item.field_values?.['tcn.kind'] === '기본 키') {
        ids.forEach((id, i) => mark(id).pk.push('PK' + two(i + 1)));
      } else if (item.field_values?.['tcn.kind'] === '유일 키') {
        unique += 1;
        ids.forEach((id, i) => mark(id).ak.push(`AK_${unique}-${two(i + 1)}`));
      }
    }
  }
  const names = (ids: readonly string[], name: (column: ColumnRecord) => string, glue = ', ') =>
    ids
      .map((id) => {
        const column = columnById.get(id);
        return column ? name(column) : '휴지통의 컬럼';
      })
      .join(glue);

  const logicalTables = tables.filter((table) => table.field_values?.['tbl.view'] !== '물리만');
  const physicalTables = tables.filter((table) => table.field_values?.['tbl.view'] !== '논리만');
  const logicalColumns = (id: string) =>
    (columnsOf.get(id) ?? []).filter((column) => column.field_values?.['col.view'] !== '물리만');
  const physicalColumns = (id: string) =>
    (columnsOf.get(id) ?? []).filter((column) => column.field_values?.['col.view'] !== '논리만');
  const stores = source.stores.filter((store) => !options.store || store.id === options.store);
  const storeName = (id: string) => source.stores.find((store) => store.id === id)?.name ?? '—';
  const areas = subjectMap(tables, relations).subjects.map((subject) => subject.name);

  const figures = (usePhysical: boolean): Block[] => {
    const shown = usePhysical ? physicalTables : logicalTables;
    const detail = columnDetail(
      shown.flatMap((table) =>
        usePhysical ? physicalColumns(table.id) : logicalColumns(table.id),
      ),
      '키',
      usePhysical ? '물리' : '논리',
    );
    const drawn = subjectMap(shown, relations).subjects.map((subject): Block => {
      const graph = erdGraph(source.tables, source.relations, [subject.name], {
        mode: usePhysical ? '물리' : '논리',
        detail,
      });
      return { kind: 'figure', figure: { name: subject.name, ...graph } };
    });
    return drawn.length ? drawn : [{ kind: 'none' }];
  };

  const concept = (): Block[] => {
    const map = subjectMap(tables, relations);
    if (!map.subjects.length) return [{ kind: 'none' }];
    const boxes: ErdBox[] = map.subjects.map((subject) => ({
      id: subject.name,
      key: subject.name,
      label: subject.name,
      kind: '주제 영역',
      sub: `테이블 ${subject.tables}`,
      band: 'area',
      tone: 'plain',
    }));
    const lines = map.links.map((link, i) => ({
      id: link.from + '>' + link.to,
      from: link.from,
      to: link.to,
      number: i + 1,
      label: `관계 ${link.count}`,
    })) as unknown as ErdLine[];
    return [
      {
        kind: 'figure',
        figure: {
          name: '주제 영역',
          boxes,
          lines,
          bands: [{ id: 'area', label: '주제 영역' }],
          plain: true,
        },
      },
      tableBlock(
        '영역 사이 관계',
        ['번호', '부모 영역', '자식 영역', '관계 수'],
        map.links.map((link, i) => [String(i + 1), link.from, link.to, String(link.count)]),
      ),
    ];
  };

  const relationOf = (child: string, parent: string) =>
    source.relations.find(
      (relation) =>
        relation.field_values?.['trl.child'] === child &&
        relation.field_values?.['trl.parent'] === parent,
    );
  /** FK 컬럼 — 참조 컬럼과 그 테이블까지 */
  const references = (table: TableRecord) =>
    physicalColumns(table.id).flatMap((column) => {
      const target = columnById.get(column.field_values?.['col.fk'] ?? '');
      const parent = tableById.get(target?.field_values?.['col.table'] ?? '');
      return target && parent ? [{ column, target, parent }] : [];
    });
  const grouped = (rowsOf: (table: TableRecord) => string[][]) =>
    physicalTables.flatMap((table) => {
      const rows = rowsOf(table);
      return rows.length ? [[`${physical(table)} · ${logical(table)}`], ...rows] : [];
    });

  const columnRows = (table: TableRecord) =>
    physicalColumns(table.id).map((column, i) => {
      const v = column.field_values;
      const reference = references(table).find((item) => item.column.id === column.id);
      const rules = [
        v?.['col.default'] ? '기본값 ' + v['col.default'] : '',
        v?.['col.range'] ?? '',
      ].filter(Boolean);
      return [
        String(i + 1),
        attribute(column),
        columnName(column),
        dash(v?.['col.ptype']),
        dash(v?.['col.len']),
        v?.['col.notnull'] ? 'N' : 'Y',
        dash(keys.get(column.id)?.pk.join(', ')),
        dash(keys.get(column.id)?.ak.join(', ')),
        reference ? `${physical(reference.parent)}.${columnName(reference.target)}` : '—',
        dash(rules.join(' · ')),
        v?.['col.pii'] ? 'Y' : 'N',
        v?.['col.enc'] ? 'Y' : 'N',
        v?.['col.view'] === '물리만' ? '—' : attribute(column),
        dash(column.description),
      ];
    });

  const constraintRows = physicalTables.flatMap((table) => [
    ...constraintsOf(table.id).map((item) => {
      const kind = item.field_values?.['tcn.kind'];
      return [
        physical(table),
        kind === '기본 키' ? 'PK' : kind === '유일 키' ? 'AK' : dash(kind),
        dash(item.field_values?.['tcn.pname'] || item.title),
        dash(names(lineIds(item.field_values?.tcnc_lines, 'tcc.col'), columnRef)),
        dash(item.field_values?.['tcn.expr']),
        '—',
        '—',
      ];
    }),
    ...references(table).map(({ column, target, parent }) => {
      const relation = relationOf(table.id, parent.id);
      return [
        physical(table),
        'FK',
        dash(relation?.title),
        columnRef(column),
        '—',
        `${physical(parent)}.${columnName(target)}`,
        dash(relation?.field_values?.['trl.on_delete']),
      ];
    }),
  ]);

  const body: Record<Exclude<ChapterId, 'cover'>, () => Block[]> = {
    db: () => [
      tableBlock(
        '데이터베이스 정의서',
        [
          '기관명',
          '부서명',
          '한글 DB명',
          '영문 DB명',
          'DB 설명',
          'DBMS 정보',
          '현행 / 목표',
          '테이블 수',
        ],
        stores.map((store) => [
          dash(source.orgName),
          '—',
          store.name,
          '—',
          dash(store.description),
          dash(store.tech),
          dash(store.phase),
          String(tables.filter((table) => table.field_values?.['tbl.store'] === store.id).length),
        ]),
      ),
    ],
    concept: () => concept(),
    logical: () => figures(false),
    entity: () => [
      tableBlock(
        '엔터티 정의서',
        ['엔터티명', '엔터티 설명', '주식별자', '수퍼타입 엔터티명', '주제 영역', '유형'],
        logicalTables.map((table) => {
          const columns = logicalColumns(table.id);
          const personal = columns.some((column) => column.field_values?.['col.pii']);
          const primary = constraintsOf(table.id)
            .filter((item) => item.field_values?.['tcn.kind'] === '기본 키')
            .flatMap((item) => lineIds(item.field_values?.tcnc_lines, 'tcc.col'));
          const parent = tableById.get(table.field_values?.['tbl.super'] ?? '');
          return [
            logical(table),
            (personal ? '개인정보 포함 · ' : '') + dash(table.description),
            dash(names(primary, attribute, ' + ')),
            parent ? logical(parent) : '—',
            subjectOf(table),
            dash(table.field_values?.['tbl.type']),
          ];
        }),
      ),
    ],
    attribute: () => [
      tableBlock(
        '속성 정의서',
        [
          '엔터티명',
          '속성명',
          '필수입력여부',
          '식별자 여부',
          '참조 엔터티명',
          '참조 속성명',
          '도메인',
          '속성설명',
        ],
        logicalTables.flatMap((table) =>
          logicalColumns(table.id).map((column) => {
            const v = column.field_values;
            const target = columnById.get(v?.['col.fk'] ?? '');
            const parent = tableById.get(target?.field_values?.['col.table'] ?? '');
            const kinds = [
              keys.get(column.id)?.pk.length ? 'PK' : '',
              keys.get(column.id)?.ak.length ? 'AK' : '',
              target ? 'FK' : '',
            ].filter(Boolean);
            return [
              logical(table),
              attribute(column),
              v?.['col.notnull'] ? 'M' : '',
              dash(kinds.join(' · ')),
              parent ? logical(parent) : '—',
              target ? attribute(target) : '—',
              dash((v?.['col.ldomain'] ?? '').replace(/^DOM-/, '')),
              dash(column.description),
            ];
          }),
        ),
      ),
    ],
    relation: () => [
      tableBlock(
        '관계 정의서',
        [
          '관계 이름',
          '부모',
          '자식',
          '카디널리티',
          '선택성(자식 쪽)',
          '식별 여부',
          '외래 키 컬럼',
          '부모를 지울 때',
        ],
        relations.map((relation) => {
          const v = relation.field_values;
          const parent = tableById.get(v?.['trl.parent'] ?? '');
          const child = tableById.get(v?.['trl.child'] ?? '');
          const foreign = (columnsOf.get(child?.id ?? '') ?? []).filter(
            (column) =>
              columnById.get(column.field_values?.['col.fk'] ?? '')?.field_values?.['col.table'] ===
              parent?.id,
          );
          return [
            dash(relation.title),
            parent ? logical(parent) : '—',
            child ? logical(child) : '—',
            dash(v?.['trl.card']),
            v?.['trl.optional'] ? '선택' : '필수',
            v?.['trl.ident'] ? '식별' : '비식별',
            dash(foreign.map(columnName).join(', ')),
            dash(v?.['trl.on_delete']),
          ];
        }),
      ),
    ],
    physical: () => figures(true),
    table: () => [
      tableBlock(
        '테이블 정의서',
        [
          '영문 DB명',
          '테이블 소유자',
          '한글 테이블명',
          '영문 테이블명',
          '테이블 유형',
          '관련 엔터티명',
          '테이블 설명',
        ],
        physicalTables.map((table) => [
          storeName(table.field_values?.['tbl.store'] ?? ''),
          dash(table.field_values?.['tbl.schema']),
          logical(table),
          physical(table),
          dash(table.field_values?.['tbl.type']),
          table.field_values?.['tbl.view'] === '물리만' ? '—' : logical(table),
          dash(table.description),
        ]),
      ),
    ],
    column: () => [
      tableBlock(
        '컬럼 정의서',
        [
          '#',
          '한글 컬럼명',
          '영문 컬럼명',
          '데이터 타입',
          '길이',
          'Not Null 여부',
          'PK 정보',
          'AK 정보',
          'FK 정보',
          '제약조건',
          '개인정보',
          '암호화',
          '연관 속성명',
          '컬럼 설명',
        ],
        grouped(columnRows),
      ),
    ],
    constraint: () => [
      tableBlock(
        '제약 정의서',
        ['테이블', '종류', '제약 이름', '컬럼', '식', '참조 테이블.컬럼', '부모를 지울 때'],
        constraintRows,
      ),
    ],
    index: () => [
      tableBlock(
        '인덱스 정의서',
        ['테이블', '인덱스 이름', '컬럼(순서대로)', '유일', '둔 까닭'],
        physicalTables.flatMap((table) =>
          indexesOf(table.id).map((item) => [
            physical(table),
            dash(item.title),
            dash(names(lineIds(item.field_values?.idxc_lines, 'idc.col'), columnRef)),
            item.field_values?.['idx.unique'] ? 'Y' : 'N',
            dash(item.field_values?.['idx.purpose']),
          ]),
        ),
      ),
    ],
  };

  const chapters: Chapter[] = [];
  for (const chapter of CHAPTERS) {
    if (chapter.id === 'cover' || !options.include.has(chapter.id)) continue;
    chapters.push({
      id: chapter.id,
      number: chapters.length + 1,
      title: chapter.label,
      basis: BASES[chapter.id],
      blocks: body[chapter.id](),
    });
  }

  const scope = [
    options.store ? storeName(options.store) : '',
    options.area ? (areas[0] ?? options.area) : '',
  ].filter(Boolean);
  return {
    cover: {
      pairs: [
        ['문서 이름', '데이터베이스 설계서'],
        ['시스템명', source.projectName],
        ['범위', scope.join(' · ') || '전체'],
        ['상태', '초안'],
        ['판', '—'],
        ['작성일', '—'],
        ['작성', '—'],
        ['승인', '—'],
      ],
    },
    chapters,
  };
}

const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

/** 그림은 글 그림(mermaid)으로 */
function mermaid(figure: Figure): string {
  const alias = new Map(figure.boxes.map((box, i) => [box.id, 'e' + (i + 1)]));
  const label = (text: string) => text.replace(/["\n]/g, ' ');
  return [
    '```mermaid',
    'flowchart LR',
    ...figure.boxes.map((box) => `  ${alias.get(box.id)}["${label(box.label)}"]`),
    ...figure.lines.map(
      (line) => `  ${alias.get(line.from)} -->|${line.number}| ${alias.get(line.to)}`,
    ),
    '```',
  ].join('\n');
}

function blockText(block: Block): string {
  if (block.kind === 'none') return '없음';
  if (block.kind === 'figure') return `**${block.figure.name}**\n\n${mermaid(block.figure)}`;
  return [
    '| ' + block.head.map(cell).join(' | ') + ' |',
    '|' + block.head.map(() => '---').join('|') + '|',
    ...block.rows.map((row) => {
      // 묶음 머리 줄은 첫 칸에 굵게
      const cells = row.length === 1 ? block.head.map((_, i) => (i ? '' : `**${row[0]}**`)) : row;
      return '| ' + cells.map(cell).join(' | ') + ' |';
    }),
  ].join('\n');
}

export function toMarkdown(document: DesignDocument, withCover: boolean): string {
  const out: string[] = ['# 데이터베이스 설계서'];
  if (withCover) {
    out.push(
      blockText({
        kind: 'table',
        label: '표지',
        head: ['항목', '내용'],
        rows: document.cover.pairs.map((pair) => [...pair]),
      }),
      '## 개정 이력',
      '없음',
      '## 목차',
      document.chapters.map((chapter) => `${chapter.number}. ${chapter.title}`).join('\n'),
    );
  }
  for (const chapter of document.chapters) {
    out.push(
      `## ${chapter.number}. ${chapter.title}`,
      `근거 양식: ${chapter.basis}`,
      ...chapter.blocks.map(blockText),
    );
  }
  out.push('## 작성 기준', BASIS);
  return out.join('\n\n') + '\n';
}
