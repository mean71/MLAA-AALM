import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { valuesOf } from '../../foundation/records';
import { createTraceLink } from '../../trace';
import { HttpError } from '../../../shared/api/http-error';
import { useQ } from '../../../shared/api/queries.generated';
import { useRecord } from '../../../shared/api/use-record';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { useDecisionChoices } from '../api/decisions';
import { readDecisionValues, shownStatus, type IncomingReplace } from '../model/decisions';

/** 결정 사이의 관계 한 줄 — 이 결정에서 나갔거나(대체함 · 보완함) 이 결정으로 들어온(대체됨 · 보완됨) 링크 */
export interface DecisionRelation {
  id: string;
  kind: '대체' | '보완';
  direction: 'out' | 'in';
  /** 상대 결정 */
  otherId: string;
  /** 가리킨 조항(결정 전체면 없음) — 나간 링크면 상대의 조항, 들어온 링크면 이 결정의 조항 */
  clause?: string;
}

/** 이 결정의 살아 있는 대체 · 보완 링크(양방향) */
export function useDecisionRelations(recordId: string) {
  const out = useQ('Q-0023-05', {
    path: { record_id: recordId },
    query: { direction: 'out', page: 1, size: 50 },
  });
  const incoming = useQ('Q-0023-05', {
    path: { record_id: recordId },
    query: { direction: 'in', page: 1, size: 50 },
  });
  const relations: DecisionRelation[] = [];
  for (const [direction, query] of [
    ['out', out],
    ['in', incoming],
  ] as const) {
    for (const link of query.data?.items ?? []) {
      if (link.ended_at || (link.kind !== '대체' && link.kind !== '보완')) continue;
      const otherId = direction === 'out' ? link.to_id : link.from_id;
      if (!otherId || otherId === recordId) continue;
      relations.push({ id: link.id, kind: link.kind, direction, otherId, clause: link.to_clause });
    }
  }
  return {
    relations,
    loaded: out.data !== undefined && incoming.data !== undefined,
    isError: out.isError || incoming.isError,
    refetch: () => {
      void out.refetch();
      void incoming.refetch();
    },
  };
}

/** 이 결정을 대체한 링크만 — 조항의 대체 표시와 대체 표시 계산에 쓴다(결정 번호는 표가 따로 읽는다) */
export function incomingReplaces(relations: readonly DecisionRelation[]): IncomingReplace[] {
  return relations
    .filter((relation) => relation.direction === 'in' && relation.kind === '대체')
    .map((relation) => ({ id: relation.otherId, no: '', clause: relation.clause }));
}

/** 결정 하나의 번호와 제목 — 그 결정으로 가는 길 */
export function DecisionName({ projectId, recordId }: { projectId: string; recordId: string }) {
  const record = useRecord({ path: { record_id: recordId } }, { retry: false });
  if (record.isError && !record.data)
    return <span className="text-text-muted">볼 수 없는 결정</span>;
  if (!record.data) return <span>…</span>;
  return (
    <Link
      to={`/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(recordId)}`}
      className="text-text-link underline"
    >
      {(record.data.no + ' ' + (record.data.title ?? '')).trim()}
    </Link>
  );
}

/** 상대 결정의 지금 상태(제안 · 승인 · 반려 · 폐기) */
function DecisionStatus({ recordId }: { recordId: string }) {
  const record = useRecord({ path: { record_id: recordId } }, { retry: false });
  if (!record.data) return null;
  return (
    <>
      {shownStatus(
        readDecisionValues(valuesOf(record.data))['dec.status'],
        record.data.version,
        record.data.approved_version,
      )}
    </>
  );
}

/** 대체 관계 표 — 이 결정이 대체 · 보완한 결정과 이 결정을 대체 · 보완한 결정을 차례로 따라 연다 */
export function RelationsTable({
  projectId,
  relations,
}: {
  projectId: string;
  relations: readonly DecisionRelation[] | undefined;
}) {
  return (
    <DataTable<DecisionRelation>
      label="대체 관계"
      columns={[
        {
          key: 'direction',
          header: '방향',
          cell: (row) =>
            row.direction === 'out' ? `이 결정이 ${row.kind}함` : `이 결정을 ${row.kind}함`,
        },
        {
          key: 'decision',
          header: '결정',
          cell: (row) => <DecisionName projectId={projectId} recordId={row.otherId} />,
        },
        { key: 'kind', header: '관계', cell: (row) => row.kind },
        {
          key: 'clause',
          header: '조항',
          cell: (row) =>
            row.clause
              ? row.direction === 'out'
                ? `그 결정의 조항 ${row.clause}`
                : `이 결정의 조항 ${row.clause}`
              : '결정 전체',
        },
        {
          key: 'status',
          header: '그 결정의 상태',
          cell: (row) => <DecisionStatus recordId={row.otherId} />,
        },
      ]}
      rows={relations}
      rowKey={(row) => row.id}
      emptyText="다른 결정과 대체 · 보완 관계가 없습니다"
    />
  );
}

