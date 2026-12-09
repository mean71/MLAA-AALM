import { useNavigate } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { NotFoundState } from '../../../shared/ui/state/state-panel';
import { canWriteDecisions, today, type DecisionDraft } from '../model/decisions';
import { DecisionEditor } from './decision-editor';

const EMPTY: Omit<DecisionDraft, 'date'> = {
  title: '',
  owner: '',
  context: '',
  options: '',
  result: '',
  clauses: [],
};

/** 결정 기록 쓰기 — 빈 양식으로 연다(결정일은 오늘). 저장하면 제안 상태의 결정이 되고 그 상세로 간다 */
export function DecisionNewPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const permissions = useProjectPermissions(projectId);
  const base = '/projects/' + encodeURIComponent(projectId) + '/decisions';
  if (permissions.data && !canWriteDecisions(permissions.data)) {
    return <NotFoundState onHome={() => void navigate(base)} />;
  }
  return (
    <DecisionEditor
      projectId={projectId}
      initial={{ ...EMPTY, date: today() }}
      onCancel={() => void navigate(base)}
      onSaved={(id) => void navigate(base + '/' + encodeURIComponent(id))}
    />
  );
}
