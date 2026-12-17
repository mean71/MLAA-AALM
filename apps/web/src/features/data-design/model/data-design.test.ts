import { describe, expect, it } from 'vitest';

import {
  columnDetail,
  erdGraph,
  levelOf,
  nextStep,
  relationFrom,
  steps,
  storeBands,
  storeSummary,
  subjectMap,
  tableName,
  tabPath,
  type ColumnRecord,
  type RelationRecord,
  type TableRecord,
  columnList,
  columnName,
  pairFinder,
  boxRows,
  BIG_SUBJECT,
  columnRows,
  columnSides,
  nameModeOf,
  openingLevel,
  subjectTodo,
  toggleNameMode,
} from './data-design';

const table = (id: string, subject: string, state = '초안'): TableRecord => ({
  id,
  no: 'TBL-' + id,
  title: id,
  version: 1,
  state,
  field_values: {
    'tbl.lname': id,
    'tbl.type': '기본',
    'tbl.view': '둘 다',
    'tbl.subject': subject,
  },
});
const relation = (id: string, parent: string, child: string): RelationRecord => ({
  id,
  no: 'TRL-' + id,
  version: 1,
  state: '초안',
  field_values: {
    'trl.parent': parent,
    'trl.child': child,
    'trl.card': '1:N',
    'trl.optional': false,
    'trl.ident': false,
    'trl.deferrable': '지연 불가',
  },
});

describe('주제 영역 지도', () => {
  it('영역마다 테이블 수 · 영역 안 관계 · 건너는 관계와 영역 사이 관계 수를 센다', () => {
    const tables = [
      table('a', '계정'),
      table('b', '계정', '승인'),
      table('c', '기록'),
      table('d', ''),
    ];
    const relations = [
      relation('1', 'a', 'b'),
      relation('2', 'a', 'c'),
      relation('3', 'b', 'c'),
      relation('4', 'x', 'c'),
    ];
    const { subjects, links } = subjectMap(tables, relations);
    expect(subjects.map((s) => [s.name, s.tables, s.inner, s.cross])).toEqual([
      ['계정', 2, 1, 2],
      ['기록', 1, 0, 2],
      ['주제 영역 미정', 1, 0, 0],
    ]);
    expect(subjects[0].states).toEqual({ 초안: 1, 승인: 1 });
    expect(links).toEqual([{ from: '계정', to: '기록', count: 2 }]);
  });
});

describe('단계와 다음 할 일', () => {
  it('걸린 수가 있는 첫 단계가 다음 할 일이고, 모두 0이면 없다', () => {
    const counts = {
      tables: 3,
      columns: 10,
      relations: 2,
      rules: 4,
      tableGaps: { '개인정보인데 암호화하지 않은 컬럼': 2 },
      ruleGaps: { '강제 위치 없음': 0 },
      approved: 0,
    };
    const list = steps(counts);
    expect(nextStep(list)?.id).toBe('pii');
    expect(nextStep(list)?.to).toEqual({
      tab: 'tables',
      params: { only: '개인정보인데 암호화하지 않은 컬럼' },
    });
    // 탭 줄에 없는 무결성을 가리키는 단계는 단계 표에 없다
    expect(list.map((step) => step.id)).not.toContain('integrity');
    const done = steps({ ...counts, tableGaps: {}, approved: 3 });
    expect(nextStep(done)).toBeUndefined();
  });
});

describe('주소와 관계의 방향', () => {
  it('현황은 탭 질의 없이, 나머지는 탭과 조건을 질의로 싣는다', () => {
    expect(tabPath('/projects/p', 'overview')).toBe('/projects/p/design/data');
    expect(tabPath('/projects/p', 'tables', { subject: '계정', state: '' })).toBe(
      '/projects/p/design/data?tab=tables&subject=%EA%B3%84%EC%A0%95',
    );
  });
  it('이 테이블이 부모면 자식이 상대이고, 자기 참조는 따로 적는다', () => {
    expect(relationFrom(relation('1', 'a', 'b'), 'a')).toEqual({
      other: 'b',
      role: '부모 — 이 테이블을 가리키는 자식',
    });
    expect(relationFrom(relation('1', 'a', 'b'), 'b').other).toBe('a');
    expect(relationFrom(relation('2', 'a', 'a'), 'a').role).toBe('자기 참조');
  });
});

