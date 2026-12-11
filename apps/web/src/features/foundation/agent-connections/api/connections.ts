import { useQuery } from '@tanstack/react-query';
import {
  getProjectsProjectIdAgentConnections,
  postProjectsProjectIdAgentConnectionsConnectionIdDisconnect,
} from '../../../../shared/api/generated/sdk.gen';
import { writeHeaders } from '../../../../shared/api/write-headers';

export function useAgentConnections(projectId: string) {
  return useQuery({
    queryKey: ['agent-connections', projectId],
    queryFn: async () => {
      const response = await getProjectsProjectIdAgentConnections({
        path: { project_id: projectId },
        throwOnError: true,
      });
      return response.data;
    },
  });
}

export async function disconnectAgent(
  projectId: string,
  connectionId: string,
  requestKey: string,
): Promise<void> {
  await postProjectsProjectIdAgentConnectionsConnectionIdDisconnect({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId, connection_id: connectionId },
    throwOnError: true,
  });
}
