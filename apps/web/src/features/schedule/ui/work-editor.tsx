import { useEffect, useRef, useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import { errorMessage } from '../../../shared/ui/state/state-panel';
import {
  FIELD_OF_PATH,
  LEVELS,
  validateDraft,
  type DraftErrors,
  type WorkDraft,
} from '../model/work';

/**
 * 작업의 입력 카드 — 새 작업은 목록 맨 위에, 고치기는 작업 상세 본문에 펼친다(대화 상자를 띄우지 않는다).
 * 꼭 넣는 칸에는 표시가 없고, 비워도 되는 칸에만 「선택」이 붙는다.
 */
export function WorkEditor({
  title,
  initial,
  parents,
  parentsMore,
  onParentSearch,
  submitLabel,
  onSave,
  onClose,
  designIds,
}: {
  title: string;
  initial: WorkDraft;
  /** 상위로 고를 수 있는 작업(ID → 보이는 이름) */
  parents: ReadonlyArray<readonly [string, string]>;
  /** 고를 거리가 한 번에 읽은 것보다 많은가 — 그러면 이름으로 좁혀 찾게 한다 */
  parentsMore?: boolean;
  onParentSearch?: (keyword: string) => void;
  submitLabel: string;
  onSave: (draft: WorkDraft) => Promise<void>;
  onClose: () => void;
  designIds?: Partial<Record<'name' | 'level' | 'up' | 'done' | 'due' | 'save' | 'cancel', string>>;
}) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const card = useRef<HTMLElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<WorkDraft>) => setDraft((before) => ({ ...before, ...patch }));

  // 카드를 펼치면 첫 칸으로 — 키보드로 [작업 더하기] · [편집]을 누른 사람이 카드를 찾아 헤매지 않는다
  useEffect(() => {
    nameField.current?.focus();
  }, []);
  // 저장이 막히면 첫 오류 칸으로 — 칸 아래 오류 글을 바로 읽는다
  useEffect(() => {
    if (Object.keys(errors).length)
      card.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const submit = async () => {
    if (saving.current) return;
    const found = validateDraft(draft);
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) return;
    saving.current = true;
    setBusy(true);
    try {
      await onSave(draft);
    } catch (error) {
      // 서버가 칸을 짚어 거부하면 그 칸 아래에, 아니면 카드 위에 까닭을 보인다
      const fromServer: DraftErrors = {};
      if (error instanceof HttpError)
        for (const issue of error.errors) {
          const field = FIELD_OF_PATH[issue.field];
          if (field) fromServer[field] = issue.message ?? '값을 다시 확인해 주세요';
        }
      if (Object.keys(fromServer).length) setErrors(fromServer);
      else setFailure(errorMessage(error));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <section
      ref={card}
      aria-label={title}
      className="mb-3 flex flex-col gap-3 rounded-md border border-surface-border bg-surface-raised p-4"
    >
      <h2 className="text-xl font-semibold text-text-strong">{title}</h2>
      {failure ? (
        <p role="alert" className="text-md text-status-danger">
          {failure}
        </p>
      ) : null}
      <div className="grid gap-3 tablet:grid-cols-2">
        <TextField
          ref={nameField}
          data-design-id={designIds?.name}
          label="작업 이름"
          maxLength={200}
          value={draft.name}
          error={errors.name}
          onChange={(event) => set({ name: event.target.value })}
        />
        <SelectField
          data-design-id={designIds?.level}
          label="계층"
          value={draft.level}
          error={errors.level}
          onChange={(event) => set({ level: event.target.value })}
        >
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </SelectField>
        <SelectField
          data-design-id={designIds?.up}
          label="상위 작업"
          optional
          value={draft.parentId}
          error={errors.parentId}
          onChange={(event) => set({ parentId: event.target.value })}
        >
          <option value="">없음 — 맨 위 작업</option>
          {parents.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        {parentsMore && onParentSearch ? (
          <TextField
            label="상위 작업 찾기"
            optional
            type="search"
            hint="작업이 많아 일부만 보입니다 — 번호나 이름으로 좁힙니다"
            onChange={(event) => onParentSearch(event.target.value)}
          />
        ) : null}
        <TextField
          label="형제 안 순서"
          inputMode="numeric"
          value={draft.order}
          error={errors.order}
          hint="같은 상위 아래에서 몇 번째인지"
          onChange={(event) => set({ order: event.target.value })}
        />
      </div>
      <TextareaField
        data-design-id={designIds?.done}
        label="완료 기준"
        rows={3}
        maxLength={20000}
        value={draft.done}
        error={errors.done}
        placeholder="무엇이 되면 끝난 것인지 — 가릴 수 있는 문장으로"
        onChange={(event) => set({ done: event.target.value })}
      />
      <div className="grid gap-3 tablet:grid-cols-3">
        <TextField
          label="시작 예정"
          type="date"
          optional
          value={draft.startPlan}
          error={errors.startPlan}
          onChange={(event) => set({ startPlan: event.target.value })}
        />
        <TextField
          data-design-id={designIds?.due}
          label="마감"
          type="date"
          optional
          value={draft.due}
          error={errors.due}
          onChange={(event) => set({ due: event.target.value })}
        />
        <TextField
          label="추정 크기"
          optional
          maxLength={100}
          value={draft.size}
          error={errors.size}
          hint="예: 3일, 중간"
          onChange={(event) => set({ size: event.target.value })}
        />
      </div>
      <div className="flex gap-2">
        <Button
          data-design-id={designIds?.save}
          variant="primary"
          disabled={busy}
          onClick={() => void submit()}
        >
          {submitLabel}
        </Button>
        <Button data-design-id={designIds?.cancel} disabled={busy} onClick={onClose}>
          취소
        </Button>
      </div>
    </section>
  );
}
