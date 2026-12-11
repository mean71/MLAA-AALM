import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { createTraceLink } from '../../trace';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { Button } from '../../../shared/ui/base/button';
import { NotFoundState } from '../../../shared/ui/state/state-panel';
import { canWriteDecisions, today, type DecisionDraft } from '../model/decisions';
import type { RequestSource } from '../model/requests';
import { DecisionEditor } from './decision-editor';

const EMPTY: Omit<DecisionDraft, 'date'> = {
  title: '',
  owner: '',
  context: '',
  options: '',
  result: '',
  clauses: [],
};

/**
 * 결정 기록 쓰기 — 빈 양식으로 연다(결정일은 오늘). 저장하면 제안 상태의 결정이 되고 그 상세로 간다. 결정 요청의 답에서 열었으면 물음과 고른 답을
 * 채워 두고, 저장한 뒤 그 요청을 출처로 잇는다.
 */
export function DecisionNewPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const permissions = useProjectPermissions(projectId);
  const source = (useLocation().state as { request?: RequestSource } | null)?.request;
  const [unlinked, setUnlinked] = useState<string | null>(null);
  const base = '/projects/' + encodeURIComponent(projectId) + '/decisions';
  if (permissions.data && !canWriteDecisions(permissions.data)) {
    return <NotFoundState onHome={() => void navigate(base)} />;
  }
  const open = (id: string) => void navigate(base + '/' + encodeURIComponent(id));
  const saved = async (id: string) => {
    if (source) {
      try {
        await createTraceLink(
          { fromId: id, fromVer: 1, toId: source.id, toVer: source.version, kind: '출처' },
          crypto.randomUUID(),
        );
      } catch {
        setUnlinked(id);
        return;
      }
    }
    open(id);
  };
  if (unlinked) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p>
          결정 기록은 저장했지만 {source?.no}과 잇지 못했습니다 — 결정의 추적 링크 탭에서 이어
          주세요.
        </p>
        <Button onClick={() => open(unlinked)}>저장한 결정 열기</Button>
      </div>
    );
  }
  return (
    <DecisionEditor
      projectId={projectId}
      initial={
        source
          ? {
              ...EMPTY,
              date: today(),
              title: source.question.slice(0, 200),
              context: `${source.no} ${source.question}\n고른 답: ${source.answer}`,
            }
          : { ...EMPTY, date: today() }
      }
      onCancel={() => void navigate(base)}
      onSaved={(id) => void saved(id)}
    />
  );
}
