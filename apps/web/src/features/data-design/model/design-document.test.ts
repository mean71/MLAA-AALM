import { describe, expect, it } from 'vitest';

import { buildDocument, CHAPTERS, toMarkdown, type Source } from './design-document';

const source = {
  projectName: '보기 프로젝트',
  orgName: '보기 조직',
  tables: [
    {
      id: 't1',
      no: 'TBL-1',
      title: '계정',
      version: 1,
      state: '초안',
      field_values: { 'tbl.lname': '계정', 'tbl.pname': 'account', 'tbl.view': '둘 다' },
    },
  ],
  columns: [
    {
      id: 'c1',
      no: 'COL-1',
      title: '계정 ID',
      version: 1,
      state: '초안',
      field_values: {
        'col.table': 't1',
        'col.order': 1,
        'col.lname': '계정 ID',
        'col.pname': 'id',
        'col.notnull': true,
        'col.view': '둘 다',
      },
    },
  ],
  relations: [],
  constraints: [
    {
      id: 'k1',
      no: 'TCN-1',
      title: 'pk_account',
      version: 1,
      state: '초안',
      field_values: {
        'tcn.table': 't1',
        'tcn.kind': '기본 키',
        tcnc_lines: [{ 'tcc.col': 'c1' }],
      },
    },
  ],
  indexes: [],
  stores: [],
} as unknown as Source;

const all = new Set(CHAPTERS.map((chapter) => chapter.id));

describe('데이터베이스 설계서', () => {
  it('켠 장만 1부터 번호를 매긴다', () => {
    const document = buildDocument(source, {
      include: new Set(['cover', 'entity', 'column']),
      store: '',
      area: '',
    });
    expect(document.chapters.map((c) => `${c.number} ${c.id}`)).toEqual(['1 entity', '2 column']);
  });

  it('키는 PK01로, Not Null은 지침 표기(N)로 적고 빈 장은 「없음」이다', () => {
    const document = buildDocument(source, { include: all, store: '', area: '' });
    const columns = document.chapters.find((c) => c.id === 'column')!.blocks[0];
    expect(columns).toMatchObject({
      rows: [['account · 계정'], expect.arrayContaining(['계정 ID', 'id', 'N', 'PK01'])],
    });
    expect(document.chapters.find((c) => c.id === 'relation')!.blocks).toEqual([{ kind: 'none' }]);
  });

  it('Markdown은 같은 장 차례를 쓰고 작성 기준으로 끝난다', () => {
    const text = toMarkdown(buildDocument(source, { include: all, store: '', area: '' }), true);
    expect(text).toContain('## 4. 엔터티 정의서');
    expect(text).toContain('## 9. 컬럼 정의서');
    expect(text.indexOf('## 작성 기준')).toBeGreaterThan(text.indexOf('## 11. 인덱스 정의서'));
  });
});
