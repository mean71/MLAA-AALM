import { useQuery } from '@tanstack/react-query';
import { getApiV1MePermissionsOptions } from './generated/@tanstack/react-query.gen';

/** 조직 범위의 내 유효 권한. 성공 응답만 쓰고, 실패를 빈 권한으로 대신하지 않는다. */
export function useOrgPermissions(enabled = true) {
  return useQuery({ ...getApiV1MePermissionsOptions(), retry: false, enabled });
}

/** 행위를 할 수 있는가 — 아직 모르면 null */
export function canDo(
  permissions: ReturnType<typeof useOrgPermissions>,
  action: string,
): boolean | null {
  if (!permissions.data) {
    return null;
  }
  return permissions.data.actions.includes(action);
}
