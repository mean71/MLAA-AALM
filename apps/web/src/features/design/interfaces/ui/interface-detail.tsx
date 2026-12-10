import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import type {
  InterfaceDetail,
  InterfaceField,
  InterfaceLinkItem,
} from '../../../../shared/api/generated/types.gen';
import { cn } from '../../../../shared/lib/cn';
import { Button } from '../../../../shared/ui/base/button';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../shared/ui/base/tabs';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import { TrashConfirm, trashSummary } from '../../../foundation/records';
import { RecordHistoryPanel } from '../../../overview';
import { useInterfaceDetail, useInterfaceLinks } from '../api/interfaces';
import { ApiWritePanel, useApiScreen, useCanWriteApi } from './api-write';
import { readRows, sourceText, splitFields, stateTone } from '../model/interfaces';
import { MethodChip, Pager } from './parts';

const TH =
  'border-b border-table-border bg-table-header-bg px-3 py-1.5 text-left text-sm font-bold whitespace-nowrap text-text-muted';
const TD = 'border-b border-surface-divider px-3 py-1.5 align-top text-md text-text-default';

/** 상대 기록으로 가는 길 — 요구 · 결정은 그 상세로, 조회 정의 · API는 이 화면의 그 줄로 */
function recordPath(projectId: string, kind: string, id: string, no: string): string | null {
  const base = '/projects/' + encodeURIComponent(projectId);
  if (kind === '요구') return base + '/requirements/' + encodeURIComponent(id);
  if (kind === '결정') return base + '/decisions/' + encodeURIComponent(id);
  if (kind === '조회 정의')
    return base + '/design/interfaces?view=ops&q=' + encodeURIComponent(no) + '&open=' + id;
  if (kind === 'API')
    return base + '/design/interfaces?q=' + encodeURIComponent(no) + '&open=' + id;
  return null;
}

