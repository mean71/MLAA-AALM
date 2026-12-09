import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getApiV1MePermissionsQueryKey,
  getProjectsProjectIdOptions,
  getProjectsProjectIdQueryKey,
} from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { patchProjectsProjectId } from '../../../../shared/api/generated/sdk.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { writeHeaders } from '../../../../shared/api/write-headers';

/** 한 프로젝트 — 이름 · 유형 · 보관 상태 · 버전 */
export function useProject(projectId: string) {
  return useQuery({
    ...getProjectsProjectIdOptions({ path: { project_id: projectId } }),
    enabled: projectId !== '',
  });
}

/** 바꿀 것 — 보낸 칸만 바뀐다 */
export type ProjectChange = { archived?: boolean; name?: string; type?: '공공' | '제품 회사' };

/** 프로젝트 설정 바꾸기 — 내가 본 버전을 함께 보낸다(그 사이 다른 사람이 고쳤으면 서버가 거부) */
export async function changeProject(
  projectId: string,
  version: number,
  change: ProjectChange,
  requestKey: string,
): Promise<void> {
  await patchProjectsProjectId({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: { ...change, ver: version },
    throwOnError: true,
  });
}

/** 설정을 바꾼 뒤 — 프로젝트 · 목록과 내 권한(보관 상태가 실림)을 다시 읽는다 */
export function useProjectSettingsRefresh(projectId: string) {
  const client = useQueryClient();
  const refresh = useWriteInvalidation(['patch_projects_project_id'], { project_id: projectId });
  return async () => {
    await refresh();
    await client.invalidateQueries({
      queryKey: getProjectsProjectIdQueryKey({ path: { project_id: projectId } }),
    });
    await client.invalidateQueries({
      queryKey: getApiV1MePermissionsQueryKey({ query: { project_id: projectId } }),
    });
  };
}
