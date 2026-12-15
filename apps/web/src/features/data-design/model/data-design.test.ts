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
  foreignKeyFinder,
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
    const graph = erdGraph(tables, relations, ['계정'], { physical: false });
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
    expect(graph.boxes[1].sub).toBe('← a');
  });

  it('끝 모양 — 부모 하나 · 1:N 여럿 · 비식별 점선, 자기 참조는 부모 = 자식', () => {
    const graph = erdGraph(tables, relations, ['계정'], { physical: false });
    expect(graph.lines[0].marks).toEqual({ start: 'one', end: 'many', dashed: true });
    expect(graph.lines[1].from).toBe(graph.lines[1].to);
  });

  it('물리 이름이 비면 논리 이름에 표지', () => {
    expect(tableName(tables[0], true)).toBe('account');
    expect(tableName(tables[2], true)).toBe('c (물리 이름 미정)');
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
    expect(columnDetail(columns, '키', false).get('c')).toBe('FK 칸1, 칸2 외 1');
    expect(columnDetail(columns, '전체', false).get('c')).toBe('컬럼 3');
  });
});

describe('색인 · 제약의 컬럼 글', () => {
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

  it('자식 테이블의 컬럼 가운데 부모 테이블의 컬럼을 가리키는 것만 컬럼 순서대로 낸다', () => {
    const columns = [
      column('p1', 'parent', 1),
      column('p2', 'parent', 2),
      column('o1', 'other', 1),
      column('c3', 'child', 3, 'p2', 'parent_code'),
      column('c1', 'child', 1, 'p1', 'parent_id'),
      column('c2', 'child', 2, 'o1'),
      column('c4', 'child', 4),
    ];
    const find = foreignKeyFinder(columns);
    const keys = find(relation('r', 'parent', 'child'));
    expect(keys.map((key) => key.id)).toEqual(['c1', 'c3']);
    expect(keys.map((key) => columnName(key, true))).toEqual(['parent_id', 'parent_code']);
    expect(find(relation('r2', 'other', 'child')).map((key) => key.id)).toEqual(['c2']);
    // 가리키는 컬럼이 없는 관계 · 자식 쪽 컬럼을 읽지 않은 관계는 빈 목록
    expect(find(relation('r3', 'child', 'parent'))).toEqual([]);
  });

  it('물리로 보아도 물리 이름이 비면 논리 이름', () => {
    expect(columnName(column('x', 't', 1), true)).toBe('칸x');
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
