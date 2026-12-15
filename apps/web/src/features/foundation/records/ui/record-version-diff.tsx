import { useRef, useState, type ReactNode } from 'react';

import { useRecord } from '../../../../shared/api/use-record';
import { cn } from '../../../../shared/lib/cn';
import { Button } from '../../../../shared/ui/base/button';
import { Checkbox, SelectField } from '../../../../shared/ui/base/field';
import { ErrorState } from '../../../../shared/ui/state/state-panel';
import type { KindScreen } from '../model/kind-screen';
import { diffSnapshots, diffSummary, snapshotOf, type VersionDiff } from '../model/record-draft';

const TH =
  'border-b border-table-border bg-table-header-bg px-3 py-2 text-left text-sm font-bold text-text-muted';
const TD = 'border-b border-surface-divider px-3 py-2 align-top text-md whitespace-pre-wrap';
const MARK: Record<string, string> = { 더함: '+', 뺌: '−', 바뀜: '±' };

/** 바뀐 자리의 차례 — 칸 줄 다음에 줄 배열의 줄 */
function changedPlaces(diff: VersionDiff): string[] {
  return [
    ...diff.fields.filter((row) => row.changed).map((row) => 'f:' + row.key),
    ...diff.lines.filter((row) => row.kind !== '같음').map((row) => 'l:' + row.key),
  ];
}

/**
 * 두 버전 나란히 비교(공통) — 앞 · 뒤 버전을 골라 칸마다 두 값을 나란히, 줄 배열은 줄마다 더함 · 뺌 · 바뀜.
 * 「바뀐 것만」(처음 켜짐)은 같은 칸 · 줄을 감춘다. [이전 바뀐 곳] · [다음 바뀐 곳]은 비교 칸 안에서만 굴려 그 자리를 강조한다.
 * 색만으로 가르지 않는다 — 줄 앞에 기호(+ · − · ±)와 글을 함께 둔다. 두 버전을 서버에서 읽어 화면에서 견준다.
 */
