import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextareaField, TextField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { HttpError } from '../../../shared/api/http-error';
import {
  EditsStopped,
  runEdits,
  runImport,
  useDataDesignRefresh,
  useModel,
} from '../api/data-design';
import { tablePath } from '../model/data-design';
import {
  planFill,
  planPairs,
  schemaDiffers,
  untypedColumns,
  type WritePlan,
} from '../model/db-values';
import { parseDdl, type DbSchema } from '../model/ddl';
import { canWriteDesign } from '../model/forms';
import { planImport } from '../model/import';
import {
  compareSchema,
  PAIRINGS,
  VERDICTS,
  type ColumnDiff,
  type Pairing,
  type TableRow,
  type Verdict,
} from '../model/schema-compare';

const PAGE = 50;

/** 읽은 DDL — 이 창에만 둔다(서버에 저장하지 않음). 다른 탭 · 상세에 갔다 와도 남게 프로젝트마다 하나 */
const loaded = new Map<string, { name: string; schema: DbSchema }>();

const VERDICT_TONE: Record<Verdict, 'success' | 'warning' | 'info' | 'neutral'> = {
  같음: 'success',
  '정의가 다름': 'warning',
  설계에만: 'info',
  DB에만: 'neutral',
};

function Chips<T extends string>({
  label,
  values,
  counts,
  value,
  onChange,
}: {
  label: string;
  values: readonly T[];
  counts: Record<T, number>;
  value: T | '';
  onChange: (value: T | '') => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="text-md font-semibold text-text-muted">{label}</span>
      {values.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={value === item}
          onClick={() => onChange(value === item ? '' : item)}
          className={
            'flex items-center gap-2 rounded-full border px-3 py-1 text-md ' +
            (value === item
              ? 'border-brand-primary bg-state-selected text-text-strong'
              : 'border-surface-border bg-surface-raised text-text-muted hover:bg-state-hover')
          }
        >
          {item} <b className="text-text-strong">{counts[item]}</b>
        </button>
      ))}
    </div>
  );
}

/**
 * 설계 ↔ 실제 DB — 실제 DB의 DDL을 붙여 넣거나 파일로 올려 읽고, 설계의 테이블 · 컬럼과 견준다. 읽은 글과 결과는 저장하지 않는다(열 때마다 셈).
 * 먼저 짝이 맞은 수 · 짝 없는 수를 보이고, 줄마다 같음 · 정의가 다름 · 설계에만 · DB에만으로 가른다. 설계 줄은 테이블 상세로 가서 그 자리에서 고친다.
 * DB에만 있는 테이블은 [초안으로 가져오기]로 초안(테이블 · 컬럼)을 만든다 — 휴지통에서 복원할 수 있다.
 * 쓰기 권한이 있으면 추정 짝을 설계의 물리 이름으로 적고, 이름 짝의 형 미정 컬럼을 DB 값으로 채운다 — 그 자리 확인 줄의 [적기]에서 쓰고,
 * 값이 이미 있는 칸 · 승인본은 건드리지 않는다. 적은 뒤 설계를 다시 읽어 대조를 다시 계산한다.
 */