describe('ERD 표기', () => {
  const tables = [
    {
      ...table('a', '계정'),
      field_values: { ...table('a', '계정').field_values!, 'tbl.pname': 'account' },
    },
    {
      ...table('b', '계정'),
      field_values: { ...table('b', '계정').field_values!, 'tbl.super': 'a' },
    },
    table('c', '기록'),
    table('d', '기록'),
  ];
  const relations = [relation('1', 'a', 'c'), relation('2', 'c', 'd'), relation('3', 'a', 'a')];

  it('연 영역의 테이블과 관계로 이어진 이웃만 — 이웃끼리 관계는 넣지 않는다', () => {
    const graph = erdGraph(tables, relations, ['계정'], { mode: '논리' });
    expect(graph.boxes.map((box) => [box.id, box.tone])).toEqual([
      ['a', 'plain'],
      ['b', 'plain'],
      ['c', 'external'],
    ]);
    expect(graph.lines.map((line) => [line.id, line.number])).toEqual([
      ['1', 1],
      ['3', 2],
    ]);
    expect(graph.bands.map((band) => band.label)).toEqual(['계정', '기록 (이웃)']);
    expect(graph.boxes[1].sub).toBe('← 상위 유형 a');
  });

  it('끝 모양 — 부모 하나 · 1:N 여럿 · 비식별 점선, 자기 참조는 부모 = 자식', () => {
    const graph = erdGraph(tables, relations, ['계정'], { mode: '논리' });
    expect(graph.lines[0].marks).toEqual({ start: 'one', end: 'many', dashed: true });
    expect(graph.lines[1].from).toBe(graph.lines[1].to);
  });

  it('[0048 5-13] 물리 이름이 비면 논리 이름으로 채우지 않고 빈 글 · 상자에는 「물리 이름 미정」 표지', () => {
    expect(tableName(tables[0], '물리')).toBe('account');
    expect(tableName(tables[2], '물리')).toBe('');
    expect(tableName(tables[0], '둘다')).toBe('a ‖ account');
    expect(tableName(tables[2], '둘다')).toBe('c');
    const graph = erdGraph(tables, relations, ['계정'], { mode: '물리' });
    expect(graph.boxes.map((box) => [box.label, box.mark])).toEqual([
      ['account', undefined],
      ['TBL-b', '물리 이름 미정'],
      ['TBL-c', '물리 이름 미정'],
    ]);
  });

  it('[0048 5-13] 「물리만」 테이블은 논리 모델에서, 「논리만」 테이블은 물리 모델에서 빠지고 둘 다면 모두', () => {
    const viewed = (id: string, view: '둘 다' | '논리만' | '물리만'): TableRecord => ({
      ...table(id, '계정'),
      field_values: { ...table(id, '계정').field_values!, 'tbl.view': view },
    });
    const list = [viewed('p', '물리만'), viewed('l', '논리만'), viewed('b', '둘 다')];
    const ids = (mode: '논리' | '물리' | '둘다') =>
      erdGraph(list, [], ['계정'], { mode }).boxes.map((box) => box.id);
    expect(ids('논리')).toEqual(['b', 'l']);
    expect(ids('물리')).toEqual(['b', 'p']);
    expect(ids('둘다')).toEqual(['b', 'l', 'p']);
  });

  it('보기 단계는 넷 밖이면 영역 · 컬럼 글은 키 = 외래 키 이름 · 전체 = 수', () => {
    expect(levelOf('엉뚱')).toBe('영역');
    const column = (id: string, owner: string): ColumnRecord => ({
      id,
      no: 'COL-' + id,
      title: '칸' + id,
      version: 1,
      state: '초안',
      field_values: {
        'col.table': owner,
        'col.order': 1,
        'col.lname': '칸' + id,
        'col.notnull': true,
        'col.pii': false,
        'col.enc': false,
        'col.view': '둘 다',
      } as ColumnRecord['field_values'],
    });
    const columns = ['1', '2', '3'].map((id) => column(id, 'c'));
    // 키 역할이 없는 컬럼은 키 줄에 오르지 않는다
    expect(columnDetail(columns, '키', '논리').has('c')).toBe(false);
    // 서버가 준 차례(기본 키 먼저)와 역할을 그대로 쓴다
    const keyed = [
      { ...column('2', 'c'), key_role: 'PK' },
      { ...column('3', 'c'), key_role: 'PK+FK' },
      { ...column('1', 'c'), key_role: 'FK' },
    ];
    expect(columnDetail(keyed, '키', '논리').get('c')).toBe('PK 칸2 · PK+FK 칸3 외 1');
    expect(
      boxRows(keyed, '키')
        .get('c')
        ?.map((row) => `${row.key} ${row.logical}`),
    ).toEqual(['PK 칸2', 'PK+FK 칸3', 'FK 칸1']);
    expect(columnDetail(columns, '전체', '논리').get('c')).toBe('컬럼 3');
  });
});