/**
 * 대체 · 보완 잇기 — 이 결정이 다른 결정(또는 그 조항 하나)을 대체하거나 보완한다고 잇는다. 이미 대체된 결정이나 조항을 고르면 알린다(막지는 않는다).
 * 한 결정에는 종류마다 링크 하나 — 결정 전체나 조항 하나를 가리킨다.
 */
export function SupersedeForm({
  projectId,
  recordId,
  version,
  onLinked,
}: {
  projectId: string;
  recordId: string;
  version: number;
  onLinked: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'대체' | '보완'>('대체');
  const [keyword, setKeyword] = useState('');
  const [target, setTarget] = useState('');
  const [clause, setClause] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const found = useDecisionChoices(projectId, keyword);
  const choices = found.data?.items.filter((row) => row.id !== recordId) ?? [];
  const picked = choices.find((row) => row.id === target);
  const detail = useRecord(
    { path: { record_id: target } },
    { enabled: target !== '', retry: false },
  );
  const clauses = readDecisionValues(valuesOf(detail.data))['dcl_lines'] ?? [];
  const alreadyReplaced =
    picked !== undefined &&
    (picked.superseded === '전부 대체' ||
      (clause !== '' && (picked.replaced_by ?? []).some((link) => link.clause === clause)));

  if (!open) {
    return (
      <div className="mb-4">
        <Button data-design-id="PG-DEC-03-T2:b-link" onClick={() => setOpen(true)}>
          대체 · 보완 잇기
        </Button>
      </div>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!picked) {
      setFailure('이을 결정을 골라 주세요');
      return;
    }
    setBusy(true);
    setFailure(null);
    key.current ??= crypto.randomUUID();
    createTraceLink(
      {
        fromId: recordId,
        fromVer: version,
        toId: picked.id,
        toVer: picked.version,
        kind,
        ...(clause ? { toClause: clause } : {}),
      },
      key.current,
    )
      .then(() => {
        key.current = null;
        setTarget('');
        setClause('');
        setOpen(false);
        onLinked();
      })
      .catch((error: unknown) => {
        if (error instanceof HttpError && error.status !== 0) key.current = null;
        setFailure(error instanceof HttpError && error.detail ? error.detail : '잇지 못했습니다');
      })
      .finally(() => setBusy(false));
  };
  return (
    <form
      aria-label="대체 · 보완 잇기"
      noValidate
      onSubmit={submit}
      className="mb-4 flex flex-col gap-2 rounded-card border border-surface-border p-3"
    >
      <h3 className="text-lg font-semibold text-text-strong">대체 · 보완 잇기</h3>
      {failure ? (
        <p role="alert" className="text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <SelectField
          data-design-id="PG-DEC-03-T2:f-kind"
          label="관계"
          value={kind}
          onChange={(event) => setKind(event.target.value as '대체' | '보완')}
        >
          <option value="대체">이 결정이 대체한다</option>
          <option value="보완">이 결정이 보완한다</option>
        </SelectField>
        <TextField
          label="결정 찾기"
          optional
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <SelectField
          data-design-id="PG-DEC-03-T2:f-to"
          label="이을 결정"
          value={target}
          onChange={(event) => {
            setTarget(event.target.value);
            setClause('');
          }}
        >
          <option value="">고르기</option>
          {choices.map((row) => (
            <option key={row.id} value={row.id}>
              {(row.no + ' ' + (row.title ?? '')).trim() +
                (row.superseded ? ` · ${row.superseded}` : '')}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="조항"
          value={clause}
          disabled={!picked}
          onChange={(event) => setClause(event.target.value)}
        >
          <option value="">결정 전체</option>
          {clauses.map((line) => (
            <option key={line['dcl.no']} value={line['dcl.no']}>
              {`조항 ${line['dcl.no']} — ${line['dcl.text'].slice(0, 30)}`}
            </option>
          ))}
        </SelectField>
        <Button type="submit" variant="primary" busy={busy}>
          잇기
        </Button>
        <Button disabled={busy} onClick={() => setOpen(false)}>
          닫기
        </Button>
      </div>
      {alreadyReplaced ? (
        <p role="note" className="text-md text-tone-warning-fg">
          이미 다른 결정이 대체한 {clause ? '조항' : '결정'}입니다 — 지금 유효한 결정을 가리키는지
          확인해 주세요
        </p>
      ) : null}
    </form>
  );
}