export function RecordVersionDiff({
  recordId,
  screen,
  latest,
  designIds,
  extra,
}: {
  recordId: string;
  screen: KindScreen;
  /** 고른 두 버전에 곁들이는 것(예: 되돌리기 단추) — 비교 줄 아래에 놓인다 */
  extra?: (from: number, to: number) => ReactNode;
  /** 지금 버전 */
  latest: number;
  /** 쓰는 화면의 설계 항목 ID — 바뀐 것 수 · 바뀐 것만 · 이전 · 다음 · 비교 */
  designIds?: { count?: string; only?: string; prev?: string; next?: string; compare?: string };
}) {
  const [from, setFrom] = useState(Math.max(1, latest - 1));
  const [to, setTo] = useState(latest);
  const [only, setOnly] = useState(true);
  const [at, setAt] = useState(-1);
  const body = useRef<HTMLDivElement>(null);
  const ready = latest > 1 && from !== to;
  const before = useRecord(
    { path: { record_id: recordId }, query: { version: from } },
    { enabled: ready, retry: false },
  );
  const after = useRecord(
    { path: { record_id: recordId }, query: { version: to } },
    { enabled: ready, retry: false },
  );
  if (latest < 2)
    return <p className="text-md text-text-muted">버전이 하나뿐이라 견줄 것이 없습니다</p>;
  const versions = Array.from({ length: latest }, (_, index) => latest - index);
  const failed = before.error ?? after.error;
  const diff =
    before.data && after.data
      ? diffSnapshots(screen, snapshotOf(before.data), snapshotOf(after.data))
      : null;
  const places = diff ? changedPlaces(diff) : [];
  const current = places[at];
  const move = (step: 1 | -1) => {
    const next = at < 0 ? (step > 0 ? 0 : places.length - 1) : at + step;
    if (next < 0 || next >= places.length) return;
    setAt(next);
    // 페이지가 아니라 비교 칸만 굴린다
    const row = body.current?.querySelector<HTMLElement>(`[data-place="${places[next]}"]`);
    if (row && body.current) {
      body.current.scrollTop = row.offsetTop - body.current.clientHeight / 3;
      row.focus({ preventScroll: true });
    }
  };
  const pick = (setter: (value: number) => void) => (value: string) => {
    setter(Number(value));
    setAt(-1);
  };
  return (
    <section
      aria-label="두 버전 비교"
      data-design-id={designIds?.compare}
      className="mb-4 flex flex-col gap-2"
    >
      <h3 className="text-lg font-semibold text-text-strong">두 버전 비교</h3>
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          label="앞 버전"
          value={String(from)}
          onChange={(event) => pick(setFrom)(event.target.value)}
        >
          {versions.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="뒤 버전"
          value={String(to)}
          onChange={(event) => pick(setTo)(event.target.value)}
        >
          {versions.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </SelectField>
        <span data-design-id={designIds?.only} className="self-center">
          <Checkbox
            label="바뀐 것만"
            checked={only}
            onChange={(event) => setOnly(event.target.checked)}
          />
        </span>
        <Button
          data-design-id={designIds?.prev}
          disabled={!places.length || at === 0}
          onClick={() => move(-1)}
        >
          이전 바뀐 곳
        </Button>
        <Button
          data-design-id={designIds?.next}
          disabled={!places.length || at === places.length - 1}
          onClick={() => move(1)}
        >
          다음 바뀐 곳
        </Button>
        {diff ? (
          <span
            role="status"
            data-design-id={designIds?.count}
            className="self-center text-md text-text-muted"
          >
            {diffSummary(diff) || '달라진 것 없음'}
          </span>
        ) : null}
      </div>
      {extra?.(from, to)}
      {!ready ? (
        <p className="text-md text-text-muted">서로 다른 두 버전을 고르세요</p>
      ) : failed && !diff ? (
        <ErrorState
          error={failed}
          onRetry={() => {
            void before.refetch();
            void after.refetch();
          }}
        />
      ) : !diff ? (
        <p role="status" className="text-md text-text-muted">
          불러오는 중
        </p>
      ) : (
        <div
          ref={body}
          className="relative max-h-[60vh] overflow-y-auto rounded-card border border-surface-border bg-surface-raised"
        >
          <table aria-label={`버전 ${from}과 버전 ${to}의 칸`} className="w-full border-collapse">
            <thead className="sticky top-0">
              <tr>
                <th scope="col" className={TH}>
                  칸
                </th>
                <th scope="col" className={TH}>
                  버전 {from}
                </th>
                <th scope="col" className={TH}>
                  버전 {to}
                </th>
              </tr>
            </thead>
            <tbody>
              {diff.fields
                .filter((row) => !only || row.changed)
                .map((row) => (
                  <tr
                    key={row.key}
                    data-place={'f:' + row.key}
                    tabIndex={-1}
                    aria-current={current === 'f:' + row.key ? 'true' : undefined}
                    className={cn(
                      'outline-none',
                      current === 'f:' + row.key &&
                        'bg-state-selected ring-2 ring-focus-ring ring-inset',
                    )}
                  >
                    <th scope="row" className={cn(TD, 'text-left font-semibold text-text-strong')}>
                      {row.label}
                      {row.changed ? <span className="sr-only"> (바뀜)</span> : null}
                    </th>
                    <td
                      className={cn(
                        TD,
                        row.changed ? 'bg-tone-danger-bg text-tone-danger-fg' : 'text-text-muted',
                      )}
                    >
                      {row.changed && row.before ? (
                        <span aria-hidden="true" className="mr-1 font-mono">
                          −
                        </span>
                      ) : null}
                      {row.before || '—'}
                    </td>
                    <td
                      className={cn(
                        TD,
                        row.changed
                          ? 'bg-tone-success-bg text-tone-success-fg'
                          : 'text-text-default',
                      )}
                    >
                      {row.changed && row.after ? (
                        <span aria-hidden="true" className="mr-1 font-mono">
                          +
                        </span>
                      ) : null}
                      {row.after || '—'}
                    </td>
                  </tr>
                ))}
              {screen.lineArrays.map((array) => {
                const lines = diff.lines.filter(
                  (row) => row.array === array.name && (!only || row.kind !== '같음'),
                );
                if (!lines.length) return null;
                return [
                  <tr key={'h:' + array.name}>
                    <th
                      scope="colgroup"
                      colSpan={3}
                      className={cn(TH, 'bg-surface-sunken text-text-strong')}
                    >
                      {array.label}
                    </th>
                  </tr>,
                  ...lines.map((row) => (
                    <tr
                      key={row.key}
                      data-place={'l:' + row.key}
                      tabIndex={-1}
                      aria-current={current === 'l:' + row.key ? 'true' : undefined}
                      className={cn(
                        'outline-none',
                        current === 'l:' + row.key &&
                          'bg-state-selected ring-2 ring-focus-ring ring-inset',
                      )}
                    >
                      <th scope="row" className={cn(TD, 'text-left font-regular text-text-muted')}>
                        {row.kind === '같음' ? '같음' : `${MARK[row.kind]} ${row.kind}`}
                      </th>
                      <td
                        className={cn(
                          TD,
                          row.kind === '뺌' || row.kind === '바뀜'
                            ? 'bg-tone-danger-bg text-tone-danger-fg'
                            : 'text-text-muted',
                        )}
                      >
                        {row.before || '—'}
                      </td>
                      <td
                        className={cn(
                          TD,
                          row.kind === '더함' || row.kind === '바뀜'
                            ? 'bg-tone-success-bg text-tone-success-fg'
                            : 'text-text-default',
                        )}
                      >
                        {row.after || '—'}
                      </td>
                    </tr>
                  )),
                ];
              })}
              {only && !places.length ? (
                <tr>
                  <td colSpan={3} className={cn(TD, 'text-text-muted')}>
                    두 버전이 같습니다
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
