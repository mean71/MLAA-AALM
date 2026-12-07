import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { qOptions } from '../../../shared/api/queries.generated';
import type { DocumentView } from '../../../shared/api/generated/types.gen';
import { t } from '../../../shared/i18n/t';
export type Section = DocumentView['sections'][number];
export const FORM = '요구사항 정의서';
export const TRACE_FORM = '요구사항 추적표';
export const DECISION_FORM = '의사결정 기록';
/** 같은 절의 커서만 이어 읽고 원천 버전은 유지한다. */
export function useDocumentSection(initial: Section, projectId: string, form: string = FORM) {
  const queryClient = useQueryClient();
  const [section, setSection] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const more = async () => {
    if (!section.next_cursor || busy) return;
    setBusy(true);
    setError(null);
    try {
      const page = await queryClient.fetchQuery(
        qOptions('Q-0046-01', {
          path: { project_id: projectId, form },
          query: { section: section.id, cursor: section.next_cursor },
        }),
      );
      const next = page.sections.find((item) => item.id === section.id);
      if (!next || next.next_cursor === section.next_cursor) throw new Error(t('doc.more.failed'));
      setSection({
        ...section,
        rows: [...(section.rows ?? []), ...(next.rows ?? [])],
        next_cursor: next.next_cursor,
      });
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return { section, busy, error, more };
}
