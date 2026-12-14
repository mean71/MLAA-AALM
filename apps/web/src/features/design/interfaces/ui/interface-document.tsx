import { Fragment, useState, type ReactNode } from 'react';

import type {
  InterfaceItem,
  InterfaceSummary,
  RecordView,
} from '../../../../shared/api/generated/types.gen';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { valuesOf } from '../../../foundation/records';
import { useAllRecords } from '../../api/all-records';
import {
  useInterfaceDetail,
  useInterfaceErrorCodes,
  useInterfaceOperations,
  useRecordNames,
} from '../api/interfaces';
import {
  DOC_PAGE,
  messageFieldsOf,
  orUndecided,
  untaggedItems,
  untaggedPages,
  valueText,
} from '../model/document';
import { sourceText, splitFields } from '../model/interfaces';

const TH = 'border border-paper-border px-2 py-1 text-left text-sm font-bold';
const TD = 'border border-paper-border px-2 py-1 align-top text-sm';

/** 인터페이스 목록의 절 하나(묶음) — 펼칠 때 그 묶음만 읽는다(한 절 = 한 번, 상한 100줄) */
function TagSection({
  name,
  count,
  index,
  children,
}: {
  name: string;
  count: number;
  index: number;
  /** 펼쳤을 때만 그린다 — 그 안의 조회도 그때 한 번 */
  children: () => ReactNode;
}) {
  const [open, setOpen] = useState(index === 0);
  return (
    <details
      id={'doc-tag-' + index}
      open={open}
      onToggle={(event) => setOpen((event.target as HTMLDetailsElement).open)}
      className="mb-3 scroll-mt-4"
    >
      <summary className="cursor-pointer text-md font-bold">
        3.{index + 1} {name} <span className="font-regular text-paper-muted">— {count}건</span>
      </summary>
      {open ? children() : null}
    </details>
  );
}

