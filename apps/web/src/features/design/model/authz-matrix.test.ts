import { describe, expect, test } from 'vitest';
import {
  AGENT_COLUMN,
  agentMark,
  cellIndex,
  cellMark,
  columnGroups,
  filterActions,
  type AuthzAction,
  type AuthzCell,
  type AuthzRole,
} from './authz-matrix';

const ROLES: AuthzRole[] = [
  { role_id: 'R-GRP-OWNER', name: '그룹 주인', scope: '그룹', yes: 1, conditional: 0 },
  { role_id: 'R-PRJ-EDITOR', name: '편집자', scope: '프로젝트', yes: 0, conditional: 1 },
  { role_id: 'R-PRJ-VIEWER', name: '조회자', scope: '프로젝트', yes: 0, conditional: 0 },
];
const ACTIONS: AuthzAction[] = [
  {
    action_id: 'P-A',
    name: '보기',
    human_only: false,
    agent: '예',
    agent_rule: '읽기만',
    no_role: false,
  },
  { action_id: 'P-B', name: '수단', human_only: true, agent: '아니오', no_role: false },
  { action_id: 'P-C', name: '운영', human_only: true, agent: '아니오', no_role: true },
];
const CELLS: AuthzCell[] = [
  { action_id: 'P-A', role_id: 'R-GRP-OWNER', value: '예' },
  { action_id: 'P-A', role_id: 'R-PRJ-VIEWER', value: '아니오', reason: '비공개 기본' },
  { action_id: 'P-B', role_id: '*', value: '조건', rule: '자기 계정의 수단만' },
];

describe('권한 매트릭스 모델', () => {
  test('열은 범위로 묶고 끝에 에이전트, 역할을 고르면 그 역할만', () => {
    const groups = columnGroups(ROLES, '');
    expect(groups.map((g) => g.label)).toEqual(['그룹', '프로젝트', '에이전트']);
    expect(groups[1].columns.map((c) => c.key)).toEqual(['R-PRJ-EDITOR', 'R-PRJ-VIEWER']);
    expect(groups[2].columns[0].key).toBe(AGENT_COLUMN);
    expect(columnGroups(ROLES, 'R-PRJ-EDITOR')).toEqual([
      { label: '프로젝트', columns: [{ key: 'R-PRJ-EDITOR', header: '편집자' }] },
    ]);
  });

  test('칸은 그 역할의 셀, 없으면 모든 역할 셀, 그것도 없으면 빈 칸(기본 거부)', () => {
    const find = cellIndex(CELLS);
    expect(cellMark(find('P-A', 'R-GRP-OWNER'))).toMatchObject({ symbol: '●', text: '예' });
    expect(cellMark(find('P-A', 'R-PRJ-VIEWER')).lines).toEqual([
      { label: '이유', text: '비공개 기본' },
    ]);
    const all = cellMark(find('P-B', 'R-PRJ-EDITOR'));
    expect(all).toMatchObject({ symbol: '◐', text: '조건', tone: 'warning' });
    expect(all.lines.map((l) => l.label)).toEqual(['조건', '적용']);
    expect(cellMark(find('P-C', 'R-GRP-OWNER'))).toMatchObject({ symbol: '', tone: 'empty' });
    expect(agentMark(ACTIONS[0])).toMatchObject({
      symbol: '●',
      lines: [{ label: '조건', text: '읽기만' }],
    });
  });

  test('행위 거르기 — 사람만 · 에이전트 · 조건 셀 · 역할 없음', () => {
    const ids = (f: Parameters<typeof filterActions>[2]) =>
      filterActions(ACTIONS, CELLS, f).map((a) => a.action_id);
    expect(ids('all')).toEqual(['P-A', 'P-B', 'P-C']);
    expect(ids('human')).toEqual(['P-B', 'P-C']);
    expect(ids('agent')).toEqual(['P-A']);
    expect(ids('conditional')).toEqual(['P-B']);
    expect(ids('no-role')).toEqual(['P-C']);
  });

  test('이름 찾기 — 행위 이름이나 ID에 든 글, 거르기와 함께', () => {
    const name = ACTIONS[1].name;
    expect(filterActions(ACTIONS, CELLS, 'all', name).map((a) => a.action_id)).toEqual(['P-B']);
    expect(filterActions(ACTIONS, CELLS, 'all', ' p-c ').map((a) => a.action_id)).toEqual(['P-C']);
    expect(filterActions(ACTIONS, CELLS, 'agent', 'p-c')).toEqual([]);
  });
});
