import { useState } from 'react';

import { TrashList } from '../../foundation/records';
import { useDataDesignRefresh } from '../api/data-design';
import { KIND_LABELS, KINDS, type DesignKind } from '../model/forms';

/** 종류마다 복원 자리의 화면 설계 항목 ID(설계에 복원 자리가 있는 종류만 — 나머지는 공통 휴지통 목록의 ID) */
const RESTORE_IDS: Partial<Record<DesignKind, string>> = {
  table: 'PG-DSN-22:b-restore',
  rule: 'PG-DSN-27-T2:b-restore',
};

/**
 * 데이터 설계의 휴지통 — 옮긴 테이블 · 컬럼 · 키 · 제약 · 인덱스 · 관계 · 규칙을 종류마다 보고 복원한다(공통 휴지통 목록, 옮긴 때가 늦은 것부터 25줄씩).
 * 공통 목록은 종류 하나를 받으므로 종류 고르기는 이 화면이 둔다.
 */
export function DesignTrash({ projectId, canWrite }: { projectId: string; canWrite: boolean }) {
  const [kind, setKind] = useState<DesignKind>('table');
  const [page, setPage] = useState(1);
  const refresh = useDataDesignRefresh(projectId);
  return (
    <section aria-label="데이터 설계 휴지통" className="flex flex-col gap-2">
      <div role="group" aria-label="휴지통의 종류" className="flex flex-wrap gap-2">
        {(Object.keys(KINDS) as DesignKind[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => {
              setKind(value);
              setPage(1);
            }}
            className={
              'rounded-full border px-3 py-1 text-md ' +
              (kind === value
                ? 'border-brand-primary bg-state-selected text-text-strong'
                : 'border-surface-border bg-surface-raised text-text-muted hover:bg-state-hover')
            }
          >
            {KIND_LABELS[value]}
          </button>
        ))}
      </div>
      <TrashList
        key={kind}
        projectId={projectId}
        kind={KINDS[kind]}
        canWrite={canWrite}
        page={page}
        size={25}
        onPage={setPage}
        label={`휴지통의 ${KIND_LABELS[kind]}`}
        designId={RESTORE_IDS[kind]}
        onRestored={() => void refresh()}
      />
    </section>
  );
}
