import { useRef, useState } from 'react';

import { proposeChange } from '../../change';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button, IconButton } from '../../../shared/ui/base/button';
import { SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { Icon } from '../../../shared/ui/icon/icon';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { createDecision, saveDecision, useDecisionMembers } from '../api/decisions';
import {
  proposalChanges,
  toFieldValues,
  type ClauseDraft,
  type DecisionDraft,
  type StoredStatus,
} from '../model/decisions';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

export interface DecisionEditorProps {
  projectId: string;
  /** 고칠 결정(없으면 새로 쓴다) */
  editing?: { id: string; no: string; version: number; status: StoredStatus };
  /** 승인된 결정이면 저장하지 않고 바뀌는 칸을 변경 요청으로 올린다 */
  propose?: boolean;
  initial: DecisionDraft;
  /** 저장한 결정(변경 요청이면 올린 요청)의 ID */
  onSaved: (id: string) => void;
  onCancel: () => void;
}

/**
 * 의사결정 편집 양식 — 본문 탭과 같은 차례의 전체 폭 양식(대화 상자가 아니다). 새로 쓰면 제안 상태의 버전 1, 제안을 고치면 새 버전, 승인된 결정이면
 * 바뀌는 칸마다 새 값을 담은 변경 요청을 올린다(승인되기 전에는 결정이 그대로다). 조항 번호는 저장할 때 서버가 매긴다.
 */
export function DecisionEditor({
  projectId,
  editing,
  propose = false,
  initial,
  onSaved,
  onCancel,
}: DecisionEditorProps) {
  const members = useDecisionMembers(projectId);
  const [draft, setDraft] = useState<DecisionDraft>(initial);
  const [clauseText, setClauseText] = useState('');
  // 고치는 중인 조항(열쇠) — 아래 칸에서 본문을 고친다
  const [clauseEditing, setClauseEditing] = useState<string | null>(null);
  const [clauseRemoving, setClauseRemoving] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const requestKey = useRef<string | null>(null);
  const fresh = useRef(0);
  const set = <Key extends keyof DecisionDraft>(key: Key, value: DecisionDraft[Key]) =>
    setDraft((old) => ({ ...old, [key]: value }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || clauseText.trim() !== '';
  const guard = useEditGuard(dirty);

  const addClause = () => {
    const text = clauseText.trim();
    if (!text) return;
    if (clauseEditing) {
      set(
        'clauses',
        draft.clauses.map((clause) =>
          clause.key === clauseEditing ? { ...clause, text } : clause,
        ),
      );
      setClauseEditing(null);
    } else {
      fresh.current += 1;
      set('clauses', [...draft.clauses, { key: 'n' + fresh.current, text }]);
    }
    setClauseText('');
    setErrors((old) => ({ ...old, clauses: '' }));
  };

  const save = async () => {
    const missing: Record<string, string> = {};
    if (!draft.title.trim()) missing.title = '제목을 적어 주세요';
    if (!draft.date) missing.date = '결정일을 골라 주세요';
    if (!draft.owner) missing.owner = '담당을 골라 주세요';
    if (!draft.context.trim()) missing.context = '맥락을 적어 주세요';
    if (!draft.clauses.length) missing.clauses = '정한 내용을 조항으로 하나 이상 적어 주세요';
    if (propose && !reason.trim()) missing.reason = '바꾸는 이유를 적어 주세요';
    setErrors(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    setFailure(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (editing && propose) {
        const changes = proposalChanges(initial, draft);
        if (!changes.length) {
          setFailure('바뀐 것이 없습니다');
          return;
        }
        const changeId = await proposeChange(
          projectId,
          { target_id: editing.id, seen_ver: editing.version, changes },
          reason,
          requestKey.current,
        );
        guard.release();
        onSaved(changeId);
      } else if (editing) {
        await saveDecision(
          editing.id,
          editing.version,
          draft.title,
          toFieldValues(draft, editing.status),
          requestKey.current,
        );
        guard.release();
        onSaved(editing.id);
      } else {
        const madeId = await createDecision(
          projectId,
          draft.title,
          toFieldValues(draft),
          requestKey.current,
        );
        guard.release();
        onSaved(madeId);
      }
      requestKey.current = null;
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      setFailure(
        error instanceof HttpError && problemShape(error) === 'stale-version'
          ? '다른 사람이 먼저 고쳤습니다 — 새로 불러온 뒤 다시 저장해 주세요. 적은 값은 그대로 있습니다'
          : error instanceof HttpError && error.detail
            ? error.detail
            : '저장하지 못했습니다',
      );
    } finally {
      setBusy(false);
    }
  };

  const heading = !editing
    ? '결정 기록 쓰기'
    : propose
      ? `${editing.no} 변경 요청으로 올리기`
      : `${editing.no} 편집`;
  return (
    <div data-screen-id="PG-DEC-04">
      <PageHead titleDesignId="PG-DEC-04:title" title={heading} />
      {propose ? (
        <p className="mb-3 text-md text-text-muted">
          채택된 결정은 바로 고치지 않습니다 — 바꿀 내용을 변경 요청으로 올리고, 승인되기 전에는
          결정이 그대로입니다
        </p>
      ) : null}
      <form
        noValidate
        aria-label={heading}
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        <TextField
          data-design-id="PG-DEC-04:f-title"
          label="제목"
          maxLength={200}
          autoComplete="off"
          value={draft.title}
          error={errors.title}
          onChange={(event) => set('title', event.target.value)}
        />
        <div className="grid gap-4 desktop:grid-cols-12">
          <section className="flex min-w-0 flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-8">
            <h2 className="text-lg font-semibold text-text-strong">맥락과 정한 내용</h2>
            <TextareaField
              data-design-id="PG-DEC-04:f-ctx"
              label="맥락"
              rows={4}
              value={draft.context}
              error={errors.context}
              onChange={(event) => set('context', event.target.value)}
            />
            <section aria-label="결정 내용 항목" className="flex flex-col gap-2">
              <h3 className="text-md font-semibold text-text-muted">결정 내용 항목</h3>
              <div data-design-id="PG-DEC-04:t-cl">
                <DataTable<ClauseDraft>
                  label="결정 내용 항목"
                  columns={[
                    {
                      key: 'no',
                      header: '조항',
                      cell: (clause) =>
                        clause.no ? (
                          <span className="font-mono">{clause.no}</span>
                        ) : (
                          <span className="text-text-muted">저장하면 매겨집니다</span>
                        ),
                    },
                    {
                      key: 'text',
                      header: '본문',
                      cell: (clause) => <span className="whitespace-pre-wrap">{clause.text}</span>,
                    },
                    {
                      key: 'actions',
                      header: '줄 동작',
                      cell: (clause) =>
                        clauseRemoving === clause.key ? (
                          <span className="flex flex-wrap items-center gap-1">
                            <span className="text-md">이 조항을 뺄까요?</span>
                            <Button
                              variant="danger"
                              onClick={() => {
                                set(
                                  'clauses',
                                  draft.clauses.filter((item) => item.key !== clause.key),
                                );
                                setClauseRemoving(null);
                                if (clauseEditing === clause.key) {
                                  setClauseEditing(null);
                                  setClauseText('');
                                }
                              }}
                            >
                              빼기
                            </Button>
                            <Button onClick={() => setClauseRemoving(null)}>
                              {t('common.cancel')}
                            </Button>
                          </span>
                        ) : (
                          <span className="flex gap-1">
                            <IconButton
                              label={`조항 편집 — ${clause.text.slice(0, 20)}`}
                              onClick={() => {
                                setClauseEditing(clause.key);
                                setClauseText(clause.text);
                              }}
                            >
                              <Icon name="pen" size="sm" />
                            </IconButton>
                            <IconButton
                              label={`조항 삭제 — ${clause.text.slice(0, 20)}`}
                              onClick={() => setClauseRemoving(clause.key)}
                            >
                              <Icon name="trash" size="sm" />
                            </IconButton>
                          </span>
                        ),
                    },
                  ]}
                  rows={draft.clauses}
                  rowKey={(clause) => clause.key}
                  emptyText="아직 적은 조항이 없습니다 — 아래에 정한 것을 하나씩 적어 더합니다"
                />
              </div>
              <TextareaField
                data-design-id="PG-DEC-04:f-cl"
                label={clauseEditing ? '조항 본문 고치기' : '조항 본문'}
                rows={2}
                value={clauseText}
                error={errors.clauses || undefined}
                onChange={(event) => setClauseText(event.target.value)}
              />
              <div className="flex gap-2">
                <Button
                  data-design-id="PG-DEC-04:b-cladd"
                  disabled={!clauseText.trim()}
                  onClick={addClause}
                >
                  {clauseEditing ? '조항 고치기' : '조항 더하기'}
                </Button>
                {clauseEditing ? (
                  <Button
                    onClick={() => {
                      setClauseEditing(null);
                      setClauseText('');
                    }}
                  >
                    {t('common.cancel')}
                  </Button>
                ) : null}
              </div>
            </section>
          </section>
          <section className="flex min-w-0 flex-col gap-3 self-start rounded-card border border-surface-border bg-surface-raised p-4 desktop:col-span-4">
            <h2 className="text-lg font-semibold text-text-strong">개요</h2>
            <div className="flex flex-col gap-3">
              <TextField
                data-design-id="PG-DEC-04:f-date"
                label="결정일"
                type="date"
                value={draft.date}
                error={errors.date}
                onChange={(event) => set('date', event.target.value)}
              />
              <SelectField
                data-design-id="PG-DEC-04:f-owner"
                label="담당"
                value={draft.owner}
                error={errors.owner}
                onChange={(event) => set('owner', event.target.value)}
              >
                <option value="">고르기</option>
                {draft.owner && members.loaded && !members.names.has(draft.owner) ? (
                  <option value={draft.owner}>지금 프로젝트 구성원이 아닌 사람</option>
                ) : null}
                {[...members.names].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </SelectField>
            </div>
            <p className="text-md text-text-muted">
              관련 요구와 대체 · 보완하는 결정은 저장한 뒤 [추적 링크] 탭에서 잇습니다
            </p>
          </section>
          <section className="grid min-w-0 gap-3 rounded-card border border-surface-border bg-surface-raised p-4 tablet:grid-cols-2 desktop:col-span-12">
            <h2 className="text-lg font-semibold text-text-strong tablet:col-span-2">
              대안과 결과
            </h2>
            <TextareaField
              data-design-id="PG-DEC-04:f-alt"
              label="검토한 대안"
              optional
              rows={3}
              value={draft.options}
              onChange={(event) => set('options', event.target.value)}
            />
            <TextareaField
              data-design-id="PG-DEC-04:f-res"
              label="결과"
              optional
              rows={3}
              value={draft.result}
              onChange={(event) => set('result', event.target.value)}
            />
          </section>
        </div>
        {propose ? (
          <TextareaField
            data-design-id="PG-DEC-04:f-why"
            label="바꾸는 이유"
            rows={2}
            value={reason}
            error={errors.reason}
            onChange={(event) => setReason(event.target.value)}
          />
        ) : null}
        {discarding ? (
          <div
            role="group"
            aria-label={t('common.discardAsk')}
            className="flex flex-wrap items-center gap-2 rounded-card border border-tone-warning-border bg-tone-warning-bg p-3"
          >
            <span className="text-md text-text-strong">{t('common.discardAsk')}</span>
            <Button variant="danger" onClick={onCancel}>
              {t('common.discard')}
            </Button>
            <Button onClick={() => setDiscarding(false)}>{t('common.keepEditing')}</Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button data-design-id="PG-DEC-04:b-save" type="submit" variant="primary" busy={busy}>
              {propose ? '변경 요청으로 올리기' : '저장'}
            </Button>
            <Button
              data-design-id="PG-DEC-04:b-cancel"
              disabled={busy}
              onClick={() => (dirty ? setDiscarding(true) : onCancel())}
            >
              {t('common.cancel')}
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
