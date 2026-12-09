import { useQuery } from '@tanstack/react-query';
import { qOptions } from '../../../shared/api/queries.generated';

/** 홈 요약 — 볼 수 있는 프로젝트의 작업 상태 · 열린 일 수와 내가 처리할 일(서버가 한 번에 묶어 센 값) */
export function useHomeSummary(page: number, size: 25 | 50 | 100) {
  return useQuery(qOptions('Q-0047-03', 'get_me_home_summary', { query: { page, size } }));
}

/** 열린 일 종류 — 서버가 주는 이름 그대로, 종류마다 그 일을 다루는 프로젝트 안 화면 */
export const OPEN_KINDS = ['변경 요청', '결정 제안', '재확인 대상'] as const;
export type OpenKind = (typeof OPEN_KINDS)[number];

const BASE = (projectId: string) => `/projects/${encodeURIComponent(projectId)}`;

/** 그 종류의 일을 보는 주인 화면 */
export function kindPath(projectId: string, kind: OpenKind): string {
  if (kind === '변경 요청') return `${BASE(projectId)}/changes`;
  if (kind === '재확인 대상') return `${BASE(projectId)}/rechecks`;
  return `${BASE(projectId)}/decisions?status=${encodeURIComponent('제안')}`;
}

export function workPath(projectId: string, status: string): string {
  return `${BASE(projectId)}/work?status=${encodeURIComponent(status)}`;
}
