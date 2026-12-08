import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { TextareaField, TextField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { runImport, useDataDesignRefresh, useModel } from '../api/data-design';
import { tablePath } from '../model/data-design';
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

/** 읽은 정의 글 — 이 창에만 둔다(서버에 저장하지 않음). 다른 탭 · 상세에 갔다 와도 남게 프로젝트마다 하나 */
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
 * 스키마 비교 — 실제 DB의 정의 글(DDL)을 붙여 넣거나 파일로 올려 읽고, 설계의 테이블 · 컬럼과 견준다. 읽은 글과 결과는 저장하지 않는다(열 때마다 셈).
 * 먼저 짝이 맞은 수 · 짝 없는 수를 보이고, 줄마다 같음 · 정의가 다름 · 설계에만 · DB에만으로 가른다. 설계 줄은 테이블 상세로 가서 그 자리에서 고친다.
 * DB에만 있는 테이블은 [설계로 들이기]로 초안(테이블 · 컬럼)을 만든다 — 휴지통에서 복원할 수 있다.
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
      setReadError('테이블 만들기 문을 찾지 못했습니다 — CREATE TABLE이 든 정의 글인지 봐 주세요');
      return;
    }
    const next = { name, schema };
    loaded.set(projectId, next);
    focusHeading.current = true;
    setCurrent(next);
    setText('');
    setPage(1);
  };

  if (!current) {
    return (
      <section aria-label="정의 가져오기" className="flex max-w-3xl flex-col gap-3">
        <h2 data-design-id="PG-DSN-21-D1:title" className="text-xl font-bold text-text-strong">
          스키마 비교
        </h2>
        <p data-design-id="PG-DSN-21-D1:d-note" className="text-md text-text-muted">
          실제 DB의 정의 글을 읽어 설계와 견줍니다. PostgreSQL이면{' '}
          <code>pg_dump --schema-only</code>의 글이나 변경 파일을 차례대로 이은 글을 붙여 넣습니다.
          읽은 글은 이 창에서 계산에만 쓰고 저장하지 않습니다.
        </p>
        <TextareaField
          label="정의 글(DDL)"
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
              aria-label="정의 파일 고르기"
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
    <section aria-label="스키마 비교" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold text-text-strong">
          스키마 비교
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
              aria-label="들이기 확인"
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
                들이기
              </Button>
              <Button data-design-id="PG-DSN-21-D1:b-cancel" onClick={() => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          ) : (
            <Button disabled={Boolean(importing)} onClick={() => setConfirming(true)}>
              {importing ?? `DB에만 있는 테이블 ${dbOnly.length}을(를) 설계로 들이기`}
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
      <DataTable<TableRow>
        label="스키마 비교 표"
        rows={result ? shown : undefined}
        rowKey={(row) => row.key}
        emptyText="맞는 줄이 없습니다 — 거르기를 풉니다"
        stack
        expandedRow={(row) => (open === row.key ? columnTable(row) : null)}
        paging={{ page, size: PAGE, total: rows.length, showRange: true, onPage: setPage }}
        columns={[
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
            cell: (row) => (row.overlap ? `${row.pairing}(컬럼 ${row.overlap})` : row.pairing),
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
