import { describe, expect, it } from 'vitest';

import {
  checkSequence,
  fragmentsAt,
  layoutSequence,
  moveMessage,
  moveParticipant,
  outerOf,
  removeMessage,
  sequenceDraft,
  sequenceValues,
  type SequenceDraft,
} from './sequence';

const message = (key: string, from: string, to: string, text: string) => ({
  key,
  from,
  to,
  text,
  api: '',
  sync: true,
  reply: false,
});

const DRAFT: SequenceDraft = {
  title: '주문 흐름',
  participants: [
    { key: 'a', el: 'el-a' },
    { key: 'b', el: 'el-b' },
  ],
  messages: [
    message('m1', 'a', 'b', '주문한다'),
    message('m2', 'b', 'a', '확인한다'),
    message('m3', 'a', 'a', '기다린다'),
  ],
  fragments: [
    { key: 'f1', kind: '반복', cond: '', first: 1, last: 3 },
    { key: 'f2', kind: '선택', cond: '재고가 있으면', first: 2, last: 2 },
  ],
};

describe('시퀀스 계산', () => {
  it('순번은 줄 차례로 매기고 참여자 차례를 바꿔도 메시지가 따라온다', () => {
    const values = sequenceValues(moveParticipant(DRAFT, 0, 1), {});
    expect(values.sqp_lines).toMatchObject([
      { client_line_key: 'b', 'sqp.no': '1' },
      { client_line_key: 'a', 'sqp.no': '2' },
    ]);
    expect(values.sqm_lines).toMatchObject([
      { 'sqm.no': '1', 'sqm.from': '2', 'sqm.to': '1' },
      { 'sqm.no': '2', 'sqm.from': '1', 'sqm.to': '2' },
      { 'sqm.no': '3', 'sqm.from': '2', 'sqm.to': '2' },
    ]);
  });

  it('저장한 값을 순번의 숫자 차례로 다시 읽는다', () => {
    const saved = {
      sqp_lines: [
        { line_id: 2, 'sqp.no': '2', 'sqp.el': 'el-b' },
        { line_id: 1, 'sqp.no': '1', 'sqp.el': 'el-a' },
      ],
      sqm_lines: Array.from({ length: 11 }, (_, i) => ({
        line_id: 20 - i,
        'sqm.no': String(11 - i),
        'sqm.from': '1',
        'sqm.to': '2',
        'sqm.text': 't' + (11 - i),
        'sqm.sync': false,
        'sqm.reply': true,
      })),
      sqf_lines: [
        { line_id: 30, 'sqf.no': '1', 'sqf.kind': '대안', 'sqf.first': '10', 'sqf.last': '11' },
      ],
    };
    const draft = sequenceDraft('x', saved);
    expect(draft.participants.map((p) => p.el)).toEqual(['el-a', 'el-b']);
    expect(draft.messages.map((m) => m.text).slice(8)).toEqual(['t9', 't10', 't11']);
    expect(draft.messages[0]).toMatchObject({ from: 'p1', to: 'p2', sync: false, reply: true });
    expect(draft.fragments[0]).toMatchObject({ first: 10, last: 11 });
  });

  it('빈 것 · 걸치는 조각 · 거꾸로 된 범위를 짚는다', () => {
    expect(checkSequence(DRAFT)).toEqual({});
    expect(checkSequence({ ...DRAFT, title: ' ', messages: [], fragments: [] })).toHaveProperty(
      'messages',
    );
    const bad = checkSequence({
      ...DRAFT,
      messages: [message('m1', '', 'b', ' '), DRAFT.messages[1]!, DRAFT.messages[2]!],
      fragments: [
        { key: 'f1', kind: '반복', cond: '', first: 1, last: 2 },
        { key: 'f2', kind: '', cond: '', first: 2, last: 3 },
        { key: 'f3', kind: '선택', cond: '', first: 3, last: 1 },
      ],
    });
    expect(Object.keys(bad).sort()).toEqual(
      ['from:m1', 'kind:f2', 'range:f2', 'range:f3', 'text:m1'].sort(),
    );
  });

  it('메시지를 빼면 조각의 범위가 당겨지고 덮을 것이 없으면 빠진다', () => {
    expect(removeMessage(DRAFT, 1).fragments).toEqual([
      { key: 'f1', kind: '반복', cond: '', first: 1, last: 2 },
    ]);
    expect(removeMessage(DRAFT, 0).fragments).toMatchObject([
      { first: 1, last: 2 },
      { first: 1, last: 1 },
    ]);
    // 차례를 바꿔도 조각은 같은 자리를 덮는다
    expect(moveMessage(DRAFT, 0, 1).fragments).toEqual(DRAFT.fragments);
  });

  it('바깥 조각과 줄마다의 조각 이름을 계산하고 그림의 상자는 안쪽이 더 좁다', () => {
    expect(outerOf(DRAFT.fragments, 1)).toBe(0);
    expect(outerOf(DRAFT.fragments, 0)).toBe(-1);
    expect(fragmentsAt(DRAFT.fragments, 2)).toBe('반복 › 선택 [재고가 있으면]');
    const layout = layoutSequence(DRAFT);
    expect(layout.y).toHaveLength(3);
    expect(layout.y[0]!).toBeLessThan(layout.y[1]!);
    const [outer, inner] = layout.boxes;
    expect(inner!.y).toBeGreaterThan(outer!.y);
    expect(inner!.width).toBeLessThan(outer!.width);
    expect(inner!.y + inner!.height).toBeLessThan(outer!.y + outer!.height);
  });
});
