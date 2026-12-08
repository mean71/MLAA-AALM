import { describe, expect, it } from 'vitest';

import type { InterfaceField, InterfaceItem } from '../../../../shared/api/generated/types.gen';
import { filterCount, groupByTag, readQuery, sourceText, splitFields } from './interfaces';

const item = (id: string, tag?: string): InterfaceItem => ({
  id,
  no: 'API-' + id,
  version: 1,
  state: '초안',
  method: 'GET',
  path: '/x/' + id,
  tag,
  pairs: [],
  request_fields: 0,
  response_fields: 0,
  errors: 0,
});

const field = (loc: InterfaceField['loc'], name: string, status?: string): InterfaceField => ({
  id: name,
  no: 'APF-' + name,
  loc,
  name,
  type: '글자',
  required: false,
  status,
});

describe('인터페이스 설계 화면의 계산', () => {
  it('주소의 모르는 조건은 기본값으로 읽는다', () => {
    const query = readQuery(
      new URLSearchParams('tab=x&view=ops&method=FETCH&pair=없음&size=7&page=-2'),
    );
    expect(query).toMatchObject({
      tab: 'provide',
      view: 'ops',
      method: '',
      pair: '없음',
      size: 50,
      page: 1,
    });
    expect(filterCount(query)).toBe(1);
  });

  it('쪽 안에서만 이어진 같은 묶음을 한 머리로 묶는다', () => {
    const groups = groupByTag([item('1', '기록'), item('2', '기록'), item('3', '계정'), item('4')]);
    expect(groups.map((group) => [group.tag, group.items.length])).toEqual([
      ['기록', 2],
      ['계정', 1],
      ['', 1],
    ]);
  });

  it('칸을 요청과 상태 코드마다의 응답으로 가른다', () => {
    const { request, response } = splitFields([
      field('경로', 'id'),
      field('응답 본문', 'items', '200'),
      field('질의', 'q'),
      field('응답 본문', 'total', '200'),
      field('응답 본문', 'id', '201'),
    ]);
    expect(request.map((f) => f.name)).toEqual(['id', 'q']);
    expect(response.map((group) => [group.status, group.fields.length])).toEqual([
      ['200', 2],
      ['201', 1],
    ]);
  });

  it('원천 컬럼도 계산 규칙도 없으면 「원천 없음」으로 걸린다', () => {
    expect(sourceText(field('응답 본문', 'a'))).toEqual({ text: '원천 없음', missing: true });
    expect(sourceText({ ...field('응답 본문', 'a'), calc_rule: '합계' }).missing).toBe(false);
  });
});
