import { useQuery } from '@tanstack/react-query';
import { getApiV1MePermissionsOptions } from './generated/@tanstack/react-query.gen';

/** 성공 응답만 사용한다. 404를 빈 권한이나 종류 규칙으로 대신하지 않는다. */
export function useProjectPermissions(projectId: string) {
  return useQuery({
    ...getApiV1MePermissionsOptions({ query: { project_id: projectId } }),
    retry: false,
  });
}