function TagRows({ projectId, name }: { projectId: string; name: string }) {
  const list = useInterfaceOperations(projectId, {
    keyword: '',
    method: '',
    tag: name,
    pair: '',
    page: 1,
    size: DOC_PAGE,
  });
  if (list.isError && !list.data)
    return (
      <ErrorState
        error={list.error}
        title="이 절을 불러오지 못했습니다"
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  if (!list.data) return <Skeleton className="mt-2 h-20 w-full" />;
  return (
    <OperationTable
      label={name + ' 인터페이스'}
      items={list.data.items}
      caption={
        list.data.total > list.data.items.length
          ? `앞 ${list.data.items.length}건만 실었습니다 — 묶음 ${list.data.total}건`
          : null
      }
    />
  );
}

/** 「묶음 없음」 절의 줄 — 목록 끝의 묶음 빈 경로만(많아야 두 쪽) */
function UntaggedRows({
  projectId,
  total,
  count,
}: {
  projectId: string;
  total: number;
  count: number;
}) {
  const { first, second } = untaggedPages(total, count);
  const query = { keyword: '', method: '', tag: '', pair: '', size: DOC_PAGE } as const;
  const one = useInterfaceOperations(projectId, { ...query, page: first });
  const two = useInterfaceOperations(
    projectId,
    { ...query, page: second ?? first },
    second !== null,
  );
  const failed = (one.isError && !one.data) || (two.isError && !two.data);
  if (failed)
    return (
      <ErrorState
        error={one.error ?? two.error}
        title="이 절을 불러오지 못했습니다"
        onRetry={() => void Promise.all([one.refetch(), second !== null ? two.refetch() : null])}
        retrying={one.isFetching || two.isFetching}
      />
    );
  if (!one.data || (second !== null && !two.data)) return <Skeleton className="mt-2 h-20 w-full" />;
  const items = untaggedItems([one.data.items, second !== null ? two.data?.items : undefined]);
  if (!items.length) return <p className="mt-2">적힌 인터페이스가 없습니다</p>;
  return (
    <OperationTable
      label="묶음 없음 인터페이스"
      items={items}
      caption={
        count > items.length ? `앞 ${items.length}건만 실었습니다 — 묶음 없음 ${count}건` : null
      }
    />
  );
}

/** 한 절의 인터페이스 표 — 번호를 누르면 그 줄 아래에 상세(요청 · 응답 칸 · 오류 코드)를 펼친다 */
function OperationTable({
  label,
  items,
  caption,
}: {
  label: string;
  items: readonly InterfaceItem[];
  caption: string | null;
}) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpened((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <table aria-label={label} className="mt-2 w-full border-collapse">
      <thead>
        <tr>
          <th scope="col" className={TH}>
            번호
          </th>
          <th scope="col" className={TH}>
            메서드
          </th>
          <th scope="col" className={TH}>
            경로
          </th>
          <th scope="col" className={TH}>
            이름
          </th>
          <th scope="col" className={TH}>
            필요한 권한
          </th>
          <th scope="col" className={TH}>
            짝지은 연산
          </th>
          <th scope="col" className={TH}>
            칸(요청 · 응답)
          </th>
          <th scope="col" className={TH}>
            상태
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const open = opened.has(item.id);
          return (
            <Fragment key={item.id}>
              <tr>
                <td className={TD + ' font-mono whitespace-nowrap'}>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={'doc-api-' + item.id}
                    aria-label={`${item.no} ${item.title ?? item.path} 상세 ${open ? '접기' : '펼치기'}`}
                    onClick={() => toggle(item.id)}
                    className="cursor-pointer text-text-link underline"
                  >
                    {open ? '▾' : '▸'} {item.no}
                  </button>
                </td>
                <td className={TD + ' font-mono'}>{item.method}</td>
                <td className={TD + ' font-mono break-all'}>{item.path}</td>
                <td className={TD}>{orUndecided(item.title)}</td>
                <td className={TD + ' font-mono'}>{orUndecided(item.perm)}</td>
                <td className={TD}>
                  {item.pairs.length ? item.pairs.map((pair) => pair.no).join(' · ') : '짝 없음'}
                </td>
                <td className={TD + ' font-mono whitespace-nowrap'}>
                  {item.request_fields} · {item.response_fields}
                </td>
                <td className={TD}>{item.state}</td>
              </tr>
              {open ? (
                <tr id={'doc-api-' + item.id}>
                  <td colSpan={8} className={TD + ' bg-paper-bg'}>
                    <ApiDetail recordId={item.id} />
                  </td>
                </tr>
              ) : null}
            </Fragment>
          );
        })}
      </tbody>
      {caption ? (
        <caption className="caption-bottom pt-1 text-left text-sm">{caption}</caption>
      ) : null}
    </table>
  );
}

