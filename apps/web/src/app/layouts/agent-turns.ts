import { useQ } from '../../shared/api/queries.generated';
import {
  APPROVE_ACTION,
  canDoIn,
  useProjectPermissions,
} from '../../shared/api/use-project-permissions';

/** 패널의 표는 요약이다 — 앞 몇 건만 보이고, 나머지는 그 목록의 주인 화면에서 본다 */
export const PANEL_ROWS = 5;

/** 에이전트 연결을 맺고 끊는 행위 — 내 연결 조회도 이 권한이 있어야 읽는다 */
const CONNECT_ACTION = 'P-MCP-CONN';

/**
 * 에이전트 패널이 읽는 기반 자료 — 지금 시작할 수 있는 일 · 기다리는 일 · 승인할 변경 요청 · 답할 결정 요청.
 * 모두 사람 화면이 쓰는 조회 그대로이고, 볼 권한이 닿는 것만 온다(서버 판정).
 * 프로젝트 밖(대시보드)에서는 읽지 않는다.
 */
export function useAgentTurns(projectId: string) {
  const enabled = projectId !== '';
  const path = { project_id: projectId };
  const permissions = useProjectPermissions(projectId, enabled);
  const canApprove = canDoIn(permissions.data, APPROVE_ACTION);
  const ready = useQ(
    'Q-0012-03',
    { path, query: { page: 1, size: 25 } },
    { retry: false, enabled },
  );
  const waiting = useQ(
    'Q-0012-01',
    { path, query: { filter: ['status:eq:사람 답변 대기'], page: 1, size: 25 } },
    { retry: false, enabled },
  );
  const changes = useQ(
    'Q-0023-07',
    { path, query: { status: '열림', sort: 'at', page: 1, size: 25 } },
    { retry: false, enabled: enabled && canApprove },
  );
  const form = useQ('Q-0026-02', { path }, { retry: false, enabled });
  // 내가 이 프로젝트에 이은 연결 — 머리 카드의 안내 · 연결 줄. 연결 권한이 있을 때만 읽는다
  const canConnect = canDoIn(permissions.data, CONNECT_ACTION);
  const connections = useQ('Q-0019-11', { path }, { retry: false, enabled: enabled && canConnect });
  const live = connections.data?.items.filter((item) => item.state === '유효');
  const connected = live
    ? {
        n: live.length,
        lastAt: live
          .map((item) => item.connected_at)
          .sort()
          .at(-1),
      }
    : undefined;

  // 묶음이 빠진 응답(빈 양식)은 답할 것 0으로 본다 — 패널 하나 때문에 화면 전체가 무너지지 않게
  const questions = form.data
    ? ((form.data.groups as typeof form.data.groups | undefined)?.flatMap((group) => group.items) ??
      [])
    : undefined;
  // 권한을 아직 모르면 세지 않는다 — 읽지 못했으면 승인할 것이 없는 것으로 본다(단추도 감춰진다)
  const changeCount =
    !permissions.data && !permissions.isError ? undefined : canApprove ? changes.data?.total : 0;
  const mine =
    changeCount === undefined || questions === undefined
      ? undefined
      : changeCount + questions.length;
  const readyCount = ready.data?.total;
  const mode =
    mine === undefined || readyCount === undefined
      ? undefined
      : mine > 0
        ? ({ kind: 'wait', n: mine } as const)
        : readyCount > 0
          ? ({ kind: 'ready', n: readyCount } as const)
          : ({ kind: 'off' } as const);
  const updatedAt = Math.max(
    ready.dataUpdatedAt,
    waiting.dataUpdatedAt,
    changes.dataUpdatedAt,
    form.dataUpdatedAt,
  );
  /** 패널을 펼칠 때 다시 읽는다 — 머리줄 단추가 같은 조회를 들고 있어 펼치는 것만으로는 새로 읽지 않는다 */
  const refresh = () => {
    if (!enabled) return;
    void ready.refetch();
    void waiting.refetch();
    if (canApprove) void changes.refetch();
    void form.refetch();
    if (canConnect) void connections.refetch();
  };
  return {
    ready,
    waiting,
    changes,
    form,
    questions,
    canApprove,
    mine,
    mode,
    updatedAt,
    permissions,
    canConnect,
    connections,
    connected,
    refresh,
  };
}
