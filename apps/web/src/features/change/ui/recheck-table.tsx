import { useRecord } from '../../../shared/api/use-record';
import { Link } from 'react-router';

import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import type { Recheck } from '../api/rechecks';

/** 목록이 이미 실어 준 기록의 이름 — 있으면 기록을 따로 읽지 않는다 */
export interface KnownRecord {
  no?: string;
  title?: string;
  kind?: string;
}

/** 재확인 줄이 실어 온 원인 기록 · 영향받은 기록의 이름 */
export function knownCause(item: Recheck): KnownRecord {
  return { no: item.cause_no, title: item.cause_title, kind: item.kind };
}
export function knownTarget(item: Recheck): KnownRecord {
  return { no: item.target_no, title: item.target_title, kind: item.target_kind };
}

/**
 * 기록의 번호와 제목 — 요구면 그 상세로 잇는다.
 * 목록이 이름을 실어 줬으면(known) 그것으로 그리고, 없을 때만 기록을 읽는다.
 */
export function RecordLabel({
  projectId,
  recordId,
  known,
}: {
  projectId: string;
  recordId: string;
  known?: KnownRecord;
}) {
  const given = known?.no ? known : undefined;
  const record = useRecord(
    { path: { record_id: recordId } },
    { retry: false, enabled: !given && !!recordId },
  );
  const shown = given ?? record.data;
  if (!shown) {
    return <span>{record.isError ? t('chg.target.hidden') : '…'}</span>;
  }
  const label = `${shown.no ?? ''} ${shown.title ?? ''}`.trim();
  return shown.kind === '요구' ? (
    <Link
      to={`/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(recordId)}`}
      className="text-text-link underline"
    >
      {label}
    </Link>
  ) : (
    <span>{label}</span>
  );
}

/** 재확인 대상의 상태 — 열려 있거나, 닫혔으면 해결 유형 */
export function RecheckState({ item }: { item: Recheck }) {
  return item.close ? (
    <StatusBadge tone="neutral">{item.close}</StatusBadge>
  ) : (
    <StatusBadge tone="warning">{t('recheck.open')}</StatusBadge>
  );
}

type Row = Recheck & { key: string };

/**
 * 재확인 대상 표 — 원인 기록(바뀐 버전) → 영향받은 기록(기대던 버전) · 경로 · 상태 · 닫은 사람.
 * 닫기는 여기서 하지 않는다(읽기만).
 */
export function RecheckTable({
  projectId,
  items,
  label,
  cause = true,
  emptyText,
}: {
  projectId: string;
  items: readonly Recheck[] | undefined;
  label: string;
  /** 원인 기록 열을 보인다 — 한 원인에서 낳은 것만 보일 때는 뺀다 */
  cause?: boolean;
  emptyText: string;
}) {
  const people = useProjectPeople(projectId);
  const columns: Column<Row>[] = [
    ...(cause
      ? [
          {
            key: 'cause',
            header: t('recheck.col.cause'),
            cell: (row: Row) => (
              <RecordLabel
                projectId={projectId}
                recordId={row.cause_rec_id ?? ''}
                known={knownCause(row)}
              />
            ),
          },
          {
            key: 'causeVer',
            header: t('recheck.col.causeVer'),
            cell: (row: Row) => <span className="font-mono">{row.cause_ver}</span>,
          },
        ]
      : []),
    {
      key: 'target',
      header: t('recheck.col.target'),
      cell: (row) => (
        <RecordLabel
          projectId={projectId}
          recordId={row.target_id ?? ''}
          known={knownTarget(row)}
        />
      ),
    },
    {
      key: 'targetVer',
      header: t('recheck.col.targetVer'),
      cell: (row) => <span className="font-mono">{row.target_ver}</span>,
    },
    { key: 'via', header: t('recheck.col.via'), cell: (row) => row.via_kind },
    { key: 'state', header: t('chg.col.status'), cell: (row) => <RecheckState item={row} /> },
    {
      key: 'by',
      header: t('recheck.col.by'),
      cell: (row) =>
        row.by_id ? (
          personLabel(people, row.by_id)
        ) : (
          <span className="text-text-muted">{t('audit.none')}</span>
        ),
    },
  ];
  return (
    <DataTable
      label={label}
      columns={columns}
      rows={items?.map((item, index) => ({ ...item, key: String(index) }))}
      rowKey={(row) => row.key}
      emptyText={emptyText}
    />
  );
}
