import { describe, expect, it } from 'vitest';

import type { InterfaceItem, RecordView } from '../../../../shared/api/generated/types.gen';
import { messageFieldsOf, orUndecided, untaggedItems, untaggedPages } from './document';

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

const record = (id: string, values: Record<string, unknown>): RecordView =>
  ({
    id,
    kind: '전문 항목',
    no: 'EXF-' + id,
    version: 1,
    state: '초안',
    record_version_at: '2026-12-15T00:00:00Z',
    acc_id: 'a',
    field_values: values,
  }) as RecordView;

describe('인터페이스 정의서의 계산', () => {
  it('묶음 없는 경로가 든 끝 쪽만 읽는다 — 한 쪽 안이면 한 번, 쪽을 걸치면 두 번', () => {
    expect(untaggedPages(146, 3)).toEqual({ first: 2, second: null });
    expect(untaggedPages(146, 46)).toEqual({ first: 2, second: null });
    expect(untaggedPages(146, 50)).toEqual({ first: 1, second: 2 });
    expect(untaggedPages(100, 100)).toEqual({ first: 1, second: null });
    expect(untaggedPages(250, 120)).toEqual({ first: 2, second: 3 });
    expect(untaggedPages(0, 0)).toEqual({ first: 1, second: null });
  });

  it('받은 쪽에서 묶음이 빈 경로만 남기고 겹친 줄 · 상한을 지킨다', () => {
    const pages = [
      [item('1', '기록'), item('2'), item('3', ' ')],
      [item('3', ' '), item('4')],
    ];
    expect(untaggedItems(pages).map((x) => x.id)).toEqual(['2', '3', '4']);
    expect(untaggedItems(pages, 2).map((x) => x.id)).toEqual(['2', '3']);
    expect(untaggedItems([undefined])).toEqual([]);
  });

  it('빈 값은 미정, 수는 글자로', () => {
    expect(orUndecided('')).toBe('미정');
    expect(orUndecided('  ')).toBe('미정');
    expect(orUndecided(undefined)).toBe('미정');
    expect(orUndecided(0)).toBe('0');
    expect(orUndecided('7일')).toBe('7일');
  });

  it('전문 항목은 그 연계 것만 차례대로', () => {
    const all = [
      record('b', { 'exf.ext': 'x', 'exf.order': 2 }),
      record('a', { 'exf.ext': 'x', 'exf.order': 1 }),
      record('c', { 'exf.ext': 'y', 'exf.order': 1 }),
    ];
    expect(messageFieldsOf(all, 'x').map((r) => r.id)).toEqual(['a', 'b']);
    expect(messageFieldsOf(undefined, 'x')).toEqual([]);
  });
});