/** 칸 표 하나 — 요청 칸 · 응답 칸(상태 코드마다) */
function FieldTable({
  label,
  fields,
  withLoc,
}: {
  label: string;
  fields: readonly InterfaceField[];
  withLoc: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
      <table aria-label={label} className="w-full border-collapse">
        <thead>
          <tr>
            {withLoc ? (
              <th scope="col" className={TH}>
                위치
              </th>
            ) : null}
            <th scope="col" className={TH}>
              이름
            </th>
            <th scope="col" className={TH}>
              타입
            </th>
            <th scope="col" className={TH}>
              필수
            </th>
            <th scope="col" className={cn(TH, 'hidden tablet:table-cell')}>
              형식
            </th>
            <th scope="col" className={TH}>
              설명
            </th>
            <th scope="col" className={cn(TH, 'hidden tablet:table-cell')}>
              예시 값
            </th>
            <th scope="col" className={TH}>
              원천 컬럼 또는 계산 규칙
            </th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => {
            const source = sourceText(field);
            return (
              <tr key={field.id}>
                {withLoc ? <td className={cn(TD, 'whitespace-nowrap')}>{field.loc}</td> : null}
                <td className={cn(TD, 'font-mono font-semibold break-all text-text-strong')}>
                  {field.name}
                </td>
                <td className={cn(TD, 'whitespace-nowrap')}>{field.type}</td>
                <td className={TD}>{field.required ? '예' : '아니요'}</td>
                <td className={cn(TD, 'hidden font-mono text-sm tablet:table-cell')}>
                  {field.fmt ?? ''}
                </td>
                <td className={cn(TD, 'min-w-40')}>{field.description ?? '미정'}</td>
                <td className={cn(TD, 'hidden font-mono text-sm break-all tablet:table-cell')}>
                  {field.example ?? ''}
                </td>
                <td className={cn(TD, source.missing && 'text-tone-warning-fg')}>{source.text}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 본문 — 요약 칸(읽기) · 요청 칸 · 응답 칸 · 오류 코드 · 다루는 테이블 · 쓰는 화면 */
function BodyTab({ detail }: { detail: InterfaceDetail }) {
  const { request, response } = splitFields(detail.fields);
  return (
    <div data-screen-id="PG-DSN-31-T1" className="flex flex-col gap-5">
      <dl
        data-design-id="PG-DSN-31-T1:d-read"
        className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-md tablet:grid-cols-[max-content_1fr_max-content_1fr]"
      >
        {readRows(detail).map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-text-muted">{row.label}</dt>
            <dd
              className={cn(
                'min-w-0 break-words',
                row.value === '미정' || row.value === '모듈 미정'
                  ? 'text-text-subtle'
                  : 'text-text-strong',
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <section aria-label="요청 칸 표" data-design-id="PG-DSN-31-T1:t-req">
        <h4 className="mb-2 text-md font-bold text-text-strong">요청 칸 {request.length}</h4>
        {request.length ? (
          <FieldTable label="요청 칸 표" fields={request} withLoc />
        ) : (
          <p className="text-md text-text-muted">요청 칸이 없습니다</p>
        )}
      </section>
      <section aria-label="응답 칸 표" data-design-id="PG-DSN-31-T1:t-res">
        <h4 className="mb-2 text-md font-bold text-text-strong">
          응답 칸 {response.reduce((sum, group) => sum + group.fields.length, 0)}
        </h4>
        {response.length ? (
          <div className="flex flex-col gap-3">
            {response.map((group) => (
              <div key={group.status}>
                <p className="mb-1 font-mono text-sm text-text-muted">상태 코드 {group.status}</p>
                <FieldTable
                  label={'응답 칸 표 — ' + group.status}
                  fields={group.fields}
                  withLoc={false}
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-md text-text-muted">응답 칸이 없습니다</p>
        )}
      </section>
      <section aria-label="오류 코드 표" data-design-id="PG-DSN-31-T1:t-err">
        <h4 className="mb-2 text-md font-bold text-text-strong">
          오류 코드 {detail.errors.length}
        </h4>
        {detail.errors.length ? (
          <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
            <table aria-label="오류 코드 표" className="w-full border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={TH}>
                    코드
                  </th>
                  <th scope="col" className={TH}>
                    HTTP 상태
                  </th>
                  <th scope="col" className={TH}>
                    보일 메시지
                  </th>
                  <th scope="col" className={TH}>
                    대응
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.errors.map((error) => (
                  <tr key={error.id}>
                    <td className={cn(TD, 'font-mono font-semibold')}>{error.code}</td>
                    <td className={cn(TD, 'font-mono')}>{error.http}</td>
                    <td className={TD}>{error.message}</td>
                    <td className={cn(TD, 'text-text-muted')}>{error.action ?? '미정'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="font-semibold text-tone-warning-fg">
            오류 코드 없는 API — 고른 오류 코드가 없습니다
          </p>
        )}
      </section>
    </div>
  );
}

/** 위쪽 · 아래쪽 표의 설계 항목 ID */
const LINK_IDS = {
  up: 'PG-DSN-31-T2:t-up',
  down: 'PG-DSN-31-T2:t-down',
} as const;

function LinkTable({
  projectId,
  recordId,
  side,
}: {
  projectId: string;
  recordId: string;
  side: 'up' | 'down';
}) {
  const [page, setPage] = useState(1);
  const links = useInterfaceLinks(recordId, side, page);
  const label = side === 'up' ? '위쪽 표' : '아래쪽 표';
  if (links.isError && !links.data)
    return (
      <ErrorState
        error={links.error}
        onRetry={() => void links.refetch()}
        retrying={links.isFetching}
      />
    );
  if (!links.data) return <Skeleton className="h-16 w-full" />;
  const rows: readonly InterfaceLinkItem[] = links.data.items;
  return (
    <section aria-label={label} data-design-id={LINK_IDS[side]}>
      <h4 className="mb-2 text-md font-bold text-text-strong">
        {side === 'up' ? '따르는 것(요구 · 결정 · 조회 정의)' : '쓰는 것(화면 · 시험 · 작업 등)'}{' '}
        <span className="font-mono text-text-muted">{links.data.total}</span>
      </h4>
      {rows.length === 0 ? (
        <p
          className={cn(
            'text-md',
            side === 'up' ? 'font-semibold text-tone-warning-fg' : 'text-text-muted',
          )}
        >
          {side === 'up'
            ? '따르는 요구가 없습니다 — 요구나 조회 정의의 추적 링크 탭에서 이 API와 잇습니다'
            : '이 API를 쓰는 화면 · 시험 · 작업이 없습니다'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
          <table aria-label={label} className="w-full border-collapse">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  종류
                </th>
                <th scope="col" className={TH}>
                  번호 · 제목
                </th>
                <th scope="col" className={TH}>
                  링크
                </th>
                <th scope="col" className={TH}>
                  상태
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const to = recordPath(projectId, row.kind, row.id, row.no);
                const name = row.no + ' ' + (row.title ?? '');
                return (
                  <tr key={row.link_id}>
                    <td className={cn(TD, 'whitespace-nowrap')}>{row.kind}</td>
                    <td className={TD}>
                      {to ? (
                        <Link to={to} className="text-text-link underline">
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </td>
                    <td className={cn(TD, 'whitespace-nowrap text-text-muted')}>
                      {row.link_kind} ·{' '}
                      {row.direction === 'out' ? '이 API가 가리킴' : '이 API를 가리킴'}
                    </td>
                    <td className={TD}>
                      <StatusBadge tone={stateTone(row.state)}>{row.state}</StatusBadge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {links.data.total > 50 ? (
        <Pager total={links.data.total} page={page} size={50} onPage={setPage} />
      ) : null}
    </section>
  );
}

/** 이력 탭(공통 이력 틀)의 자리마다 이 화면의 설계 항목 */
const HISTORY_IDS = {
  kind: 'PG-DSN-31-T3:kind',
  open: 'PG-DSN-31-T3:t-open',
  stem: 'PG-DSN-31-T3:t-stem',
  compare: 'PG-DSN-31-T3:d-cmp',
  diff: 'PG-DSN-31-T3:n-diff',
  only: 'PG-DSN-31-T3:only',
  prev: 'PG-DSN-31-T3:b-prev',
  next: 'PG-DSN-31-T3:b-next',
  changes: 'PG-DSN-31-T3:t-cr',
  rechecks: 'PG-DSN-31-T3:t-rf',
  audit: 'PG-DSN-31-T3:t-aud',
  toAudit: 'PG-DSN-31-T3:b-aud',
} as const;

/**
 * 인터페이스 상세 — 경로 줄 바로 아래에 펼친다(화면을 바꾸지 않는다). 머리(번호 · 이름 · 상태 · 메서드 · 경로 · 짝지은 연산)와 탭(본문 · 추적 링크).
 * 펼치면 상세 제목으로 초점이 가고, 접기를 누르면 그 경로 줄의 펼침 단추로 돌아간다.
 */
export function InterfaceDetailPanel({
  projectId,
  recordId,
  onClose,
}: {
  projectId: string;
  recordId: string;
  onClose: () => void;
}) {
  const detail = useInterfaceDetail(recordId);
  const [tab, setTab] = useState<'body' | 'links' | 'history'>('body');
  const canWrite = useCanWriteApi(projectId);
  const { screen } = useApiScreen(projectId);
  // 편집 옆 패널 · 휴지통으로 옮기기 확인(그 자리에서 한 번)
  const [editing, setEditing] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const loaded = Boolean(detail.data);
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded]);
  const close = () => {
    onClose();
    // 접은 뒤 그 줄의 펼침 단추로 — 줄은 그대로 남아 있다
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>(`[aria-controls="ifc-open-${recordId}"]`)?.focus(),
    );
  };
  if (detail.isError && !detail.data)
    return (
      <div className="p-4">
        <ErrorState
          error={detail.error}
          title="인터페이스를 불러오지 못했습니다"
          onRetry={() => void detail.refetch()}
          retrying={detail.isFetching}
        />
      </div>
    );
  if (!detail.data)
    return (
      <div role="status" aria-label="불러오는 중" className="p-4">
        <Skeleton className="h-24 w-full" />
      </div>
    );
  const data = detail.data;
  // 승인된 적이 없는 초안만 여기서 고치고 휴지통으로 옮긴다 — 승인된 인터페이스는 변경 요청으로
  const draft = data.state === '초안';
  return (
    <section
      aria-labelledby={'ifc-head-' + recordId}
      data-screen-id="PG-DSN-31"
      className="border-l-4 border-brand-primary px-4 py-4"
    >
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3
          id={'ifc-head-' + recordId}
          ref={heading}
          tabIndex={-1}
          data-design-id="PG-DSN-31:title"
          className="text-lg font-bold text-text-strong outline-none"
        >
          <span className="font-mono text-md text-text-muted">{data.no}</span> {data.title}
        </h3>
        <span data-design-id="PG-DSN-31:status">
          <StatusBadge tone={stateTone(data.state)}>
            {data.state} · 버전 {data.version}
          </StatusBadge>
        </span>
        <span data-design-id="PG-DSN-31:sig" className="flex items-center gap-2">
          <MethodChip method={data.method} />
          <span className="font-mono text-md break-all">{data.path}</span>
        </span>
        <span className="ml-auto flex flex-wrap gap-2">
          {canWrite && draft ? (
            <>
              <Button
                data-design-id="PG-DSN-31:b-edit"
                disabled={editing}
                onClick={() => {
                  setNote(null);
                  setTrashing(false);
                  setEditing(true);
                }}
              >
                편집
              </Button>
              <Button
                data-design-id="PG-DSN-31:b-discard"
                variant="danger"
                disabled={trashing}
                onClick={() => {
                  setEditing(false);
                  setTrashing(true);
                }}
              >
                휴지통으로
              </Button>
            </>
          ) : null}
          <Button data-design-id="PG-DSN-31:parent" onClick={close}>
            접기
          </Button>
        </span>
      </header>
      {note ? (
        <p
          role={note.ok ? 'status' : 'alert'}
          className={cn('mb-3 text-md', note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
        >
          {note.text}
        </p>
      ) : null}
      {trashing ? (
        <div className="mb-3">
          <TrashConfirm
            projectId={projectId}
            targets={[
              { id: recordId, no: data.no, title: data.title ?? '', version: data.version },
            ]}
            onCancel={() => setTrashing(false)}
            onDone={(results) => {
              setTrashing(false);
              const summary = trashSummary(results);
              if (summary.failed) setNote({ ok: false, text: summary.failed });
              else onClose();
            }}
          />
        </div>
      ) : null}
      <p data-design-id="PG-DSN-31:d-ops" className="mb-3 text-md">
        <span className="text-text-muted">짝지은 연산 </span>
        {data.pairs.length ? (
          data.pairs.map((pair, index) => {
            const to = recordPath(projectId, '조회 정의', pair.id, pair.no);
            return (
              <span key={pair.id}>
                {index ? ' · ' : ''}
                <Link to={to ?? '#'} className="text-text-link underline">
                  {pair.no} {pair.title}
                </Link>
              </span>
            );
          })
        ) : (
          <span className="font-semibold text-tone-warning-fg">짝 없음</span>
        )}
      </p>
      <div className="body-split">
        <div className="split-pair">
          <div data-design-id="PG-DSN-31:tabs" className="w-full min-w-0 flex-1">
            <Tabs
              label={data.no + '의 탭'}
              items={[
                { id: 'body', label: '본문' },
                { id: 'links', label: '추적 링크' },
                { id: 'history', label: '이력' },
              ]}
              value={tab}
              onChange={setTab}
            >
              {tab === 'body' ? (
                <BodyTab detail={data} />
              ) : tab === 'history' ? (
                <RecordHistoryPanel
                  recordId={recordId}
                  projectId={projectId}
                  kind="API"
                  screen={screen}
                  designIds={HISTORY_IDS}
                />
              ) : (
                <div data-screen-id="PG-DSN-31-T2" className="flex flex-col gap-5">
                  <p data-design-id="PG-DSN-31-T2:n-up" className="text-md text-text-muted">
                    이어진 기록을 위쪽(이 API가 따르는 요구 · 결정 · 조회 정의)과 아래쪽(이 API를
                    쓰는 화면 · 시험 · 작업)으로 나눠 봅니다 — 이 API의 칸은 본문 탭에 있습니다
                  </p>
                  <LinkTable projectId={projectId} recordId={recordId} side="up" />
                  <LinkTable projectId={projectId} recordId={recordId} side="down" />
                </div>
              )}
            </Tabs>
          </div>
          {editing ? (
            <ApiWritePanel
              projectId={projectId}
              recordId={recordId}
              onClose={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                setNote({ ok: true, text: '저장했습니다' });
              }}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
