import { useId, useState } from 'react';

import { useAllWork } from '../api/work';
import { workSteps, type StepGo } from '../model/work-steps';

/**
 * 다음 할 일 띠 — 제목 바로 아래 한 줄. 끝나지 않은 첫 차례와 그 까닭이 되는 수 · [가기] · 「n / m 차례 완료」 · [차례 펼치기].
 * 펼치면 차례마다 완료 / 미완 · 지금 센 값 · 완료 기준 · 가는 단추. 상태는 사람이 적지 않고 작업 자료에서 센다
 */
export function WorkNextBand({
  projectId,
  onGo,
}: {
  projectId: string;
  onGo: (go: Exclude<StepGo, null>) => void;
}) {
  const read = useAllWork(projectId, {});
  const [open, setOpen] = useState(false);
  const listId = useId();
  const steps = read.items ? workSteps(read.items) : undefined;
  const next = steps?.find((step) => !step.done);
  const done = steps?.filter((step) => step.done).length;
  const goButton = (go: StepGo, designId?: string) =>
    go ? (
      <button
        type="button"
        data-design-id={designId}
        className="rounded-md border border-surface-border-strong bg-surface-raised px-3 py-1 text-md font-semibold text-text-strong hover:bg-state-hover"
        onClick={() => onGo(go)}
      >
        가기 ›
      </button>
    ) : (
      <span className="text-md text-text-muted">기준선 화면에서 — 아직 열리지 않음</span>
    );
  return (
    <section
      aria-label="다음 할 일"
      data-design-id="PG-SCH-01:nx"
      className="mb-3 rounded-card border border-tone-warning-border bg-tone-warning-bg px-4 py-2"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <b className="text-md text-tone-warning-fg">다음 할 일</b>
        {!steps ? (
          <span role="status" className="text-md text-text-muted">
            세는 중…
          </span>
        ) : next ? (
          <>
            <span className="font-semibold text-text-strong">{next.label}</span>
            <span className="min-w-0 text-md text-text-muted">{next.value}</span>
            {goButton(next.go)}
          </>
        ) : (
          <span className="text-text-strong">손댈 것이 없습니다</span>
        )}
        {steps ? (
          <span className="ml-auto flex items-center gap-3 text-md text-text-muted">
            {done} / {steps.length} 차례 완료
            <button
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              className="text-text-link underline"
              onClick={() => setOpen((before) => !before)}
            >
              차례 {open ? '접기' : '펼치기'}
            </button>
          </span>
        ) : null}
      </div>
      {steps && open ? (
        <ol
          id={listId}
          className="mt-2 grid gap-1 border-t border-tone-warning-border pt-2 text-md"
        >
          {steps.map((step, at) => (
            <li key={step.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="w-5 text-right font-mono text-text-muted">{at + 1}</span>
              <span
                className={
                  step.done
                    ? 'w-10 font-semibold text-tone-success-fg'
                    : 'w-10 font-semibold text-tone-warning-fg'
                }
              >
                {step.done ? '완료' : '미완'}
              </span>
              <span className="w-32 font-semibold text-text-strong">{step.label}</span>
              <span className="text-text-strong">{step.value}</span>
              <span className="text-text-muted">— 완료 기준: {step.rule}</span>
              {step.done ? null : goButton(step.go)}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
