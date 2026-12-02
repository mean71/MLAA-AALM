import { useQuery } from '@tanstack/react-query';
import { getApiV1MePermissionsOptions } from './generated/@tanstack/react-query.gen';
import type { GetApiV1MePermissionsResponse } from './generated/types.gen';

/**
 * 보관한 프로젝트에서도 남기는 행위 — 읽기 · 검토본 내보내기 · 프로젝트 설정(보관 풀기).
 * 그 밖의 행위는 화면에서 빼서 쓰기 단추를 감춘다. 쓰기 거부는 서버가 한 곳에서 판정한다 — 이것은 화면의 편의다.
 */
const READ_ONLY_ACTIONS: ReadonlySet<string> = new Set([
  'P-VIEW-CONTENT',
  'P-VIEW-META',
  'P-REVIEW-EXPORT',
  'P-PROJECT',
]);

/** 보관한 프로젝트면 쓰기 행위를 뺀 권한 — 화면의 모든 쓰기 단추가 이 값 하나로 꺼진다 */
export function readOnlyWhenArchived(
  data: GetApiV1MePermissionsResponse,
): GetApiV1MePermissionsResponse {
  if (!data.project_archived) return data;
  return { ...data, actions: data.actions.filter((action) => READ_ONLY_ACTIONS.has(action)) };
}

/** 성공 응답만 사용한다. 404를 빈 권한이나 종류 규칙으로 대신하지 않는다. */
export function useProjectPermissions(projectId: string, enabled = true) {
  return useQuery({
    ...getApiV1MePermissionsOptions({ query: { project_id: projectId } }),
    retry: false,
    enabled: enabled && projectId !== '',
    select: readOnlyWhenArchived,
  });
}

/** 보관한 프로젝트인가 — 아직 모르면 거짓 */
export function isProjectArchived(data: GetApiV1MePermissionsResponse | undefined): boolean {
  return data?.project_archived === true;
}

/** 공유 기준(승인본)을 승인하는 행위 — 기록 종류와 상관없이 같다 */
export const APPROVE_ACTION = 'P-BASELINE-CHANGE';

/**
 * 그 기록 종류를 쓸 수 있는가 — 종류의 쓰기 행위(프로젝트의 기록 종류 규칙)가 내 유효 행위에 있는지.
 * 아직 모르면(읽는 중 · 실패) 거짓 — 누른 뒤 거부되는 단추를 먼저 보이지 않는다.
 */
export function canWriteKind(
  data: GetApiV1MePermissionsResponse | undefined,
  kind: string,
): boolean {
  if (!data) return false;
  return data.actions.includes(data.record_kind_actions?.[kind] ?? 'P-REQ');
}

/** 그 행위를 할 수 있는가 — 아직 모르면 거짓 */
export function canDoIn(data: GetApiV1MePermissionsResponse | undefined, action: string): boolean {
  return data?.actions.includes(action) === true;
}
