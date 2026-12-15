import { useQ } from '../../shared/api/queries.generated';
import {
  APPROVE_ACTION,
  canDoIn,
  useProjectPermissions,
} from '../../shared/api/use-project-permissions';

/** 패널의 표는 요약이다 — 앞 몇 건만 보이고, 나머지는 그 목록의 주인 화면에서 본다 */
export const PANEL_ROWS = 5;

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
  return { ready, waiting, changes, form, questions, canApprove, mine, mode, updatedAt };
}