describe('인덱스 · 제약의 컬럼 글', () => {
  it('고른 순서대로 번호를 붙이고, 목록에 없는 컬럼은 휴지통의 것으로 적는다', () => {
    const columns = [
      { id: 'a', no: 'COL-0001', version: 1, state: '초안', field_values: { 'col.lname': '주문' } },
      { id: 'b', no: 'COL-0002', version: 1, state: '초안', field_values: { 'col.pname': 'at' } },
    ];
    expect(columnList(['b', 'a', 'x'], columns as never)).toBe(
      '1. at · 2. 주문 · 3. 휴지통의 컬럼',
    );
  });
});

describe('관계의 FK 컬럼', () => {
  const column = (
    id: string,
    owner: string,
    order: number,
    fk?: string,
    pname?: string,
  ): ColumnRecord => ({
    id,
    no: 'COL-' + id,
    title: '칸' + id,
    version: 1,
    state: '초안',
    field_values: {
      'col.table': owner,
      'col.order': order,
      'col.lname': '칸' + id,
      ...(fk ? { 'col.fk': fk } : {}),
      ...(pname ? { 'col.pname': pname } : {}),
      'col.notnull': true,
      'col.pii': false,
      'col.enc': false,
      'col.view': '둘 다',
    } as ColumnRecord['field_values'],
  });

  it('서버가 준 컬럼 짝의 자식 쪽 컬럼을 차례대로 — 계산한 짝은 표지, 짝이 없으면 빈 목록', () => {
    const columns = [
      column('p1', 'parent', 1),
      column('c3', 'child', 3, 'p1', 'parent_code'),
      column('c1', 'child', 1, 'p1', 'parent_id'),
    ];
    const find = pairFinder(columns);
    const stored = {
      ...relation('r', 'parent', 'child'),
      column_pairs: [
        { order: 1, parent_column: 'p1', child_column: 'c3' },
        { order: 0, parent_column: 'p1', child_column: 'c1' },
      ],
      pair_source: '기록',
    };
    expect(find(stored).children.map((key) => key.id)).toEqual(['c1', 'c3']);
    expect(find(stored).computed).toBe(false);
    expect(find(stored).children.map((key) => columnName(key, '물리'))).toEqual([
      'parent_id',
      'parent_code',
    ]);
    const computed = {
      ...relation('r2', 'parent', 'child'),
      column_pairs: [{ order: 0, parent_column: 'p1', child_column: 'c1' }],
      pair_source: '계산',
    };
    expect(find(computed).computed).toBe(true);
    // 짝이 없는 관계 · 짝을 받지 않은 관계는 빈 목록(참조 컬럼으로 짐작해 채우지 않음)
    expect(find({ ...relation('r3', 'child', 'parent'), column_pairs: [] }).children).toEqual([]);
    expect(find(relation('r4', 'child', 'parent')).children).toEqual([]);
  });

  it('[0048 5-13] 물리 모델에서 물리 이름이 비면 빈 글(논리 이름으로 채우지 않음) · 둘 다면 「논리 ‖ 물리」', () => {
    expect(columnName(column('x', 't', 1), '물리')).toBe('');
    expect(columnName(column('x', 't', 1, undefined, 'x_id'), '둘다')).toBe('칸x ‖ x_id');
    expect(columnName(column('x', 't', 1), '둘다')).toBe('칸x ‖ —');
  });
});

