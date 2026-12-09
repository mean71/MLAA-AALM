import type { AuthzMatrix } from '../../../shared/api/generated/types.gen';
import type { MatrixColumnGroup, MatrixMark } from '../../../shared/ui/matrix/matrix-grid';

export type AuthzAction = AuthzMatrix['actions'][number];
export type AuthzRole = AuthzMatrix['roles'][number];
export type AuthzCell = AuthzMatrix['cells'][number];

/** 에이전트 열의 열쇠 — 역할이 아니라 행위 줄의 에이전트 허용 */
export const AGENT_COLUMN = '\u0000agent';
/** 모든 역할 셀의 역할 ID */
export const ALL_ROLES = '*';

/** 행위 거르기 — 화면 설계 q의 선택지 */
export const ACTION_FILTERS = [
  { id: 'all', label: '전체 행위' },
  { id: 'human', label: '사람만 하는 행위' },
  { id: 'agent', label: '에이전트가 할 수 있는 행위' },
  { id: 'conditional', label: '조건 셀이 있는 행위' },
  { id: 'no-role', label: '어느 역할에도 없는 행위' },
] as const;
export type ActionFilter = (typeof ACTION_FILTERS)[number]['id'];

const SYMBOL = { 예: '●', 조건: '◐', 아니오: '–' } as const;

/** 셀 찾기 — 그 역할의 셀이 없으면 모든 역할 「*」 셀 */
export function cellIndex(cells: readonly AuthzCell[]) {
  const map = new Map<string, AuthzCell>();
  for (const cell of cells) map.set(cell.action_id + '\u0000' + cell.role_id, cell);
  return (action: string, role: string): AuthzCell | undefined =>
    map.get(action + '\u0000' + role) ?? map.get(action + '\u0000' + ALL_ROLES);
}

/** 칸의 꼴 — 기호 · 글 · 색, 펼치면 조건 글 · 이유 · 근거 */
export function cellMark(cell: AuthzCell | undefined): Omit<MatrixMark, 'detail'> & {
  lines: { label: string; text: string }[];
} {
  if (!cell) return { symbol: '', text: '빈 칸 — 기본 거부', tone: 'empty', lines: [] };
  const lines: { label: string; text: string }[] = [];
  if (cell.rule) lines.push({ label: '조건', text: cell.rule });
  if (cell.reason) lines.push({ label: '이유', text: cell.reason });
  if (cell.basis) lines.push({ label: '근거', text: cell.basis });
  if (cell.role_id === ALL_ROLES) lines.push({ label: '적용', text: '모든 역할에 같은 값' });
  const tone = cell.value === '예' ? 'positive' : cell.value === '조건' ? 'warning' : 'neutral';
  return { symbol: SYMBOL[cell.value], text: cell.value, tone, lines };
}

/** 에이전트 열의 칸 — 행위 줄의 에이전트 허용과 그 조건 글 */
export function agentMark(action: AuthzAction): Omit<MatrixMark, 'detail'> & {
  lines: { label: string; text: string }[];
} {
  const lines = action.agent_rule
    ? [{ label: action.agent === '예' ? '조건' : '이유', text: action.agent_rule }]
    : [];
  return action.agent === '예'
    ? { symbol: SYMBOL['예'], text: '예', tone: 'positive', lines }
    : { symbol: SYMBOL['아니오'], text: '아니오', tone: 'neutral', lines };
}

/** 열 묶음 — 역할의 범위 차례(처음 나온 차례)로 묶고 끝에 에이전트. 역할을 고르면 그 역할만 */
export function columnGroups(roles: readonly AuthzRole[], role: string): MatrixColumnGroup[] {
  const groups = new Map<string, { key: string; header: string }[]>();
  for (const r of roles) {
    if (role && r.role_id !== role) continue;
    const scope = r.scope || '범위 미정';
    const list = groups.get(scope) ?? [];
    list.push({ key: r.role_id, header: r.name });
    groups.set(scope, list);
  }
  const result: MatrixColumnGroup[] = [...groups].map(([label, columns]) => ({ label, columns }));
  if (!role)
    result.push({ label: '에이전트', columns: [{ key: AGENT_COLUMN, header: '에이전트' }] });
  return result;
}

/** 행위 거르기 · 이름 찾기 */
export function filterActions(
  actions: readonly AuthzAction[],
  cells: readonly AuthzCell[],
  filter: ActionFilter,
  keyword = '',
): AuthzAction[] {
  const conditional = new Set(cells.filter((c) => c.value === '조건').map((c) => c.action_id));
  const word = keyword.trim().toLowerCase();
  return actions.filter((action) => {
    // 이름 찾기 — 행위 이름이나 행위 ID에 든 글
    if (word && !(action.name + ' ' + action.action_id).toLowerCase().includes(word)) return false;
    switch (filter) {
      case 'human':
        return action.human_only;
      case 'agent':
        return action.agent === '예';
      case 'conditional':
        return conditional.has(action.action_id);
      case 'no-role':
        return action.no_role;
      default:
        return true;
    }
  });
}