export function CompareTab({ projectId }: { projectId: string }) {
  const [current, setCurrent] = useState(() => loaded.get(projectId));
  const [text, setText] = useState('');
  const [readError, setReadError] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<Verdict | ''>('');
  const [pairing, setPairing] = useState<Pairing | ''>('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // DB 값 적기 — 고른 추정 짝(쪽을 넘겨도 남음) · 펴진 확인 줄 · 적는 중 · 결과
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [writing, setWriting] = useState<{ plan: WritePlan; text: string[] } | null>(null);
  const [writeBusy, setWriteBusy] = useState<string | null>(null);
  const [writeNote, setWriteNote] = useState<{
    ok: boolean;
    text: string;
    plan?: WritePlan;
  } | null>(null);
  const confirmLine = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const writeNoteLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (writeNote) writeNoteLine.current?.focus();
  }, [writeNote]);
  useEffect(() => {
    if (writing)
      confirmLine.current
        ?.querySelector<HTMLButtonElement>('[data-design-id="PG-DSN-21-D1:b-wsave"]')
        ?.focus();
  }, [writing]);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  useEffect(() => {
    if (current && focusHeading.current) {
      focusHeading.current = false;
      heading.current?.focus();
    }
  }, [current]);
  const canWrite = canWriteDesign(useProjectPermissions(projectId).data);
  const refresh = useDataDesignRefresh(projectId);
  const model = useModel(projectId, undefined, '모두', Boolean(current));
  const result = useMemo(
    () =>
      current && model.data
        ? compareSchema(model.data.tables, model.data.columns, current.schema)
        : undefined,
    [current, model.data],
  );

  const read = (name: string, body: string) => {
    setReadError(null);
    setNote(null);
    const schema = parseDdl(body);
    if (!schema.tables.length) {
      setReadError('테이블 만들기 문을 찾지 못했습니다 — CREATE TABLE이 든 DDL인지 봐 주세요');
      return;
    }
    const next = { name, schema };
    setPicked(new Set());
    setWriting(null);
    setWriteNote(null);
    loaded.set(projectId, next);
    focusHeading.current = true;
    setCurrent(next);
    setText('');
    setPage(1);
  };

  if (!current) {
    return (
      <section aria-label="DDL 가져오기" className="flex max-w-3xl flex-col gap-3">
        <h2 data-design-id="PG-DSN-21-D1:title" className="text-xl font-bold text-text-strong">
          설계 ↔ 실제 DB
        </h2>
        <p data-design-id="PG-DSN-21-D1:d-note" className="text-md text-text-muted">
          실제 DB의 DDL을 읽어 설계와 견줍니다. PostgreSQL이면 <code>pg_dump --schema-only</code>의
          글이나 변경 파일을 차례대로 이은 글을 붙여 넣습니다. 읽은 글은 이 창에서 계산에만 쓰고
          저장하지 않습니다.
        </p>
        <TextareaField
          label="DDL"
          rows={10}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="font-mono"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-design-id="PG-DSN-21-D1:b-read"
            variant="primary"
            disabled={!text.trim()}
            onClick={() => read('붙여 넣은 글', text)}
          >
            읽기
          </Button>
          <label className="text-md text-text-muted">
            또는 파일(.sql){' '}
            <input
              data-design-id="PG-DSN-21-D1:f-file"
              type="file"
              accept=".sql,.txt,text/plain"
              aria-label="파일 고르기"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void file.text().then((body) => read(file.name, body));
              }}
            />
          </label>
        </div>
        {readError ? (
          <p role="alert" className="text-md text-tone-danger-fg">
            {readError}
          </p>
        ) : null}
      </section>
    );
  }

  if (model.isError && !model.data)
    return (
      <ErrorState
        error={model.error}
        title="설계를 불러오지 못했습니다"
        onRetry={() => void model.refetch()}
        retrying={model.isFetching}
      />
    );

  const rows = (result?.rows ?? []).filter(
    (row) =>
      (!verdict || row.verdict === verdict) &&
      (!pairing || row.pairing === pairing) &&
      (!keyword.trim() ||
        `${row.designNo ?? ''} ${row.designName ?? ''} ${row.dbKey ?? ''}`
          .toLowerCase()
          .includes(keyword.trim().toLowerCase())),
  );
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const counts = result?.counts;
  const paired = counts ? counts['이름 짝'] + counts['추정 짝'] : 0;
  const dbOnly = (result?.rows ?? []).filter((row) => row.verdict === 'DB에만');
  const plan = () =>
    planImport(
      dbOnly.map((row) => current.schema.tables.find((t) => t.key === row.dbKey)!),
      (model.data?.columns ?? []).flatMap((column) => {
        const table = model.data?.tables.find((t) => t.id === column.field_values?.['col.table']);
        const tableName = table?.field_values?.['tbl.pname'];
        const columnName = column.field_values?.['col.pname'];
        return tableName && columnName
          ? [
              {
                id: column.id,
                table: String(tableName).toLowerCase(),
                column: String(columnName).toLowerCase(),
              },
            ]
          : [];
      }),
    );

  const startImport = async () => {
    const work = plan();
    setConfirming(false);
    setNote(null);
    setImporting('들이는 중…');
    try {
      const done = await runImport(projectId, work, (n, all) =>
        setImporting(`들이는 중… ${n} / ${all}`),
      );
      setNote({
        ok: true,
        text: `테이블 ${work.tables} · 컬럼 ${work.columns}을 초안으로 들였습니다(기록 ${done.saved} · 외래 키 ${done.linked})${
          work.unlinked.length ? ` — 잇지 못한 외래 키 ${work.unlinked.length}` : ''
        }`,
      });
      void refresh();
    } catch (error) {
      setNote({
        ok: false,
        text: `들이지 못했습니다 — ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setImporting(null);
    }
  };

  // DB 값 적기 — 쓰기 권한이 있을 때만. 추정 짝은 짝 적기, 이름 짝의 형 미정 컬럼은 채우기
  const designTables = model.data?.tables ?? [];
  const tableOf = (row: TableRow) => designTables.find((t) => t.id === row.designId);
  const dbOf = (row: TableRow) => current.schema.tables.find((t) => t.key === row.dbKey);
  const pickable = (row: TableRow) =>
    row.pairing === '추정 짝' && !schemaDiffers(tableOf(row), dbOf(row));
  const pickedRows = (result?.rows ?? []).filter((row) => picked.has(row.key) && pickable(row));
  const untyped =
    canWrite && result ? untypedColumns(result, model.data?.columns ?? [], current.schema) : [];
  const writeOn = canWrite && Boolean(result) && !writeBusy;
  const togglePick = (row: TableRow) => {
    const next = new Set(picked);
    if (next.has(row.key)) next.delete(row.key);
    else next.add(row.key);
    setPicked(next);
  };
  /** 승인본을 뺀 수와 다음 걸음 — 그 테이블 상세(있는 화면)에서 변경 요청으로 바꾼다 */
  const approvedLine = (plan: WritePlan) =>
    plan.approved ? (
      <span>
        {`승인된 ${plan.approved}건은 변경 요청으로 바꿉니다 — 이번에 적지 않음. 테이블 상세에서: `}
        {plan.approvedTables.map((id, index) => {
          const owner = designTables.find((t) => t.id === id);
          return (
            <span key={id}>
              {index ? ' · ' : ''}
              <Link
                to={tablePath('/projects/' + encodeURIComponent(projectId), id)}
                className="text-text-link underline"
              >
                {owner
                  ? `${owner.no} ${owner.field_values?.['tbl.lname'] || owner.title || ''}`
                  : id}
              </Link>
            </span>
          );
        })}
      </span>
    ) : null;
  const openPairs = (rows: readonly TableRow[], from: HTMLElement) => {
    const plan = planPairs(rows, designTables, current.schema);
    const one = rows.length === 1 ? rows[0] : undefined;
    const renames = plan.renames.map((r) => `${r.from} → ${r.to}`);
    opener.current = from;
    setWriteNote(null);
    setWriting({
      plan,
      text: [
        one
          ? `설계 테이블 ${one.designName}의 물리 이름을 ${one.dbKey}(으)로 적습니다(새 버전)`
          : `추정 짝 ${rows.length} — 설계 테이블 ${plan.tables}의 물리 이름(스키마가 비어 있으면 스키마도)을 DB 이름으로 적습니다(새 버전)`,
        ...(renames.length ? [`옛 이름 → 새 이름: ${renames.join(' · ')}`] : []),
      ],
    });
  };
  const openFill = (from: HTMLElement) => {
    const plan = planFill(result!, model.data?.columns ?? [], current.schema);
    opener.current = from;
    setWriteNote(null);
    setWriting({
      plan,
      text: [
        `형 미정 ${plan.types}칸을 DB 형으로 채웁니다${
          plan.defaults ? `(기본값이 빈 칸 ${plan.defaults}도 DB 기본값으로)` : ''
        }. 값이 이미 있는 칸은 바꾸지 않습니다 — 컬럼 기록 ${plan.columns}개에 새 버전`,
      ],
    });
  };
  const closeWriting = () => {
    setWriting(null);
    opener.current?.focus();
  };
  const startWrite = async () => {
    if (!writing) return;
    const { plan } = writing;
    setWriting(null);
    setWriteNote(null);
    setWriteBusy('적는 중…');
    try {
      await runEdits(projectId, plan.batches, (n, all) => setWriteBusy(`적는 중… ${n} / ${all}`));
      setPicked(new Set());
      setWriteNote({
        ok: true,
        text: `적었습니다 — 테이블 ${plan.tables} · 컬럼 ${plan.columns}(새 버전)`,
        plan,
      });
      await refresh();
    } catch (error) {
      const stopped = error instanceof EditsStopped ? error : undefined;
      const reason = stopped ? stopped.reason : error;
      const saved = stopped?.saved ?? 0;
      const conflict = reason instanceof HttpError && reason.status === 409;
      const detail =
        reason instanceof HttpError
          ? (reason.detail ?? reason.title)
          : reason instanceof Error
            ? reason.message
            : String(reason);
      setWriteNote({
        ok: false,
        text:
          (conflict
            ? '다른 사람이 먼저 고쳤습니다 — 설계를 새로 읽은 뒤 다시 적어 주세요'
            : `적지 못했습니다 — ${detail}`) +
          (saved ? ` · 앞 묶음에서 이미 적은 기록 ${saved}` : ''),
      });
      if (conflict || saved) await refresh();
    } finally {
      setWriteBusy(null);
    }
  };

  const columnTable = (row: TableRow) => (
    <DataTable<ColumnDiff>
      label={`${row.designName || row.dbKey} 컬럼 대조`}
      rows={row.columns}
      rowKey={(c) => `${c.designId ?? 'db'}:${c.name}`}
      emptyText="컬럼이 없습니다"
      columns={[
        {
          key: 'v',
          header: '가름',
          cell: (c) => <StatusBadge tone={VERDICT_TONE[c.verdict]}>{c.verdict}</StatusBadge>,
        },
        { key: 'n', header: '컬럼', className: 'font-mono', cell: (c) => c.name },
        {
          key: 'd',
          header: '다른 것',
          className: 'min-w-64',
          cell: (c) => [...c.diffs, ...(c.notes ?? [])].join(' · '),
        },
      ]}
    />
  );

  return (
    <section aria-label="설계 ↔ 실제 DB" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold text-text-strong">
          설계 ↔ 실제 DB
        </h2>
        <span data-design-id="PG-DSN-21-D1:t-skip" className="text-md text-text-muted">
          {current.name} — 테이블 {current.schema.tables.length} · 읽은 문{' '}
          {current.schema.statements} · 건너뛴 문 {current.schema.skipped}
          {current.schema.problems.length
            ? ` · 읽지 못한 문 ${current.schema.problems.length}`
            : ''}
        </span>
        <Button
          variant="text"
          onClick={() => {
            loaded.delete(projectId);
            setCurrent(undefined);
            setNote(null);
            setPicked(new Set());
            setWriting(null);
            setWriteNote(null);
          }}
        >
          다른 글 읽기
        </Button>
      </div>
      {counts ? (
        <p
          data-design-id="PG-DSN-21-D1:n-sum"
          role="status"
          className="rounded-md border border-surface-border bg-surface-raised px-3 py-2 text-lg"
        >
          짝이 맞은 테이블 <b>{paired}</b>(이름 짝 {counts['이름 짝']} · 추정 짝 {counts['추정 짝']}
          ) · 짝 없는 테이블 <b>{counts['짝 없음']}</b>(설계에만 {counts['설계에만']} · DB에만{' '}
          {counts['DB에만']})
          <span className="ml-2 text-md text-text-muted">
            짝 가운데 같음 {counts['같음']} · 정의가 다름 {counts['정의가 다름']} — 컬럼 같음{' '}
            {result!.columns['같음']} · 정의가 다름 {result!.columns['정의가 다름']} · 설계에만{' '}
            {result!.columns['설계에만']} · DB에만 {result!.columns['DB에만']}
          </span>
        </p>
      ) : (
        <p className="text-md text-text-muted">설계를 읽는 중…</p>
      )}
      {canWrite && dbOnly.length ? (
        <div data-design-id="PG-DSN-21-D1:t-add" className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <div
              role="group"
              aria-label="초안으로 가져오기"
              className="flex flex-wrap items-center gap-2 rounded-md border border-tone-warning-border bg-tone-warning-bg p-2 text-md"
            >
              <span>
                DB에만 있는 테이블 {dbOnly.length}을(를) 설계 초안(테이블 · 컬럼)으로 만듭니다 —
                휴지통에서 복원할 수 있습니다
              </span>
              <Button
                data-design-id="PG-DSN-21-D1:b-save"
                variant="primary"
                onClick={() => void startImport()}
              >
                초안으로 가져오기
              </Button>
              <Button data-design-id="PG-DSN-21-D1:b-cancel" onClick={() => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          ) : (
            <Button disabled={Boolean(importing)} onClick={() => setConfirming(true)}>
              {importing ?? `DB에만 있는 테이블 ${dbOnly.length}을(를) 초안으로 가져오기`}
            </Button>
          )}
        </div>
      ) : null}
      {note ? (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
          {note.text}
        </p>
      ) : null}
      {counts ? (
        <div className="flex flex-col gap-2">
          <Chips
            label="가름"
            values={VERDICTS}
            counts={counts}
            value={verdict}
            onChange={(value) => {
              setVerdict(value);
              setPage(1);
            }}
          />
          <Chips
            label="짝"
            values={PAIRINGS}
            counts={counts}
            value={pairing}
            onChange={(value) => {
              setPairing(value);
              setPage(1);
            }}
          />
          <div className="w-72">
            <TextField
              label="테이블 찾기"
              value={keyword}
              maxLength={200}
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
      ) : null}
      {canWrite && result && (pickedRows.length || untyped.length || writing || writeBusy) ? (
        <div className="flex flex-wrap items-center gap-2">
          {writing ? (
            <div
              ref={confirmLine}
              role="group"
              aria-label="적기 확인"
              className="flex flex-wrap items-center gap-2 rounded-md border border-tone-warning-border bg-tone-warning-bg p-2 text-md"
            >
              <span className="flex flex-col">
                {writing.plan.batches.length
                  ? writing.text.map((line) => <span key={line}>{line}</span>)
                  : null}
                {approvedLine(writing.plan)}
              </span>
              <Button
                data-design-id="PG-DSN-21-D1:b-wsave"
                variant="primary"
                disabled={!writing.plan.batches.length}
                onClick={() => void startWrite()}
              >
                적기
              </Button>
              <Button data-design-id="PG-DSN-21-D1:b-wcancel" onClick={closeWriting}>
                그만두기
              </Button>
            </div>
          ) : (
            <>
              {pickedRows.length ? (
                <Button
                  data-design-id="PG-DSN-21-D1:b-pairs"
                  disabled={!writeOn}
                  onClick={(event) => openPairs(pickedRows, event.currentTarget)}
                >
                  {`고른 짝 ${pickedRows.length}을(를) 설계에 적기`}
                </Button>
              ) : null}
              {untyped.length ? (
                <Button
                  data-design-id="PG-DSN-21-D1:b-fill"
                  disabled={!writeOn}
                  onClick={(event) => openFill(event.currentTarget)}
                >
                  {`형 미정 ${untyped.length}칸을 DB 값으로 채우기`}
                </Button>
              ) : null}
              {writeBusy ? (
                <span role="status" className="text-md text-text-muted">
                  {writeBusy}
                </span>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {writeNote ? (
        <p
          ref={writeNoteLine}
          tabIndex={-1}
          role={writeNote.ok ? 'status' : 'alert'}
          className={writeNote.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg'}
        >
          {writeNote.text}
          {writeNote.plan?.approved ? (
            <span className="block text-text-strong">{approvedLine(writeNote.plan)}</span>
          ) : null}
        </p>
      ) : null}
      <DataTable<TableRow>
        label="설계 ↔ 실제 DB 표"
        rows={result ? shown : undefined}
        rowKey={(row) => row.key}
        emptyText="맞는 줄이 없습니다 — 거르기를 풉니다"
        stack
        expandedRow={(row) => (open === row.key ? columnTable(row) : null)}
        paging={{ page, size: PAGE, total: rows.length, showRange: true, onPage: setPage }}
        columns={[
          ...(canWrite && counts?.['추정 짝']
            ? [
                {
                  key: 'pick',
                  header: '고름',
                  cell: (row: TableRow) =>
                    row.pairing !== '추정 짝' ? (
                      ''
                    ) : pickable(row) ? (
                      <input
                        type="checkbox"
                        data-design-id="PG-DSN-21-D1:f-pick"
                        aria-label={`${row.designName} ↔ ${row.dbKey} 짝 고르기`}
                        checked={picked.has(row.key)}
                        disabled={!writeOn || Boolean(writing)}
                        onChange={() => togglePick(row)}
                      />
                    ) : (
                      <span className="text-md text-text-muted">
                        스키마가 다름 — 테이블 상세에서 고침
                      </span>
                    ),
                },
              ]
            : []),
          {
            key: 'v',
            header: '가름',
            cell: (row) => (
              <StatusBadge tone={VERDICT_TONE[row.verdict]}>{row.verdict}</StatusBadge>
            ),
          },
          {
            key: 'p',
            header: '짝',
            className: 'whitespace-nowrap',
            cell: (row) => (
              <span className="flex items-center gap-2">
                {row.overlap ? `${row.pairing}(컬럼 ${row.overlap})` : row.pairing}
                {canWrite && pickable(row) ? (
                  <Button
                    data-design-id="PG-DSN-21-D1:b-pair"
                    variant="text"
                    disabled={!writeOn || Boolean(writing)}
                    aria-label={`${row.designName}을(를) ${row.dbKey}(으)로 적기`}
                    onClick={(event) => {
                      setPicked(new Set([row.key]));
                      openPairs([row], event.currentTarget);
                    }}
                  >
                    이 짝으로 적기
                  </Button>
                ) : null}
              </span>
            ),
          },
          {
            key: 'd',
            header: '설계 테이블',
            className: 'min-w-48',
            cell: (row) =>
              row.designId ? (
                <Link
                  to={tablePath('/projects/' + encodeURIComponent(projectId), row.designId)}
                  className="text-text-link underline"
                >
                  {row.designNo} {row.designName}
                </Link>
              ) : (
                ''
              ),
          },
          {
            key: 'db',
            header: 'DB 테이블',
            className: 'font-mono',
            cell: (row) => row.dbKey ?? '',
          },
          {
            key: 'diff',
            header: '다른 것',
            className: 'min-w-48',
            cell: (row) => row.diffs.join(' · '),
          },
          {
            key: 'cols',
            header: '컬럼',
            cell: (row) => (
              <Button
                variant="text"
                aria-expanded={open === row.key}
                aria-label={`${row.designName || row.dbKey} 컬럼 ${open === row.key ? '접기' : '보기'}`}
                onClick={() => setOpen(open === row.key ? null : row.key)}
              >
                {open === row.key ? '접기' : `보기 ${row.columns.length}`}
              </Button>
            ),
          },
        ]}
      />
    </section>
  );
}
