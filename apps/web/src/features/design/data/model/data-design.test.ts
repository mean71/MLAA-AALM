import { describe, expect, it } from 'vitest';

import {
  nextStep,
  relationFrom,
  steps,
  subjectMap,
  tabPath,
  type RelationRecord,
  type TableRecord,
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
