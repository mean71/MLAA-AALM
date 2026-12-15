import { useRef, useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { Button } from '../../../shared/ui/base/button';
import { TextareaField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { proposeDesignChange } from '../api/change-request';
import {
  changeRows,
  MAX_TARGETS,
  proposalTargets,
  type ChangeRow,
  type StagedChange,
} from '../model/change-request';
import type { Names } from '../model/forms';

/**
 * 「변경 요청 편집」의 옆 패널 — 승인본 테이블 · 컬럼에서 담은 바뀜(기록 · 칸 · 앞 값 → 새 값)과 올리는 까닭을 보이고,
 * [올리기]로 변경 요청 한 건(대상 = 바뀐 기록)을 만든다. 담는 일은 테이블 칸 · 컬럼 표의 편집 패널이 한다.
 */
export function ChangeRequestPanel({
  projectId,
  staged,
  names,
  editTable,
  onSubmitted,
  onCancel,
}: {
  projectId: string;
  staged: readonly StagedChange[];
  names: Names;
  /** 테이블이 승인본이면 그 칸을 담는 편집을 연다(없으면 단추를 두지 않음) */
  editTable?: () => void;
  onSubmitted: (changeRequestId: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const requestKey = useRef<string | null>(null);
  const rows = changeRows(staged, names);
  const plan = proposalTargets(staged);
  const records = new Set(staged.map((item) => item.id)).size;

  const submit = async () => {
    if (!plan.ok) {
      setFailure(
        plan.reason === 'too-many'
          ? `한 번에 ${MAX_TARGETS}개 기록까지 올립니다 — 지금 ${plan.count}개입니다. 나눠 올리세요`
          : '바뀐 것이 없습니다',
      );
      return;
    }
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const id = await proposeDesignChange(projectId, plan.targets, reason, requestKey.current);
      requestKey.current = null;
      onSubmitted(id);
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      const shape = error instanceof HttpError ? problemShape(error) : null;
      setFailure(
        shape === 'stale-version'
          ? '그 사이 다른 사람이 이 테이블이나 컬럼을 고쳤습니다 — 그만두고 새로 불러온 뒤 다시 담아 주세요'
          : shape === 'action-blocked'
            ? '변경 요청을 올릴 권한이 없습니다'
            : error instanceof HttpError && error.detail
              ? error.detail
              : '변경 요청을 올리지 못했습니다 — 다시 시도해 주세요',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      aria-label="변경 요청으로 올리기"
      data-design-id="PG-DSN-22:b-cr"
      className="mb-4 flex flex-col gap-3 rounded-card border border-tone-info-border bg-surface-raised p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold text-text-strong">변경 요청 편집</h2>
        <p className="text-md text-text-muted">
          승인본은 바로 고치지 않습니다 — 테이블 칸과 승인된 컬럼을 편집하면 여기에 담기고,
          [올리기]로 변경 요청 한 건이 됩니다. 승인되기 전에는 지금 모습 그대로입니다. 설명과 컬럼
          더하기 · 지우기는 담지 않습니다.
        </p>
      </div>
      {editTable ? (
        <div>
          <Button onClick={editTable}>테이블 칸 편집</Button>
        </div>
      ) : null}
      <DataTable<ChangeRow>
        label="바뀌는 것"
        rows={rows}
        rowKey={(row) => row.key}
        emptyText="아직 담은 바뀜이 없습니다 — 테이블 칸이나 컬럼 표의 [편집]으로 고치세요"
        stack
        columns={[
          {
            key: 'record',
            header: '기록',
            className: 'font-semibold text-text-strong',
            cell: (row) => row.record,
          },
          { key: 'field', header: '칸', cell: (row) => row.field },
          { key: 'before', header: '앞 값', cell: (row) => row.before },
          {
            key: 'after',
            header: '새 값',
            className: 'font-semibold text-text-strong',
            cell: (row) => row.after,
          },
        ]}
      />
      <p className="text-md text-text-muted">
        {rows.length
          ? `기록 ${records}개 · 칸 ${rows.length}개가 변경 요청 한 건에 담깁니다`
          : '담은 바뀜 0'}
      </p>
      <TextareaField
        label="올리는 까닭"
        optional
        maxLength={4000}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      {failure ? (
        <p role="alert" className="text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      {asking ? (
        <div
          role="group"
          aria-label="담은 바뀜을 버릴까요"
          className="flex flex-col gap-2 rounded-lg border border-tone-warning-border bg-tone-warning-bg p-3"
        >
          <p>담은 바뀜 {rows.length}개를 버립니다 — 기록은 그대로입니다</p>
          <div className="flex gap-2">
            <Button variant="danger" onClick={onCancel}>
              버리기
            </Button>
            <Button onClick={() => setAsking(false)}>계속 고치기</Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={busy || rows.length === 0}
          onClick={() => void submit()}
        >
          올리기
        </Button>
        <Button disabled={busy} onClick={() => (rows.length ? setAsking(true) : onCancel())}>
          그만두기
        </Button>
      </div>
    </aside>
  );
}
