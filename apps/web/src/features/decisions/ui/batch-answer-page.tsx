import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import type { JudgmentAnswerResult, JudgmentForm } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, TextareaField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { sendAnswers, useRequestForm, useRequestRefresh, type GivenAnswer } from '../api/requests';
import { DecisionsHub } from './decisions-hub';

type Item = JudgmentForm['groups'][number]['items'][number];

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
          <>
            <nav aria-label="물음 차례" data-design-id="PG-DEC-11:t-toc" className="mb-4">
              <ol className="flex flex-col gap-1 text-md">
                {items.map((item) => (
                  <li key={item.id}>
                    <a href={'#q-' + item.id} className="text-text-link underline">
                      {item.no} {item.question}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            {form.data.groups.map((group) => (
              <div key={group.bundle + (group.blocks?.id ?? '')} className="mb-4">
                <h3 className="mb-2 font-semibold">
                  묶음 {group.bundle}
                  {group.blocks ? ` · 막는 작업 ${group.blocks.no} ${group.blocks.title}` : ''}
                </h3>
                {group.items.map((item) => {
                  const state = stateOf(item);
                  return (
                    <fieldset
                      key={item.id}
                      id={'q-' + item.id}
                      data-design-id="PG-DEC-11:d-item"
                      className="mb-3 flex flex-col gap-2 rounded-card border border-surface-border bg-surface-raised p-3"
                    >
                      <legend className="px-1 font-semibold">
                        {item.no} {item.question}
                      </legend>
                      {item.basis.length ? (
                        <ul className="text-md text-text-muted">
                          {item.basis.map((line, index) => (
                            <li key={index}>
                              {line.text} ({line.mark})
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {item.noreco_reason ? (
                        <p className="text-md">추천하지 못하는 이유: {item.noreco_reason}</p>
                      ) : null}
                      <div data-design-id="PG-DEC-11:f-pick" className="flex flex-col gap-1">
                        {item.options.map((option) => (
                          <label key={option.line_id} className="flex gap-2">
                            <input
                              type="radio"
                              name={'pick-' + item.id}
                              checked={!state.skip && state.choice === option.line_id}
                              disabled={state.skip}
                              onChange={() => set(item, { choice: option.line_id })}
                            />
                            <span>
                              <b>{option.name}</b>
                              {option.line_id === item.reco ? ' (추천)' : ''} — {option.effect}
                              {option.cost ? (
                                <span className="text-text-muted">
                                  {' '}
                                  · 비용과 보장: {option.cost}
                                </span>
                              ) : null}
                              {option.follow ? (
                                <span className="text-text-muted"> · 후속: {option.follow}</span>
                              ) : null}
                            </span>
                          </label>
                        ))}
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
                })}
              </div>
            ))}
            <p data-design-id="PG-DEC-11:n-sum" className="mb-2">
              보낼 답 {ready.length} · 남기는 물음 {items.length - ready.length}
            </p>
          </>
        )}
        {failure ? (
          <p role="alert" className="mb-2 text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        {leaving ? (
          <div role="alert" className="mb-2 flex flex-wrap items-center gap-2">
            <span>고른 답을 보내지 않고 나갈까요?</span>
            <Button variant="danger" onClick={() => void navigate(base)}>
              보내지 않고 나가기
            </Button>
            <Button onClick={() => setLeaving(false)}>계속 고르기</Button>
          </div>
        ) : null}
        <footer className="flex flex-wrap gap-2">
          {items.length ? (
            <Button
              data-design-id="PG-DEC-11:b-send"
              variant="primary"
              disabled={!ready.length}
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
      </section>
    </DecisionsHub>
  );
}
