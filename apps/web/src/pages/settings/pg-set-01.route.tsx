import { useParams } from 'react-router';
import { AgentConnectionsPanel } from '../../features/foundation/agent-connections';
import { ProjectSettingsPage } from '../../features/foundation/project-settings';
import { canDoIn, useProjectPermissions } from '../../shared/api/use-project-permissions';
import { useConditionParams } from '../../shared/ui/list-conditions/use-condition-params';

/** 프로젝트 설정 — 바꾸는 단추는 프로젝트 설정 권한이 있는 사람에게만 켠다(보관한 프로젝트에서도 보관 풀기는 남는다) */
export default function ProjectSettingsRoute() {
  const { projectId = '' } = useParams();
  const [params, setParams] = useConditionParams();
  const permissions = useProjectPermissions(projectId);
  return (
    <ProjectSettingsPage
      projectId={projectId}
      canSet={canDoIn(permissions.data, 'P-PROJECT')}
      tab={params.get('tab') === 'agents' ? 'agents' : 'general'}
      onTab={(tab) => setParams(tab === 'agents' ? { tab } : {}, { replace: true })}
      agents={
        canDoIn(permissions.data, 'P-MCP-CONN')
          ? (projectName) => (
              <AgentConnectionsPanel projectId={projectId} projectName={projectName} />
            )
          : undefined
      }
    />
  );
}