/** API 하나의 상세 토막 — 펼친 줄만 읽는다(인터페이스 하나 한 번) */
function ApiDetail({ recordId }: { recordId: string }) {
  const detail = useInterfaceDetail(recordId);
  if (detail.isError && !detail.data)
    return (
      <ErrorState
        error={detail.error}
        title="이 인터페이스를 불러오지 못했습니다"
        onRetry={() => void detail.refetch()}
        retrying={detail.isFetching}
      />
    );
  if (!detail.data)
    return (
      <p role="status" className="py-1">
        <span className="sr-only">불러오는 중</span>
        <Skeleton className="h-16 w-full" />
      </p>
    );
  const data = detail.data;
  const { request, response } = splitFields(data.fields);
  const name = data.no + ' ' + (data.title ?? data.path);
  return (
    <div className="flex flex-col gap-3 py-2" aria-label={name + ' 상세'} role="group">
      <table aria-label={name + ' 요약'} className="w-full border-collapse">
        <tbody>
          {[
            ['번호', data.no],
            ['메서드 · 경로', data.method + ' ' + data.path],
            ['이름', orUndecided(data.title)],
            ['요약', orUndecided(data.summary)],
            ['필요한 권한', orUndecided(data.perm)],
            ['쪽 넘김', orUndecided(data.paging)],
            ['다시 보냈을 때', orUndecided(data.idem)],
          ].map(([label, value]) => (
            <tr key={label}>
              <th scope="row" className={TH + ' w-40'}>
                {label}
              </th>
              <td className={TD + (label === '메서드 · 경로' ? ' font-mono break-all' : '')}>
                {value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div>
        <h5 className="mb-1 text-md font-bold">요청 칸</h5>
        {request.length ? (
          <table aria-label={name + ' 요청 칸'} className="w-full border-collapse">
            <thead>
              <tr>
                {['위치', '이름', '타입', '필수', '형식', '예시'].map((head) => (
                  <th key={head} scope="col" className={TH}>
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {request.map((field) => (
                <tr key={field.id}>
                  <td className={TD + ' whitespace-nowrap'}>{field.loc}</td>
                  <td className={TD + ' font-mono break-all'}>{field.name}</td>
                  <td className={TD}>{orUndecided(field.type)}</td>
                  <td className={TD}>{field.required ? '예' : '아니요'}</td>
                  <td className={TD + ' font-mono'}>{orUndecided(field.fmt)}</td>
                  <td className={TD + ' font-mono break-all'}>{orUndecided(field.example)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>요청 칸 없음</p>
        )}
      </div>
      <div>
        <h5 className="mb-1 text-md font-bold">응답 칸</h5>
        {response.length ? (
          response.map((group) => (
            <table
              key={group.status}
              aria-label={`${name} 응답 칸 — ${group.status || '상태 코드 미정'}`}
              className="mb-2 w-full border-collapse"
            >
              <caption className="caption-top pb-1 text-left font-mono text-sm">
                상태 코드 {group.status || '미정'}
              </caption>
              <thead>
                <tr>
                  {['이름', '타입', '필수', '원천 컬럼 또는 계산 규칙'].map((head) => (
                    <th key={head} scope="col" className={TH}>
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {group.fields.map((field) => {
                  const source = sourceText(field);
                  return (
                    <tr key={field.id}>
                      <td className={TD + ' font-mono break-all'}>{field.name}</td>
                      <td className={TD}>{orUndecided(field.type)}</td>
                      <td className={TD}>{field.required ? '예' : '아니요'}</td>
                      <td className={TD}>{source.missing ? '미정' : source.text}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))
        ) : (
          <p>응답 칸 없음</p>
        )}
      </div>
      <div>
        <h5 className="mb-1 text-md font-bold">오류 코드</h5>
        {data.errors.length ? (
          <table aria-label={name + ' 오류 코드'} className="w-full border-collapse">
            <thead>
              <tr>
                {['HTTP 상태', '코드', '보일 메시지'].map((head) => (
                  <th key={head} scope="col" className={TH}>
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.errors.map((error) => (
                <tr key={error.id}>
                  <td className={TD + ' font-mono'}>{orUndecided(error.http)}</td>
                  <td className={TD + ' font-mono'}>{orUndecided(error.code)}</td>
                  <td className={TD}>{orUndecided(error.message)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>적힌 오류 코드 없음</p>
        )}
      </div>
    </div>
  );
}

function ErrorCodeSection({ projectId }: { projectId: string }) {
  const list = useInterfaceErrorCodes(projectId, 1, 100);
  if (list.isError && !list.data)
    return (
      <ErrorState
        error={list.error}
        title="이 절을 불러오지 못했습니다"
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  if (!list.data) return <Skeleton className="h-20 w-full" />;
  if (list.data.items.length === 0) return <p>미정 — 적힌 오류 코드가 없습니다</p>;
  return (
    <table aria-label="오류 코드" className="w-full border-collapse">
      <thead>
        <tr>
          <th scope="col" className={TH}>
            HTTP 상태
          </th>
          <th scope="col" className={TH}>
            코드
          </th>
          <th scope="col" className={TH}>
            보일 메시지
          </th>
          <th scope="col" className={TH}>
            대응
          </th>
          <th scope="col" className={TH}>
            쓰는 경로 수
          </th>
        </tr>
      </thead>
      <tbody>
        {list.data.items.map((item) => (
          <tr key={item.id}>
            <td className={TD + ' font-mono'}>{item.http}</td>
            <td className={TD + ' font-mono'}>{item.code}</td>
            <td className={TD}>{item.message}</td>
            <td className={TD}>{item.action ?? '미정'}</td>
            <td className={TD + ' font-mono'}>{item.apis}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 「4. 외부 연계」 절의 본문 — 펼칠 때 연계 · 전문 항목 · 상대 시스템 이름을 기록 목록으로 한 번씩 읽는다 */
function ExternalRows({ projectId }: { projectId: string }) {
  const externals = useAllRecords(projectId, '외부 연계');
  const fields = useAllRecords(projectId, '전문 항목');
  const elements = useAllRecords(projectId, '아키텍처 요소');
  const all = [externals, fields, elements];
  const broken = all.find((query) => query.isError && !query.data);
  if (broken)
    return (
      <ErrorState
        error={broken.error}
        title="이 절을 불러오지 못했습니다"
        onRetry={() => void Promise.all(all.map((query) => query.refetch()))}
        retrying={all.some((query) => query.isFetching)}
      />
    );
  if (!externals.data || !fields.data || !elements.data)
    return <Skeleton className="mt-2 h-20 w-full" />;
  if (!externals.data.length) return <p className="mt-2">해당 없음 — 적힌 외부 연계 없음</p>;
  const names = new Map(elements.data.map((element) => [element.id, element.title ?? element.no]));
  return (
    <>
      <h4 className="mt-3 mb-1 text-md font-bold">4.1 연계 표</h4>
      <table aria-label="외부 연계 표" className="w-full border-collapse">
        <thead>
          <tr>
            {['번호', '이름', '상대 시스템', '방향', '방식', '프로토콜', '주기', '실패 처리'].map(
              (head) => (
                <th key={head} scope="col" className={TH}>
                  {head}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {externals.data.map((record) => (
            <tr key={record.id}>
              <td className={TD + ' font-mono whitespace-nowrap'}>{record.no}</td>
              <td className={TD}>{orUndecided(record.title)}</td>
              <td className={TD}>{orUndecided(names.get(valueText(record, 'ext.partner')))}</td>
              <td className={TD}>{orUndecided(valueText(record, 'ext.dir'))}</td>
              <td className={TD}>{orUndecided(valueText(record, 'ext.method'))}</td>
              <td className={TD}>{orUndecided(valueText(record, 'ext.proto'))}</td>
              <td className={TD}>{orUndecided(valueText(record, 'ext.cycle'))}</td>
              <td className={TD}>{orUndecided(valueText(record, 'ext.error'))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4 className="mt-4 mb-1 text-md font-bold">4.2 연계마다 전문 항목</h4>
      {externals.data.map((record, index) => (
        <MessageSection
          key={record.id}
          external={record}
          index={index}
          rows={messageFieldsOf(fields.data, record.id)}
        />
      ))}
    </>
  );
}

/** 「4. 외부 연계」 절 — 펼칠 때만 읽는다 */
function ExternalSection({ projectId, count }: { projectId: string; count: number }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      id="doc-ext"
      open={open}
      onToggle={(event) => setOpen((event.target as HTMLDetailsElement).open)}
    >
      <summary className="cursor-pointer text-md font-bold">
        연계 {count}건 <span className="font-regular text-paper-muted">— 펼쳐서 읽기</span>
      </summary>
      {open ? <ExternalRows projectId={projectId} /> : null}
    </details>
  );
}

/** 연계 하나의 전문 항목 표 — 펼칠 때 우리 쪽 컬럼의 이름만 그 기록마다 읽는다(컬럼 전부를 읽지 않는다) */
function MessageSection({
  external,
  index,
  rows,
}: {
  external: RecordView;
  index: number;
  rows: readonly RecordView[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen((event.target as HTMLDetailsElement).open)}
      className="mb-2"
    >
      <summary className="cursor-pointer">
        4.2.{index + 1} {orUndecided(external.title)}{' '}
        <span className="text-paper-muted">— 전문 항목 {rows.length}</span>
      </summary>
      {open ? <MessageTable name={orUndecided(external.title)} rows={rows} /> : null}
    </details>
  );
}

function MessageTable({ name, rows }: { name: string; rows: readonly RecordView[] }) {
  const columnName = useRecordNames(rows.map((row) => valueText(row, 'exf.ours')));
  if (!rows.length) return <p className="mt-1">적힌 전문 항목 없음</p>;
  return (
    <table aria-label={name + ' 전문 항목'} className="mt-1 w-full border-collapse">
      <thead>
        <tr>
          {['순서', '이름', '타입', '길이', '필수', '우리 쪽 컬럼'].map((head) => (
            <th key={head} scope="col" className={TH}>
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, order) => (
          <tr key={row.id}>
            <td className={TD + ' font-mono'}>{order + 1}</td>
            <td className={TD}>{orUndecided(row.title)}</td>
            <td className={TD}>{orUndecided(valueText(row, 'exf.type'))}</td>
            <td className={TD + ' font-mono'}>{orUndecided(valueText(row, 'exf.len'))}</td>
            <td className={TD}>{valuesOf(row)['exf.required'] === true ? '예' : '아니요'}</td>
            <td className={TD}>{columnName(valueText(row, 'exf.ours'))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 인터페이스 정의서(문서 보기) — 종이 모양. 큰 문서는 절을 나눠 싣는다: 머리 · 개요는 현황 한 번, 오류 코드 절은 한 번, 인터페이스 목록은 묶음 절마다
 * 펼칠 때 한 번. 저장 동작은 없다(따로 저장한 사본이 아니라 지금 기록으로 그린다).
 */
export function InterfaceDocument({
  projectId,
  summary,
}: {
  projectId: string;
  summary: InterfaceSummary | undefined;
}) {
  if (!summary) return <Skeleton className="h-60 w-full" />;
  const tags = summary.tags.filter((tag) => tag.name?.trim());
  // 묶음이 빈 경로 — 목록에 「묶음 없음」 절로 싣는다
  const untagged = summary.tags
    .filter((tag) => !tag.name?.trim())
    .reduce((sum, tag) => sum + tag.count, 0);
  return (
    <div data-design-id="PG-DSN-30:d-doc" className="grid gap-4 desktop:grid-cols-[16rem_1fr]">
      <nav
        aria-label="차례"
        className="self-start rounded-card border border-surface-border bg-surface-raised p-4 text-md desktop:sticky desktop:top-2"
      >
        <h2 className="mb-2 font-bold text-text-strong">차례</h2>
        <ol className="flex flex-col gap-1.5">
          <li>
            <a href="#doc-1" className="text-text-link underline">
              1 개요
            </a>
          </li>
          <li>
            <a href="#doc-2" className="text-text-link underline">
              2 오류 코드
            </a>{' '}
            <span className="text-text-muted">{summary.error_codes}건</span>
          </li>
          <li>
            <a href="#doc-3" className="text-text-link underline">
              3 인터페이스 목록
            </a>{' '}
            <span className="text-text-muted">{summary.apis}건</span>
          </li>
          <li>
            <a href="#doc-4" className="text-text-link underline">
              4 외부 연계
            </a>{' '}
            <span className="text-text-muted">{summary.external}건</span>
          </li>
        </ol>
      </nav>
      <article
        aria-label="인터페이스 정의서"
        className="w-full max-w-5xl min-w-0 border border-paper-border bg-paper-bg p-5 text-paper-text shadow-sm tablet:p-8"
      >
        <h2 className="mb-4 text-2xl font-bold">인터페이스 정의서</h2>
        <table aria-label="문서 머리" className="mb-6 w-full border-collapse">
          <tbody>
            <tr>
              <th scope="row" className={TH}>
                대상
              </th>
              <td className={TD}>이 프로젝트의 앱 API(서버)</td>
              <th scope="row" className={TH}>
                상태
              </th>
              <td className={TD}>
                <StatusBadge tone="warning">검토본 — 초안 포함</StatusBadge>
              </td>
            </tr>
            <tr>
              <th scope="row" className={TH}>
                실은 것
              </th>
              <td className={TD} colSpan={3}>
                인터페이스 {summary.apis} · 조회 정의 {summary.queries} · 짝 {summary.apis_paired} ·
                오류 코드 {summary.error_codes} · 외부 연계 {summary.external}
              </td>
            </tr>
          </tbody>
        </table>
        <section id="doc-1" className="mb-8 scroll-mt-4">
          <h3 className="mb-3 border-b border-paper-border pb-2 text-xl font-bold">1. 개요</h3>
          <p className="mb-3 text-md">
            이 문서는 앱 API가 바깥에 내놓는 인터페이스를 적습니다. 화면과 에이전트 연결이 부르는
            것은 HTTP 경로입니다.
          </p>
          <table aria-label="개요의 수" className="w-full border-collapse">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  항목
                </th>
                <th scope="col" className={TH}>
                  수
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                ['HTTP 경로', summary.apis],
                ['조회 정의', summary.queries],
                ['경로를 짝지은 정의', summary.queries_paired],
                ['본문이 정해진 경로', summary.apis_with_body],
                ['요청 칸', summary.request_fields],
                ['응답 칸', summary.response_fields],
                ['원천 없는 응답 칸', summary.response_fields_without_source],
                ['오류 코드 없는 경로', summary.apis_without_errors],
              ].map(([label, value]) => (
                <tr key={label}>
                  <td className={TD}>{label}</td>
                  <td className={TD + ' font-mono'}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section id="doc-2" className="mb-8 scroll-mt-4">
          <h3 className="mb-3 border-b border-paper-border pb-2 text-xl font-bold">2. 오류 코드</h3>
          <p className="mb-2 text-md">
            실패 응답은 모두 같은 모양(문제 응답)에 이유 코드를 담습니다.
          </p>
          <ErrorCodeSection projectId={projectId} />
        </section>
        <section id="doc-3" className="mb-8 scroll-mt-4">
          <h3 className="mb-3 border-b border-paper-border pb-2 text-xl font-bold">
            3. 인터페이스 목록 — {summary.apis}건
          </h3>
          {tags.length || untagged ? (
            <>
              {tags.map((tag, index) => (
                <TagSection key={tag.name} name={tag.name ?? ''} count={tag.count} index={index}>
                  {() => <TagRows projectId={projectId} name={tag.name ?? ''} />}
                </TagSection>
              ))}
              {untagged ? (
                <TagSection name="묶음 없음" count={untagged} index={tags.length}>
                  {() => (
                    <UntaggedRows projectId={projectId} total={summary.apis} count={untagged} />
                  )}
                </TagSection>
              ) : null}
            </>
          ) : (
            <p>적힌 인터페이스가 없습니다</p>
          )}
        </section>
        <section id="doc-4" className="scroll-mt-4" data-design-id="PG-DSN-30:d-docx">
          <h3 className="mb-3 border-b border-paper-border pb-2 text-xl font-bold">4. 외부 연계</h3>
          {summary.external ? (
            <ExternalSection projectId={projectId} count={summary.external} />
          ) : (
            <p>해당 없음 — 적힌 외부 연계 없음</p>
          )}
        </section>
      </article>
    </div>
  );
}
