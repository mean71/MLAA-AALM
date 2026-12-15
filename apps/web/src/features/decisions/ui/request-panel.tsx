import { useRef, useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import { Sheet } from '../../../shared/ui/shell/sheet';
import { createRequest, saveRequest, useBlockingWorks } from '../api/requests';
import {
  bundleOf,
  CHECKED,
  CLASSES,
  emptyBasis,
  emptyOption,
  missingOf,
  toRequestValues,
  TYPES,
  UNCHECKED,
  type BasisDraft,
  type OptionDraft,
  type RequestDraft,
} from '../model/requests';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

export interface RequestPanelProps {
  projectId: string;
  initial: RequestDraft;
  /** 고칠 때만 — 내가 본 버전을 함께 보낸다 */
  editing?: { id: string; version: number; no: string };
  onClose: () => void;
  onSaved: () => void;
}

/** 결정 요청 올리기 · 고치기 — 목록 옆의 패널 */
export function RequestPanel({ projectId, initial, editing, onClose, onSaved }: RequestPanelProps) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** 방금 더한 선택지 · 근거 줄 — 그 줄의 첫 칸으로 초점을 옮긴다 */
  const [added, setAdded] = useState('');
  const requestKey = useRef<string | null>(null);
  const fresh = useRef(100);
  const [workKeyword, setWorkKeyword] = useState('');
  const works = useBlockingWorks(projectId, workKeyword);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useEditGuard(dirty);
  const title = editing ? `${editing.no} 고치기` : '결정 요청 올리기';

  const set = <Key extends keyof RequestDraft>(key: Key, value: RequestDraft[Key]) =>
    setDraft((old) => ({ ...old, [key]: value }));
  const setOption = (key: string, change: Partial<OptionDraft>) =>
    set(
      'options',
      draft.options.map((option) => (option.key === key ? { ...option, ...change } : option)),
    );
  const setBasis = (key: string, change: Partial<BasisDraft>) =>
    set(
      'basis',
      draft.basis.map((basis) => (basis.key === key ? { ...basis, ...change } : basis)),
    );
  const nextKey = (prefix: string) => {
    fresh.current += 1;
    return prefix + fresh.current;
  };

  const close = () => {
    if (dirty) setLeaving(true);
    else onClose();
  };

  const save = async () => {
    const missing = missingOf(draft);
    setErrors(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const values = toRequestValues(draft);
      if (editing) await saveRequest(editing.id, editing.version, values, requestKey.current);
      else await createRequest(projectId, values, requestKey.current);
      requestKey.current = null;
      guard.release();
      onSaved();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      setFailure(
        error instanceof HttpError
          ? (error.errors[0]?.message ?? error.detail ?? error.title)
          : '저장하지 못했습니다',
      );
    } finally {
      setBusy(false);
    }
  };

  const workChoices = works.data?.items ?? [];

  return (
    <Sheet
      visible
      modal={false}
      overlay
      title={title}
      onClose={close}
      className="fixed inset-y-0 right-0 left-auto z-30 m-0 h-full max-h-full w-full max-w-xl overflow-y-auto border-l border-surface-border bg-surface-raised p-0 text-text-strong shadow-lg"
    >
      <form
        className="flex flex-col gap-4 p-4"
        data-screen-id="PG-DEC-12"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <header className="flex items-center gap-2">
          <h2
            tabIndex={-1}
            data-panel-title
            data-design-id="PG-DEC-12:title"
            className="min-w-0 flex-1 text-xl font-bold"
          >
            {title}
          </h2>
          <Button aria-label={title + ' 닫기'} onClick={close}>
            닫기
          </Button>
        </header>
        <div data-design-id="PG-DEC-12:ask" className="flex flex-col gap-4">
          <div data-design-id="PG-DEC-12:f-q">
            <TextareaField
              label="물음"
              rows={3}
              value={draft.question}
              maxLength={4000}
              error={errors['question']}
              onChange={(event) => set('question', event.target.value)}
            />
          </div>
          <div className="grid gap-3 tablet:grid-cols-2">
            <div data-design-id="PG-DEC-12:f-cat">
              <SelectField
                label="분류"
                value={draft.category}
                disabled={!!editing}
                error={errors['category']}
                onChange={(event) => set('category', event.target.value)}
              >
                <option value="">고르기</option>
                {CLASSES.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </SelectField>
            </div>
            <div data-design-id="PG-DEC-12:f-kind">
              <SelectField
                label="종류"
                value={draft.type}
                disabled={!!editing}
                error={errors['type']}
                onChange={(event) => set('type', event.target.value)}
              >
                <option value="">고르기</option>
                {TYPES.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </SelectField>
            </div>
          </div>
          <div data-design-id="PG-DEC-12:f-block" className="flex flex-col gap-2">
            <TextField
              label="막는 작업 찾기"
              optional
              value={workKeyword}
              onChange={(event) => setWorkKeyword(event.target.value)}
            />
            <SelectField
              label="막는 작업"
              optional
              value={draft.blocks}
              onChange={(event) => {
                const chosen = workChoices.find((work) => work.id === event.target.value);
                setDraft((old) => ({
                  ...old,
                  blocks: event.target.value,
                  blocksVersion: chosen?.version ?? null,
                }));
              }}
            >
              <option value="">없음 — 언젠가 정할 것</option>
              {draft.blocks && !workChoices.some((work) => work.id === draft.blocks) ? (
                <option value={draft.blocks}>지금 고른 작업</option>
              ) : null}
              {workChoices.map((work) => (
                <option key={work.id} value={work.id}>
                  {work.no} {work.title}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        <fieldset data-design-id="PG-DEC-12:t-opt" className="flex flex-col gap-3">
          <legend className="mb-2 font-semibold">선택지</legend>
          {draft.options.map((option, index) => (
            <div
              key={option.key}
              className="flex flex-col gap-2 rounded-card border border-surface-border p-3"
            >
              <div data-design-id="PG-DEC-12:f-oname">
                <TextField
                  label={`선택지 ${index + 1} 이름`}
                  autoFocus={option.key === added}
                  value={option.name}
                  maxLength={300}
                  error={errors['name-' + option.key]}
                  onChange={(event) => setOption(option.key, { name: event.target.value })}
                />
              </div>
              <div data-design-id="PG-DEC-12:f-oeff">
                <TextareaField
                  label={`선택지 ${index + 1} — 고르면 무엇이 바뀌나`}
                  rows={2}
                  value={option.effect}
                  maxLength={4000}
                  error={errors['effect-' + option.key]}
                  onChange={(event) => setOption(option.key, { effect: event.target.value })}
                />
              </div>
              <div data-design-id="PG-DEC-12:f-ocost">
                <TextareaField
                  label={`선택지 ${index + 1} 비용과 보장`}
                  optional
                  rows={1}
                  value={option.cost}
                  maxLength={4000}
                  onChange={(event) => setOption(option.key, { cost: event.target.value })}
                />
              </div>
              <div data-design-id="PG-DEC-12:f-onext">
                <TextareaField
                  label={`선택지 ${index + 1} 후속`}
                  optional
                  rows={1}
                  value={option.follow}
                  maxLength={4000}
                  onChange={(event) => setOption(option.key, { follow: event.target.value })}
                />
              </div>
              {draft.options.length > 1 ? (
                <Button
                  variant="text"
                  onClick={() =>
                    setDraft((old) => ({
                      ...old,
                      options: old.options.filter((other) => other.key !== option.key),
                      recommend: old.recommend === option.key ? '' : old.recommend,
                    }))
                  }
                >
                  {`선택지 ${index + 1} 빼기`}
                </Button>
              ) : null}
            </div>
          ))}
          <Button
            data-design-id="PG-DEC-12:b-oadd"
            onClick={() => {
              const key = nextKey('o');
              setAdded(key);
              set('options', [...draft.options, emptyOption(key)]);
            }}
          >
            선택지 더하기
          </Button>
        </fieldset>

        <div data-design-id="PG-DEC-12:ev" className="flex flex-col gap-4">
          <div data-design-id="PG-DEC-12:f-rec">
            <SelectField
              label="추천"
              value={draft.recommend}
              error={errors['recommend']}
              onChange={(event) => set('recommend', event.target.value)}
            >
              <option value="">고르기</option>
              {draft.options.map((option, index) => (
                <option key={option.key} value={option.key}>
                  {index + 1}. {option.name}
                </option>
              ))}
              <option value="none">추천하지 못함</option>
            </SelectField>
          </div>
          {draft.recommend === 'none' ? (
            <div data-design-id="PG-DEC-12:f-recwhy">
              <TextareaField
                label="추천하지 못하는 이유"
                rows={2}
                value={draft.noReason}
                maxLength={4000}
                error={errors['noReason']}
                onChange={(event) => set('noReason', event.target.value)}
              />
            </div>
          ) : null}

          <fieldset data-design-id="PG-DEC-12:t-ev" className="flex flex-col gap-3">
            <legend className="mb-2 font-semibold">근거</legend>
            {draft.basis.map((basis, index) => (
              <div key={basis.key} className="flex flex-col gap-2">
                <div data-design-id="PG-DEC-12:f-ev">
                  <TextareaField
                    label={`근거 ${index + 1}`}
                    autoFocus={basis.key === added}
                    rows={2}
                    value={basis.text}
                    maxLength={4000}
                    onChange={(event) => setBasis(basis.key, { text: event.target.value })}
                  />
                </div>
                <div data-design-id="PG-DEC-12:f-evk">
                  <SelectField
                    label={`근거 ${index + 1} 확인했나`}
                    value={basis.mark}
                    onChange={(event) => setBasis(basis.key, { mark: event.target.value })}
                  >
                    <option value={CHECKED}>{CHECKED}</option>
                    <option value={UNCHECKED}>{UNCHECKED}</option>
                  </SelectField>
                </div>
              </div>
            ))}
            {errors['basis'] ? (
              <p role="alert" className="text-tone-danger-fg">
                {errors['basis']}
              </p>
            ) : null}
            <Button
              data-design-id="PG-DEC-12:b-evadd"
              onClick={() => {
                const key = nextKey('b');
                setAdded(key);
                set('basis', [...draft.basis, emptyBasis(key)]);
              }}
            >
              근거 더하기
            </Button>
          </fieldset>
        </div>

        <p data-design-id="PG-DEC-12:f-bundle" className="text-md text-text-muted">
          묶음 종류 <b>{bundleOf(draft)}</b> — 가: 확인한 근거로 추천 · 나: 확인하지 않은 근거가
          있음 · 다: 추천 없음
        </p>
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        {leaving ? (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            <span>저장하지 않은 내용을 버리고 닫을까요?</span>
            <Button variant="danger" onClick={onClose}>
              버리고 닫기
            </Button>
            <Button onClick={() => setLeaving(false)}>계속 쓰기</Button>
          </div>
        ) : null}
        <footer className="flex gap-2">
          <Button
            data-design-id="PG-DEC-12:b-save"
            type="submit"
            variant="primary"
            busy={busy}
            busyLabel="저장하는 중"
          >
            {editing ? '저장' : '올리기'}
          </Button>
          <Button data-design-id="PG-DEC-12:b-cancel" onClick={close}>
            취소
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
