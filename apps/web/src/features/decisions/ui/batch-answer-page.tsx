import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import type { JudgmentAnswerResult, JudgmentForm } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, TextareaField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { sendAnswers, useRequestForm, useRequestRefresh, type GivenAnswer } from '../api/requests';
import { DecisionsHub } from './decisions-hub';

type Group = JudgmentForm['groups'][number];
type Item = Group['items'][number];

const BUNDLE_MEANING: Record<Group['bundle'], string> = {
  가: '추천대로 한 번에',
  나: '따로 설명이 필요',
  다: '추천 못 함',
};
const groupKey = (group: Group) => group.bundle + (group.blocks?.id ?? '');

interface Picked {
  choice?: number;
  skip: boolean;
  memo: string;
}

/** 고르지 않았으면 추천을 고른 것으로 시작한다(추천이 없으면 빈 채) */
const startOf = (item: Item): Picked => ({ choice: item.reco, skip: false, memo: '' });

/** 일괄 응답 — 열린 물음을 한 화면에서 고르고 한 번에 보낸다. 효력은 물음마다다 */
export function BatchAnswerPage({ projectId }: { projectId: string }) {
  const base = '/projects/' + encodeURIComponent(projectId) + '/decision-requests';
  const navigate = useNavigate();
  const form = useRequestForm(projectId);
  const refresh = useRequestRefresh(projectId);
  const [picked, setPicked] = useState<Record<string, Picked>>({});
  const [result, setResult] = useState<{
    sent: JudgmentAnswerResult;
    names: Record<string, string>;
  } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const requestKey = useRef<string | null>(null);
  const resultHead = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (result) resultHead.current?.focus();
  }, [result]);

  const items = form.data?.groups.flatMap((group) => group.items) ?? [];
  const stateOf = (item: Item) => picked[item.id] ?? startOf(item);
  const set = (item: Item, change: Partial<Picked>) => {
    requestKey.current = null;
    setPicked((old) => ({ ...old, [item.id]: { ...stateOf(item), ...change } }));
  };
  const ready = items.filter((item) => {
    const state = stateOf(item);
    return !state.skip && state.choice !== undefined;
  });
  const isUnpicked = (item: Item) => {
    const state = stateOf(item);
    return !state.skip && state.choice === undefined;
  };
  const unpicked = items.filter(isUnpicked).length;
  const skipped = items.filter((item) => stateOf(item).skip).length;
  const differing = ready.filter(
    (item) => item.reco !== undefined && stateOf(item).choice !== item.reco,
  ).length;

  const send = async () => {
    const answers: GivenAnswer[] = ready.map((item) => {
      const state = stateOf(item);
      return {
        item_id: item.id,
        item_version: item.version,
        choice: state.choice as number,
        ...(state.memo.trim() ? { utterance: state.memo.trim() } : {}),
      };
    });
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const sent = await sendAnswers(projectId, answers, requestKey.current);
      const names = Object.fromEntries(
        items.map((item) => [item.id, `${item.no ?? ''} ${item.question}`]),
      );
      requestKey.current = null;
      setPicked({});
      setResult({ sent, names });
      await refresh();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      setFailure(error instanceof HttpError ? (error.detail ?? error.title) : '보내지 못했습니다');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DecisionsHub projectId={projectId} tab="requests">
      <section data-screen-id="PG-DEC-11">
        <h2 data-design-id="PG-DEC-11:title" className="mb-3 text-xl font-bold text-text-strong">
          일괄 응답
          {items.length ? (
            <span className="ml-2 text-md font-normal text-text-muted">
              답할 물음 {items.length}
            </span>
          ) : null}
        </h2>
        {result ? (
          <div data-design-id="PG-DEC-11:t-res" className="mb-5">
            <h3 ref={resultHead} tabIndex={-1} className="mb-2 font-semibold">
              보낸 결과
            </h3>
            <ul role="status" className="flex flex-col gap-1">
              {result.sent.results.map((line) => (
                <li key={line.item_id}>
                  <b>{line.result}</b> — {result.names[line.item_id]}
                  {line.reason ? <span className="text-text-muted"> · {line.reason}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {form.isError && !form.data ? (
          <ErrorState
            error={form.error}
            title="답할 물음을 불러오지 못했습니다"
            onRetry={() => void form.refetch()}
            retrying={form.isFetching}
          />
        ) : !form.data ? (
          <p className="text-text-muted">불러오는 중…</p>
        ) : !items.length ? (
          <p>
            답할 물음이 없습니다.{' '}
            <span className="text-text-muted">
              답은 이 프로젝트의 승인 권한이 있는 구성원이 합니다.
            </span>{' '}
            <Link to={base} className="text-text-link underline">
              결정 요청 목록
            </Link>
          </p>
        ) : (
          <div className="flex flex-col gap-4 desktop:flex-row desktop:items-start">
            <details
              open
              data-design-id="PG-DEC-11:t-toc"
              className="desktop:sticky desktop:top-0 desktop:w-96 desktop:shrink-0"
            >
              <summary className="mb-2 cursor-pointer font-semibold">차례</summary>
              <DataTable
                label="물음 차례"
                rows={form.data.groups}
                rowKey={groupKey}
                emptyText="답할 물음이 없습니다"
                columns={[
                  {
                    key: 'bundle',
                    header: '묶음',
                    cell: (group) => (
                      <button
                        type="button"
                        className="text-left whitespace-nowrap text-text-link underline"
                        onClick={() =>
                          document
                            .getElementById('q-' + group.items[0]?.id)
                            ?.scrollIntoView({ block: 'start' })
                        }
                      >
                        {group.bundle} · {BUNDLE_MEANING[group.bundle]}
                      </button>
                    ),
                  },
                  {
                    key: 'blocks',
                    header: '막는 작업',
                    cell: (group) =>
                      group.blocks ? `${group.blocks.no} ${group.blocks.title}` : '—',
                  },
                  { key: 'count', header: '물음 수', cell: (group) => group.items.length },
                  {
                    key: 'unpicked',
                    header: '고르지 않은 수',
                    cell: (group) => group.items.filter(isUnpicked).length,
                  },
                ]}
              />
            </details>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {form.data.groups.map((group) =>
                group.items.map((item) => {
                  const state = stateOf(item);
                  const differs =
                    !state.skip && item.reco !== undefined && state.choice !== item.reco;
                  return (
                    <fieldset
                      key={item.id}
                      id={'q-' + item.id}
                      data-design-id="PG-DEC-11:d-item"
                      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
                    >
                      <legend className="px-1 text-lg font-semibold text-text-strong">
                        {item.no} {item.question}
                      </legend>
                      <div className={cn('flex flex-col gap-3', state.skip && 'opacity-60')}>
                        <div className="flex flex-wrap items-center gap-2 text-md text-text-muted">
                          <StatusBadge tone="info">
                            {group.bundle} · {BUNDLE_MEANING[group.bundle]}
                          </StatusBadge>
                          {group.blocks ? (
                            <span>
                              막는 작업 {group.blocks.no} {group.blocks.title}
                            </span>
                          ) : null}
                          {differs ? <StatusBadge tone="warning">추천과 다름</StatusBadge> : null}
                        </div>
                        {item.noreco_reason ? (
                          <p className="flex flex-wrap items-center gap-2 text-md">
                            <StatusBadge tone="warning">추천 못 함</StatusBadge>
                            {item.noreco_reason}
                          </p>
                        ) : null}
                        <div
                          data-design-id="PG-DEC-11:f-pick"
                          className="grid gap-2 tablet:grid-cols-2"
                        >
                          {item.options.map((option) => (
                            <label
                              key={option.line_id}
                              className={cn(
                                'flex gap-2 rounded-card border p-3',
                                !state.skip && state.choice === option.line_id
                                  ? 'border-text-link'
                                  : 'border-surface-border',
                              )}
                            >
                              <input
                                type="radio"
                                className="mt-1 self-start"
                                name={'pick-' + item.id}
                                checked={!state.skip && state.choice === option.line_id}
                                disabled={state.skip}
                                onChange={() => set(item, { choice: option.line_id })}
                              />
                              <span className="flex min-w-0 flex-col gap-1">
                                <span className="flex flex-wrap items-center gap-2">
                                  <b>{option.name}</b>
                                  {option.line_id === item.reco ? (
                                    <StatusBadge tone="success">추천</StatusBadge>
                                  ) : null}
                                </span>
                                <span>{option.effect}</span>
                                {option.cost ? (
                                  <span className="text-md text-text-muted">
                                    비용과 보장: {option.cost}
                                  </span>
                                ) : null}
                                {option.follow ? (
                                  <span className="text-md text-text-muted">
                                    후속: {option.follow}
                                  </span>
                                ) : null}
                              </span>
                            </label>
                          ))}
                        </div>
                        {isUnpicked(item) ? (
                          <p className="text-md text-tone-danger-fg">
                            이 물음은 추천이 없습니다 — 고르거나 "이번엔 답하지 않음"으로 두세요
                          </p>
                        ) : null}
                        {item.basis.length ? (
                          <ul aria-label="근거" className="flex flex-col gap-1 text-md">
                            {item.basis.map((line, index) => (
                              <li key={index} className="flex flex-wrap items-center gap-2">
                                {line.text}
                                <StatusBadge tone={line.mark === '확인함' ? 'success' : 'warning'}>
                                  {line.mark}
                                </StatusBadge>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                      <div data-design-id="PG-DEC-11:f-skip">
                        <Checkbox
                          label="이번엔 답하지 않음"
                          checked={state.skip}
                          onChange={(event) => set(item, { skip: event.target.checked })}
                        />
                      </div>
                      <div data-design-id="PG-DEC-11:f-memo">
                        <TextareaField
                          label="덧붙이는 말"
                          optional
                          rows={2}
                          maxLength={20000}
                          value={state.memo}
                          disabled={state.skip}
                          onChange={(event) => set(item, { memo: event.target.value })}
                        />
                      </div>
                    </fieldset>
                  );
                }),
              )}
            </div>
          </div>
        )}
        <div className="sticky bottom-0 z-sticky mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-surface-border bg-surface-bg py-3">
          {items.length ? (
            <p data-design-id="PG-DEC-11:n-sum">
              보낼 {ready.length} · 추천과 다름 {differing} · 답하지 않음 {skipped} · 고르지 않음{' '}
              {unpicked}
            </p>
          ) : null}
          {failure ? (
            <p role="alert" className="w-full text-tone-danger-fg">
              {failure}
            </p>
          ) : null}
          {leaving ? (
            <div role="alert" className="flex w-full flex-wrap items-center gap-2">
              <span>고른 답을 보내지 않고 나갈까요?</span>
              <Button variant="danger" onClick={() => void navigate(base)}>
                보내지 않고 나가기
              </Button>
              <Button onClick={() => setLeaving(false)}>계속 고르기</Button>
            </div>
          ) : null}
          <footer className="ml-auto flex flex-wrap gap-2">
            {items.length ? (
              <Button
                data-design-id="PG-DEC-11:b-send"
                variant="primary"
                disabled={!ready.length || unpicked > 0}
                busy={busy}
                busyLabel="보내는 중"
                onClick={() => void send()}
              >
                보내기
              </Button>
            ) : null}
            {Object.keys(picked).length ? (
              <Button data-design-id="PG-DEC-11:b-cancel" onClick={() => setLeaving(true)}>
                취소
              </Button>
            ) : (
              <LinkButton data-design-id="PG-DEC-11:b-cancel" to={base}>
                {result ? '목록으로' : '취소'}
              </LinkButton>
            )}
          </footer>
        </div>
      </section>
    </DecisionsHub>
  );
}
