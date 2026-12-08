import { useState } from 'react';

import type { InterfaceSummary } from '../../../../shared/api/generated/types.gen';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { useInterfaceErrorCodes, useInterfaceOperations } from '../api/interfaces';

const TH = 'border border-paper-border px-2 py-1 text-left text-sm font-bold';
const TD = 'border border-paper-border px-2 py-1 align-top text-sm';

/** 인터페이스 목록의 절 하나(묶음) — 펼칠 때 그 묶음만 읽는다(한 절 = 한 번, 상한 100줄) */
function TagSection({
  projectId,
  name,
  count,
  index,
}: {
  projectId: string;
  name: string;
  count: number;
  index: number;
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
      {open ? <TagRows projectId={projectId} name={name} /> : null}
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
    size: 100,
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
    <table aria-label={name + ' 인터페이스'} className="mt-2 w-full border-collapse">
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
        {list.data.items.map((item) => (
          <tr key={item.id}>
            <td className={TD + ' font-mono whitespace-nowrap'}>{item.no}</td>
            <td className={TD + ' font-mono'}>{item.method}</td>
            <td className={TD + ' font-mono break-all'}>{item.path}</td>
            <td className={TD}>{item.title}</td>
            <td className={TD + ' font-mono'}>{item.perm ?? '미정'}</td>
            <td className={TD}>
              {item.pairs.length ? item.pairs.map((pair) => pair.no).join(' · ') : '짝 없음'}
            </td>
            <td className={TD + ' font-mono whitespace-nowrap'}>
              {item.request_fields} · {item.response_fields}
            </td>
            <td className={TD}>{item.state}</td>
          </tr>
        ))}
      </tbody>
      {list.data.total > list.data.items.length ? (
        <caption className="caption-bottom pt-1 text-left text-sm">
          앞 {list.data.items.length}건만 실었습니다 — 묶음 {list.data.total}건
        </caption>
      ) : null}
    </table>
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
  const tags = summary.tags.filter((tag) => tag.name);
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
          {tags.length ? (
            tags.map((tag, index) => (
              <TagSection
                key={tag.name}
                projectId={projectId}
                name={tag.name ?? ''}
                count={tag.count}
                index={index}
              />
            ))
          ) : (
            <p>적힌 인터페이스가 없습니다</p>
          )}
          {summary.tags.some((tag) => !tag.name) ? (
            <p className="text-sm">
              묶음이 없는 인터페이스 {summary.tags.find((tag) => !tag.name)?.count}건은 이 목록에
              싣지 않았습니다 — 묶음을 정하면 그 절에 실립니다
            </p>
          ) : null}
        </section>
        <section id="doc-4" className="scroll-mt-4">
          <h3 className="mb-3 border-b border-paper-border pb-2 text-xl font-bold">4. 외부 연계</h3>
          <p data-design-id="PG-DSN-30:d-docx">
            {summary.external ? summary.external + '건' : '해당 없음 — 적힌 외부 연계 없음'}
          </p>
        </section>
      </article>
    </div>
  );
}