describe('[0048 5-1] 저장 위치마다 담는 테이블 수', () => {
  const table = (id: string, store?: string): TableRecord => ({
    id,
    no: id,
    title: id,
    version: 1,
    state: '초안',
    field_values: {
      'tbl.lname': id,
      'tbl.type': '기본',
      'tbl.view': '둘 다',
      ...(store ? { 'tbl.store': store } : {}),
    },
  });
  const names: Record<string, string> = { main: '주 DB', log: '로그 DB' };
  const nameOf = (id: string) => names[id] ?? id;

  it('저장 위치가 하나도 없으면 띠가 없고 모두 미정으로 센다', () => {
    const stores = storeBands([table('a'), table('b')]);
    expect(stores).toEqual({ bands: [], none: 2 });
    expect(storeSummary(stores, nameOf)).toBe('저장 위치 미정');
  });

  it('저장 위치가 있는 테이블과 없는 테이블이 섞이면 저장 위치마다 세고 빈 것은 끝에 미정으로 센다', () => {
    const stores = storeBands([
      table('a', 'log'),
      table('b', 'main'),
      table('c', 'main'),
      table('d'),
    ]);
    expect(stores).toEqual({
      bands: [
        { storeId: 'main', count: 2 },
        { storeId: 'log', count: 1 },
      ],
      none: 1,
    });
    expect(storeSummary(stores, nameOf)).toBe('저장 위치 주 DB 2 · 로그 DB 1 · 미정 1');
  });

  it('모든 테이블에 저장 위치가 있으면 미정을 적지 않는다', () => {
    const stores = storeBands([table('a', 'main'), table('b', 'main')]);
    expect(stores.none).toBe(0);
    expect(storeSummary(stores, nameOf)).toBe('저장 위치 주 DB 2');
  });
});

describe('[0048 5-13] 데이터 모델 — 논리 모델 · 물리 모델을 따로 켜고 끔', () => {
  it('옛 주소(빈 값 · 물리)와 새 값(둘다)을 읽고, 엉뚱한 값은 논리', () => {
    expect(nameModeOf(null)).toBe('논리');
    expect(nameModeOf('')).toBe('논리');
    expect(nameModeOf('물리')).toBe('물리');
    expect(nameModeOf('둘다')).toBe('둘다');
    expect(nameModeOf('엉뚱')).toBe('논리');
  });
  it('켜고 끄면 셋을 오가고, 켜진 것이 하나뿐이면 끌 수 없다', () => {
    expect(toggleNameMode('논리', '물리')).toBe('둘다');
    expect(toggleNameMode('둘다', '논리')).toBe('물리');
    expect(toggleNameMode('둘다', '물리')).toBe('논리');
    expect(toggleNameMode('물리', '논리')).toBe('둘다');
    expect(toggleNameMode('논리', '논리')).toBe('논리');
    expect(toggleNameMode('물리', '물리')).toBe('물리');
  });
});

