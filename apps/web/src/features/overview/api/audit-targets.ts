import { useQuery } from '@tanstack/react-query';

import { qOptions, useQ } from '../../../shared/api/queries.generated';
import { t } from '../../../shared/i18n/t';
/** 감사 대상의 표시 — 글(번호 · 제목, 지워졌으면 「지워진 요구」), 가는 곳(없으면 글만), 지워졌는가 */
export interface TargetLabel {
  text: string;
  to?: string;
  gone?: boolean;
}

/** 표시를 고르는 데 쓰는 감사 줄의 칸 */
interface TargetOf {
  target_id?: string;
  target_kind?: string;
}

/** 한 번에 읽는 목록의 쪽 크기 — 계약의 쪽 크기 상한 */
const BATCH = 100;

/**
 * 프로젝트 이력 줄의 대상 표시 — 이 프로젝트의 기록 목록과 변경 요청 목록을 한 번씩 읽어(줄마다 부르지 않는다) 번호 · 제목으로 보인다.
 * 볼 수 있는 것만 목록에 오므로 표시가 권한을 넘지 않는다. 목록에 없는 기록은 목록이 다 읽혔으면 「지워진 ○○」, 아니면 종류만.
 */
export function useAuditTargetLabels(
  projectId: string,
): (row: TargetOf) => TargetLabel | undefined {
  const base = '/projects/' + encodeURIComponent(projectId);
  const records = useQuery({
    ...qOptions('Q-0023-01', 'get_projects_project_id_records', {
      path: { project_id: projectId },
      query: { page: 1, size: BATCH },
    }),
    retry: false,
  });
  const changes = useQ(
    'Q-0023-07',
    { path: { project_id: projectId }, query: { page: 1, size: BATCH } },
    { retry: false },
  );
  const byId = new Map<string, { kind: string; no?: string; title?: string }>();
  for (const row of records.data?.items ?? []) {
    byId.set(row.id, { kind: row.kind, no: row.no, title: row.title });
  }
  const changeStatus = new Map<string, string | undefined>();
  for (const row of changes.data?.items ?? []) if (row.id) changeStatus.set(row.id, row.status);
  const complete =
    records.data !== undefined && (records.data.total ?? 0) <= (records.data.items ?? []).length;
  return (row) => {
    const id = row.target_id;
    if (!id) return undefined;
    if (id === projectId) return { text: t('audit.target.project') };
    const record = byId.get(id);
    if (record) {
      const text = [record.no, record.title].filter(Boolean).join(' ') || record.kind;
      return {
        text,
        to: record.kind === '요구' ? `${base}/requirements/${encodeURIComponent(id)}` : undefined,
      };
    }
    if (changeStatus.has(id)) {
      const status = changeStatus.get(id);
      return {
        text: status ? t('audit.target.changeWithStatus', { status }) : t('audit.target.change'),
        to: `${base}/changes/${encodeURIComponent(id)}`,
      };
    }
    if (row.target_kind && complete)
      return { text: t('audit.target.gone', { kind: row.target_kind }), gone: true };
    return undefined;
  };
}
