import { useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

import { useQ } from '../../../shared/api/queries.generated';
import { Button } from '../../../shared/ui/base/button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { SelectField } from '../../../shared/ui/base/select-field';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { RelationGraph } from '../../../shared/ui/relation-graph';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { useAllRecords, useModel, useStoreRecords } from '../api/data-design';
import { subjectMap, type ConstraintRecord, type IndexRecord } from '../model/data-design';
import {
  BASIS,
  buildDocument,
  CHAPTERS,
  toMarkdown,
  type Block,
  type ChapterId,
  type StoreInfo,
} from '../model/design-document';
import { DocumentPicker } from './document-picker';
import { erdNotation } from './erd-notation';

/** 화면에 먼저 보여 주는 줄 수 — 인쇄할 때는 전부 펼친다 */
const ROWS = 30;

const th = 'border border-paper-border bg-paper-header-bg px-2 py-1 text-left font-semibold';
const td = 'border border-paper-border px-2 py-1 align-top';

function Grid({ label, head, rows }: { label: string; head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table aria-label={label} className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {head.map((name) => (
              <th key={name} scope="col" className={th}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="break-inside-avoid">
              {row.length === 1 ? (
                <th colSpan={head.length} scope="colgroup" className={th}>
                  {row[0]}
                </th>
              ) : (
                row.map((value, at) => (
                  <td key={at} className={td}>
                    {value}
                  </td>
                ))
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ block, full, about }: { block: Block; full: boolean; about: string }) {
  const [more, setMore] = useState(false);
  if (block.kind === 'none') return <p className="text-sm">없음</p>;
  if (block.kind === 'figure') {
    const { figure } = block;
    return (
      <figure aria-label={figure.name} className="flex flex-col gap-1">
        <figcaption className="text-sm">
          <b>{figure.name}</b> · {about}
          {figure.plain ? '' : ' · 범례: 까마귀발 = 여럿, 점선 = 비식별 관계'}
        </figcaption>
        {/* 관계망은 화면 색을 그대로 쓴다 — 종이 글자색을 물려받으면 어두운 테마에서 단추 글자가 안 보인다 */}
        <div className="text-text-default">
          <RelationGraph
            title={figure.name + ' ERD'}
            nodes={figure.boxes}
            edges={figure.lines}
            bands={figure.bands}
            wrap={4}
            {...(figure.plain ? {} : { notation: erdNotation })}
            selected={null}
            onSelect={() => undefined}
          />
        </div>
      </figure>
    );
  }
  const all = full || more;
  return (
    <>
      <Grid
        label={block.label}
        head={block.head}
        rows={all ? block.rows : block.rows.slice(0, ROWS)}
      />
      {!all && block.rows.length > ROWS ? (
        <div className="print:hidden">
          <Button onClick={() => setMore(true)}>
            {block.label} {block.rows.length - ROWS}줄 더 보기
          </Button>
        </div>
      ) : null}
    </>
  );
}

/**
 * 문서 탭 — 「데이터베이스 설계서」 한 부. 왼쪽에서 넣을 장과 범위를 고르면 오른쪽 종이에 모아 보인다. 화면의 표와 같은 기록에서 만들고, 인쇄와
 * Markdown이 같은 장 차례 · 같은 열을 쓴다. 다른 내보내기 도구는 화면 자리(라우트)가 엮어 넘긴다.
 */
export function DocumentsTab({
  projectId,
  orgName,
  tools,
  sign,
}: {
  projectId: string;
  orgName: string;
  tools?: (projectName: string) => ReactNode;
  /** 공용 문서 보기의 승인란 */
  sign?: ReactNode;
}) {
  const [include, setInclude] = useState<ReadonlySet<ChapterId>>(
    () => new Set(CHAPTERS.filter((chapter) => chapter.on).map((chapter) => chapter.id)),
  );
  const [store, setStore] = useState('');
  const [area, setArea] = useState('');
  const [full, setFull] = useState(false);
  const model = useModel(projectId, undefined, '모두');
  const form = useQ('Q-0046-01', { path: { project_id: projectId, form: '테이블 정의서' } });
  const constraints = useAllRecords<ConstraintRecord>(projectId, '테이블 제약');
  const indexes = useAllRecords<IndexRecord>(projectId, '색인');
  const storeIds = [
    ...new Set((model.data?.tables ?? []).map((t) => t.field_values?.['tbl.store'] ?? '')),
  ]
    .filter(Boolean)
    .sort();
  const storeRecords = useStoreRecords(storeIds);

  // 브라우저의 인쇄(Ctrl+P)로 열어도 전부 펼친 채로 찍힌다
  useEffect(() => {
    const open = () => flushSync(() => setFull(true));
    window.addEventListener('beforeprint', open);
    return () => window.removeEventListener('beforeprint', open);
  }, []);

  const failed = [model, form, constraints, indexes].find((query) => query.isError && !query.data);
  if (failed) {
    return (
      <ErrorState
        error={failed.error}
        title="문서를 만들지 못했습니다"
        onRetry={() => void failed.refetch()}
        retrying={failed.isFetching}
      />
    );
  }
  if (!model.data || !form.data || !constraints.data || !indexes.data) {
    return (
      <div role="status" aria-label="문서를 만드는 중">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  const stores: StoreInfo[] = storeIds.map((id, i) => {
    const record = storeRecords[i]?.data;
    const values = (
      record as { field_values?: { 'ael.tech'?: string; 'ael.phase'?: string } } | undefined
    )?.field_values;
    return {
      id,
      name: record?.title ?? record?.no ?? (storeRecords[i]?.isError ? '읽지 못함' : '…'),
      description: record?.description ?? '',
      tech: values?.['ael.tech'] ?? '',
      phase: values?.['ael.phase'] ?? '',
    };
  });
  const { tables, columns, relations } = model.data;
  const areas = subjectMap(tables, relations).subjects.map((subject) => subject.name);
  const document = buildDocument(
    {
      projectName: form.data.project_name,
      orgName,
      tables,
      columns,
      relations,
      constraints: constraints.data,
      indexes: indexes.data,
      stores,
    },
    { include, store, area: areas.includes(area) ? area : '' },
  );
  const cover = include.has('cover');
  const projectName = form.data.project_name;

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([toMarkdown(document, cover)], { type: 'text/markdown;charset=utf-8' }),
    );
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `${projectName} 데이터베이스 설계서.md`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const print = () => {
    flushSync(() => setFull(true));
    window.print();
  };
  const scope = document.cover.pairs.find(([name]) => name === '범위')?.[1] ?? '전체';
  const about = `${stores.map((item) => item.name).join(' · ') || '저장 위치 미정'} · 조회 ${new Date(form.data.generated_at).toLocaleString('ko-KR')}`;

  return (
    <div className="grid items-start gap-4 wide:grid-cols-[15rem_minmax(0,1fr)] print:block">
      <aside aria-label="문서 도구" className="flex flex-col gap-4 print:hidden">
        <header className="flex flex-col gap-2">
          <h2 className="text-xl font-bold text-text-strong">데이터베이스 설계서</h2>
          <p>
            <StatusBadge tone="warning">검토본 — 확정 아님</StatusBadge>
          </p>
        </header>
        <DocumentPicker />
        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-md">
          <dt className="text-text-muted">범위</dt>
          <dd className="text-text-strong">{scope}</dd>
          <dt className="text-text-muted">버전</dt>
          <dd className="text-text-strong">지금 값</dd>
        </dl>
        {stores.length > 1 ? (
          <SelectField label="저장 위치" value={store} onChange={(e) => setStore(e.target.value)}>
            <option value="">전체</option>
            {stores.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <SelectField label="주제 영역" value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">전체</option>
          {areas.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap gap-2">
          <Button onClick={print}>인쇄 미리보기</Button>
          <Button onClick={download}>Markdown</Button>
        </div>
        {tools ? tools(projectName) : null}
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-lg font-bold text-text-strong">절 차례</legend>
          {CHAPTERS.map((chapter) => (
            <div key={chapter.id} className="flex items-center gap-2 text-md">
              <input
                type="checkbox"
                aria-label={chapter.label + ' 넣기'}
                checked={include.has(chapter.id)}
                onChange={() => {
                  const next = new Set(include);
                  if (!next.delete(chapter.id)) next.add(chapter.id);
                  setInclude(next);
                }}
              />
              <a href={'#document-' + chapter.id} className="text-text-link underline">
                {chapter.label}
              </a>
            </div>
          ))}
        </fieldset>
      </aside>
      <article
        aria-label="데이터베이스 설계서"
        className="min-w-0 border border-paper-border bg-paper-bg p-5 text-paper-text tablet:p-8 print:border-0 print:p-0"
      >
        {cover ? (
          <section id="document-cover" aria-label="표지" className="flex flex-col gap-3">
            <h2 className="text-2xl font-bold">데이터베이스 설계서</h2>
            <table aria-label="표지 칸" className="w-full border-collapse text-sm">
              <tbody>
                {document.cover.pairs.map(([name, value]) => (
                  <tr key={name}>
                    <th scope="row" className={th + ' w-32'}>
                      {name}
                    </th>
                    <td className={td}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className="font-bold">개정 이력</h3>
            <Grid
              label="개정 이력"
              head={['판', '날짜', '바꾼 것', '작성', '승인']}
              rows={[['—', '—', '확정본이 아직 없습니다', '—', '—']]}
            />
            <h3 className="font-bold">목차</h3>
            <ol aria-label="목차" className="text-sm">
              {document.chapters.map((chapter) => (
                <li key={chapter.id}>
                  <a href={'#document-' + chapter.id} className="underline">
                    {chapter.number}. {chapter.title}
                  </a>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {document.chapters.map((chapter) => (
          <section
            key={chapter.id + ':' + store + ':' + area}
            id={'document-' + chapter.id}
            aria-label={chapter.title}
            className="mt-8 flex flex-col gap-3 print:break-before-page"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-lg font-bold">
                {chapter.number}. {chapter.title}
              </h3>
              <p className="text-sm">근거 양식: {chapter.basis}</p>
            </div>
            {chapter.blocks.map((block, index) => (
              <BlockView key={index} block={block} full={full} about={about} />
            ))}
          </section>
        ))}
        {!include.size ? <p className="text-sm">넣을 장을 하나 이상 고르세요.</p> : null}
        {include.size ? (
          <section aria-label="작성 기준" className="mt-8 text-sm">
            <h3 className="font-bold">작성 기준</h3>
            <p>{BASIS}</p>
          </section>
        ) : null}
        {include.size ? sign : null}
      </article>
    </div>
  );
}