describe('[0048 5-13] 둘 다일 때 상자 줄 다섯 칸', () => {
  const column = (
    id: string,
    order: number,
    values: Partial<NonNullable<ColumnRecord['field_values']>>,
  ): ColumnRecord => ({
    id,
    no: 'COL-' + id,
    title: '칸' + id,
    version: 1,
    state: '초안',
    field_values: {
      'col.table': 't',
      'col.order': order,
      'col.lname': '칸' + id,
      'col.notnull': true,
      'col.pii': false,
      'col.enc': false,
      'col.view': '둘 다',
      ...values,
    } as ColumnRecord['field_values'],
  });
  const columns = [
    column('2', 2, { 'col.view': '논리만', 'col.ldomain': '이름', 'col.pname': 'x' }),
    column('1', 1, {
      'col.fk': 'p1',
      'col.ldomain': '식별자',
      'col.pname': 'parent_id',
      'col.ptype': 'uuid',
    }),
    column('3', 3, { 'col.view': '물리만', 'col.pname': 'row_ver', 'col.ptype': 'integer' }),
  ];
  it('줄마다 키 표시 · 논리 이름 · 도메인 ‖ 물리 컬럼 · 타입, 컬럼 순서대로 — 논리만은 물리 쪽, 물리만은 논리 쪽이 「—」', () => {
    expect(boxRows(columns, '전체').get('t')).toEqual([
      { key: 'FK', logical: '칸1', domain: '식별자', physical: 'parent_id', type: 'uuid' },
      { key: '', logical: '칸2', domain: '이름', physical: '—', type: '—' },
      { key: '', logical: '—', domain: '—', physical: 'row_ver', type: 'integer' },
    ]);
  });
  it('키 수준은 키 표시가 있는 줄만', () => {
    expect(
      boxRows(columns, '키')
        .get('t')
        ?.map((row) => row.logical),
    ).toEqual(['칸1']);
  });
  it('[0048 5-1] 테이블 정의서 「컬럼」 대상 — 논리 모델에서 물리만 · 물리 모델에서 논리만이 빠지고 둘 다면 모두', () => {
    const tables: TableRecord[] = [table('t', '계정')];
    const ids = (mode: '논리' | '물리' | '둘다') =>
      columnRows(columns, tables, { keyword: '', subject: '', mode }).map((row) => row.column.id);
    expect(ids('논리')).toEqual(['1', '2']);
    expect(ids('물리')).toEqual(['1', '3']);
    expect(ids('둘다')).toEqual(['1', '2', '3']);
    expect(columnSides(columns[2]).logical).toBe('—');
    expect(
      columnRows(columns, tables, { keyword: 'parent', subject: '', mode: '둘다' }).map(
        (row) => row.column.id,
      ),
    ).toEqual(['1']);
    expect(
      columnRows(columns, tables, { keyword: '', subject: '다른 영역', mode: '둘다' }),
    ).toEqual([]);
  });
});

describe('[0048 7-8] 분류를 드러냄 — 주제 영역 미정 · 큰 주제 영역', () => {
  const many = (subject: string, count: number) =>
    Array.from({ length: count }, (_, index) => table(subject + index, subject));
  it('주제 영역이 빈 테이블 수 — 없으면 0', () => {
    expect(subjectTodo([...many('', 2), ...many('계정', 3)]).noSubject).toBe(2);
    expect(subjectTodo(many('계정', 3)).noSubject).toBe(0);
  });
  it('테이블이 기준(15)보다 많은 영역만 — 16 · 15 · 3이면 하나', () => {
    expect(BIG_SUBJECT).toBe(15);
    const todo = subjectTodo([...many('주문', 16), ...many('계정', 15), ...many('코드', 3)]);
    expect(todo.big).toEqual([{ name: '주문', tables: 16 }]);
  });
  it('연 영역의 테이블 합이 기준을 넘으면 처음 표시 수준이 키에서 이름만으로 한 칸 낮다', () => {
    const tables = [...many('주문', 16), ...many('계정', 15)];
    expect(openingLevel(tables, ['계정'])).toBe('키');
    expect(openingLevel(tables, ['주문'])).toBe('이름만');
  });
});
