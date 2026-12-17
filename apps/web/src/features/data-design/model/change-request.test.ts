import { describe, expect, it } from 'vitest';

import {
  changeRows,
  fieldChanges,
  isApproved,
  MAX_TARGETS,
  proposalTargets,
  stage,
  type StagedChange,
} from './change-request';

const table: StagedChange = {
  id: 't1',
  kind: 'table',
  name: 'TBL-001 회원',
  seenVer: 3,
  before: {
    title: '회원',
    values: { 'tbl.lname': '회원', 'tbl.pname': 'member', 'tbl.rows': 1000 },
  },
  after: {
    title: '회원',
    values: { 'tbl.lname': '회원', 'tbl.pname': 'members', 'tbl.rows': 1000 },
  },
};

const column = (id: string, before: boolean, after: boolean): StagedChange => ({
  id,
  kind: 'column',
  name: `TBL-001 회원 · ${id}`,
  seenVer: 2,
  before: { title: id, values: { 'col.lname': id, 'col.notnull': before } },
  after: { title: id, values: { 'col.lname': id, 'col.notnull': after } },
});

describe('변경 요청 본문 만들기', () => {
  it('앞 값과 같은 칸은 빠지고 바뀐 칸만 새 값으로 담긴다', () => {
    expect(fieldChanges(table.before, table.after)).toEqual([
      { path: { field: 'tbl.pname' }, new_value: 'members' },
    ]);
  });

  it('이름을 바꾸면 기록 제목과 이름 칸이 함께 바뀐다 · 지운 칸은 null', () => {
    const changes = fieldChanges(
      { title: '회원', values: { 'tbl.lname': '회원', 'tbl.schema': 'app' } },
      { title: '회원 계정 ', values: { 'tbl.lname': '회원 계정' } },
    );
    expect(changes).toEqual([
      { path: { field: 'title' }, new_value: '회원 계정' },
      { path: { field: 'tbl.lname' }, new_value: '회원 계정' },
      { path: { field: 'tbl.schema' }, new_value: null },
    ]);
  });

  it('테이블 하나와 컬럼 하나를 담으면 대상 둘 — 테이블이 먼저, 기록마다 본 버전', () => {
    const list = stage(stage([], column('c1', false, true)), table);
    const plan = proposalTargets(list);
    expect(plan).toEqual({
      ok: true,
      targets: [
        {
          target_id: 't1',
          seen_ver: 3,
          changes: [{ path: { field: 'tbl.pname' }, new_value: 'members' }],
        },
        {
          target_id: 'c1',
          seen_ver: 2,
          changes: [{ path: { field: 'col.notnull' }, new_value: true }],
        },
      ],
    });
  });

  it('바뀐 것이 없게 다시 담으면 목록에서 빠지고, 0이면 올리지 않는다', () => {
    const list = stage(stage([], column('c1', false, true)), column('c1', false, false));
    expect(list).toEqual([]);
    expect(proposalTargets(list)).toEqual({ ok: false, reason: 'empty', count: 0 });
  });

  it(`대상이 ${MAX_TARGETS}을 넘으면 올리기 전에 막는다`, () => {
    let list: StagedChange[] = [];
    for (let index = 0; index <= MAX_TARGETS; index += 1)
      list = stage(list, column(`c${index}`, false, true));
    expect(proposalTargets(list)).toEqual({
      ok: false,
      reason: 'too-many',
      count: MAX_TARGETS + 1,
    });
    expect(proposalTargets(list.slice(0, MAX_TARGETS)).ok).toBe(true);
  });

  it('바뀌는 것 목록은 칸 이름과 사람이 읽는 값으로 — 이름은 한 줄만', () => {
    const renamed: StagedChange = {
      ...column('c1', false, true),
      after: { title: '아이디', values: { 'col.lname': '아이디', 'col.notnull': true } },
    };
    expect(changeRows([renamed], new Map())).toEqual([
      {
        key: 'c1:title',
        record: 'TBL-001 회원 · c1',
        field: '논리 이름',
        before: 'c1',
        after: '아이디',
      },
      {
        key: 'c1:col.notnull',
        record: 'TBL-001 회원 · c1',
        field: '필수(NOT NULL)',
        before: '아니오',
        after: '예',
      },
    ]);
  });
});

describe('isApproved', () => {
  it('승인본 버전이 있으면 승인본 — 편집 · 삭제 단추 대신 변경 요청으로', () => {
    expect(isApproved({ approved_version: 1 })).toBe(true);
    expect(isApproved({ approved_version: null })).toBe(false);
    expect(isApproved({})).toBe(false);
  });
});
