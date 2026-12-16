import { Button } from '../../../shared/ui/base/button';
import { RecordHistoryPanel } from '../../overview';
import { designScreen, KINDS } from '../model/forms';
import { useDesignChoices } from './design-write';

/** 이력을 따로 보는 줄 — 테이블과 버전을 따로 가진다 */
export type LineKind = 'column' | 'constraint' | 'index';

const WORDS: Record<LineKind, string> = { column: '컬럼', constraint: '제약', index: '인덱스' };

/**
 * 고른 줄(컬럼 · 제약 · 인덱스) 하나의 이력 — 누른 표 아래에 연다. 기록 이력의 공통 틀을 그 줄의 기록으로 쓴다
 */
export function LineHistory({
  projectId,
  kind,
  recordId,
  name,
  columns,
  canWrite,
  onClose,
}: {
  projectId: string;
  /** 이 줄을 쓸 수 있는가 — 이력의 되돌리기 단추에 넘긴다 */
  canWrite: boolean;
  kind: LineKind;
  recordId: string;
  name: string;
  /** 이 테이블의 컬럼(ID와 이름) — 제약 · 인덱스의 컬럼 줄을 이름으로 보인다 */
  columns: readonly (readonly [string, string])[];
  onClose: () => void;
}) {
  const { names } = useDesignChoices(projectId, kind, recordId);
  const title = `${WORDS[kind]} ${name} 이력`;
  return (
    <section aria-label={title} data-design-id="PG-DSN-22-T1:d-lhist" className="mt-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3
          ref={(node) => node?.focus()}
          tabIndex={-1}
          className="text-lg font-semibold text-text-strong"
        >
          {title}
        </h3>
        <Button data-design-id="PG-DSN-22-T1:b-lhclose" onClick={onClose}>
          이력 닫기
        </Button>
      </div>
      <RecordHistoryPanel
        canWrite={canWrite}
        key={recordId}
        recordId={recordId}
        kind={KINDS[kind]}
        projectId={projectId}
        screen={designScreen(kind, new Map([...names, ...columns]))}
      />
    </section>
  );
}
