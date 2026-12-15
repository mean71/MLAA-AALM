import { readLatestRequirement } from '../api/requirements';
import { useAreas } from '../api/areas';

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import type { FieldValuesReq } from '../../../shared/api/generated/types.gen';
import { applyFormErrors } from '../../../shared/api/form-errors';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Checkbox, SelectField, TextareaField, TextField } from '../../../shared/ui/base/field';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { diffFields, proposeChange } from '../../change';
import { createTraceLink } from '../../trace';
import {
  APPLICABLE_FIELDS,
  PRIORITY_EMPTY,
  requirementPriority,
  toFieldValues,
  type RequirementDraft,
} from '../model/requirements';
import { createRequirement, saveRequirementVersion } from '../api/requirements';
import { useQ } from '../../../shared/api/queries.generated';
import { AssignmentField } from './assignment-field';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

export interface EditingRequirement {
  id: string;
  no: string;
  version: number;
  title: string;
  fieldValues: Partial<FieldValuesReq>;
  gitLink?: string;
  description?: string;
}

/** 하위 요구를 만들 때의 상위 요구 — 저장한 뒤 새 요구에서 이 요구로 상위 링크를 잇는다 */
export interface ParentRequirementRef {
  id: string;
  no: string;
  title: string;
  version: number;
}

/** 저장 전 비교와 충돌 때도 적은 값을 남기는 요구 편집 패널. */
export function RequirementEditor({
  projectId,
  editing,
  initialAreaId = '',
  propose = false,
  proposal,
  parent = null,
  onClose,
  onSaved,
}: {
  projectId: string;
  editing: EditingRequirement | null;
  initialAreaId?: string;
  propose?: boolean;
  /**
   * 다시 올리기 — 낡은 변경 요청이 바꾸려던 값(칸 키 → 새 값, 이름은 title). 편집 칸을 이 값으로 채우고,
   * 견주는 바탕(지금 값)은 그대로 둔다. note는 채웠다는 안내
   */
  proposal?: { values: Readonly<Record<string, unknown>>; note: string };
  parent?: ParentRequirementRef | null;
  onClose: () => void;
  onSaved: (recordId: string) => void;
}) {
  const areas = useAreas(projectId);
  // 새로 고를 수 있는 영역은 후보 · 승인 상태만 — 이미 든 영역은 그대로 둔다
  const selectable = useAreas(projectId, true, 'select');
  const before = editing?.fieldValues ?? {};
  // 편집 칸의 처음 값 — 다시 올리기면 요청이 바꾸려던 값이 지금 값 위에 얹힌다
  const start = {
    ...before,
    ...(proposal?.values as Partial<FieldValuesReq> | undefined),
  } as Partial<FieldValuesReq>;
  const startTitle =
    typeof proposal?.values.title === 'string' ? proposal.values.title : (editing?.title ?? '');
  const commonAreaId = areas.data?.find((area) => area.is_common)?.id ?? '';
  const areaChoices = (selectable.data ?? []).concat(
    areas.data?.filter(
      (area) =>
        area.id === before['req.group'] && !selectable.data?.some((item) => item.id === area.id),
    ) ?? [],
  );
  const form = useForm<RequirementDraft & { reason: string }>({
    mode: 'onBlur',
    defaultValues: {
      title: startTitle,
      // 새 요구는 「기능」에서 시작하고, 분류를 비운 요구를 고칠 때는 비운 채 연다
      kind: start['req.class'] ?? (editing ? '' : '기능'),
      areaId: start['req.group'] ?? initialAreaId,
      status: start['req.status'] ?? '후보',
      solution: start['req.solution'] ?? '',
      memo: start['req.memo'] ?? '',
      order: start['req.order'],
      gitLink: editing?.gitLink ?? '',
      description: editing?.description ?? '',
      fields: before['rqa.area'] ?? [],
      driver: start['req.driver'] ?? false,
      warnAck: false,
      reason: '',
    },
  });
  const { register, formState, watch } = form;
  // 아키텍처 대상은 사람이 바꿨거나 다시 올리는 요청이 바꾸려던 때만 싣는다
  const driverChanged = () =>
    form.getFieldState('driver').isDirty || (!!proposal && 'req.driver' in proposal.values);
  const { errors, isDirty } = formState;
  const guard = useEditGuard(isDirty);
  const draft = watch();
  // 선택지가 늦게 도착해도 목차에서 넘긴 초기 선택을 잃지 않는다. 사용자가 바꾼 칸은 건드리지 않는다.
  // 목차에서 보던 영역이 없으면 공통 영역이 기본이다.
  useEffect(() => {
    if (editing || form.getFieldState('areaId').isDirty || !selectable.data) return;
    const pick = selectable.data.some((area) => area.id === initialAreaId)
      ? initialAreaId
      : selectable.data.some((area) => area.id === commonAreaId)
        ? commonAreaId
        : '';
    // 선택지가 그려진 뒤에 다시 놓아야 칸에 보인다(같은 값이어도)
    if (pick) form.setValue('areaId', pick);
  }, [selectable.data, editing, form, initialAreaId, commonAreaId]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [latest, setLatest] = useState<{ version: number; title: string } | null>(null);
  const [latestBusy, setLatestBusy] = useState(false);
  const requestKey = useRef<string | null>(null);
  // 하위 요구는 만든 뒤 상위 링크를 잇는다 — 잇기만 실패하면 다시 저장할 때 요구를 또 만들지 않는다
  const [created, setCreated] = useState<string | null>(null);
  // 새 요구에서 고른 상위 요구 — 저장한 뒤 하위 요구 만들기와 같은 상위 링크를 잇는다
  const [pickedParent, setPickedParent] = useState<ParentRequirementRef | null>(null);
  const linkTo = parent ?? pickedParent;
  const linkKey = useRef<string | null>(null);
  const onSave = form.handleSubmit(async ({ reason, ...entered }) => {
    // 고치기 · 변경 요청에서 아키텍처 대상은 사람이 바꿨을 때만 싣는다
    const value = editing && !driverChanged() ? { ...entered, driver: undefined } : entered;
    setBusy(true);
    setFailure(null);
    setStale(false);
    requestKey.current ??= crypto.randomUUID();
    try {
      if (editing && propose) {
        const changes = diffFields(
          { title: editing.title, ...before },
          { title: value.title.trim(), ...toFieldValues(value, before) },
        );
        if (!changes.length) {
          setFailure(t('req.propose.nothing'));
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
        await saveRequirementVersion(
          editing.id,
          editing.version,
          value.title,
          toFieldValues(value, before),
          requestKey.current,
          {
            ...(value.gitLink?.trim() !== (editing.gitLink ?? '')
              ? { git_link: value.gitLink?.trim() || null }
              : {}),
            ...(value.description?.trim() !== (editing.description ?? '')
              ? { description: value.description?.trim() || null }
              : {}),
            ...(value.warnAck ? { warn_ack: true } : {}),
          },
        );
        guard.release();
        onSaved(editing.id);
      } else {
        const id = created ?? (await createRequirement(projectId, value, requestKey.current));
        if (linkTo) {
          linkKey.current ??= crypto.randomUUID();
          try {
            await createTraceLink(
              { fromId: id, fromVer: 1, toId: linkTo.id, toVer: linkTo.version, kind: '상위' },
              linkKey.current,
            );
          } catch (error) {
            if (error instanceof HttpError && error.status !== 0) linkKey.current = null;
            setCreated(id);
            setFailure(t('req.child.linkFailed'));
            return;
          }
        }
        guard.release();
        onSaved(id);
      }
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      const shape = error instanceof HttpError ? problemShape(error) : null;
      setStale(shape === 'stale-version');
      applyFormErrors(error, form.setError, {
        '/title': 'title',
        '/git_link': 'gitLink',
        '/description': 'description',
        '/field_values/rqa.area': 'fields',
        '/field_values/req.driver': 'driver',
        '/field_values/req.class': 'kind',
        '/field_values/req.group': 'areaId',
        '/field_values/req.status': 'status',
        '/field_values/req.solution': 'solution',
        '/field_values/req.memo': 'memo',
        '/field_values/req.order': 'order',
        '/warn_ack': 'warnAck',
        '/reason': 'reason',
      });
      setFailure(
        shape === 'stale-version'
          ? t('req.edit.stale')
          : shape === 'action-blocked'
            ? t(propose ? 'req.propose.forbidden' : 'req.edit.forbidden')
            : t(propose ? 'req.propose.failed' : 'req.edit.failed'),
      );
    } finally {
      setBusy(false);
    }
  });
  const compare = editing
    ? [
        { label: '이름', before: editing.title, after: draft.title },
        { label: '분류', before: before['req.class'] ?? '', after: draft.kind },
        {
          label: '기능 영역',
          before:
            areas.data?.find((a) => a.id === before['req.group'])?.title ??
            before['req.group'] ??
            '',
          after: areas.data?.find((a) => a.id === draft.areaId)?.title ?? draft.areaId,
        },
        { label: '해결 방안', before: before['req.solution'] ?? '', after: draft.solution },
        { label: '비고', before: before['req.memo'] ?? '', after: draft.memo },
        {
          label: '순서',
          before: String(before['req.order'] ?? ''),
          after: String(draft.order ?? ''),
        },
        { label: '상태', before: before['req.status'] ?? '', after: draft.status },
        {
          label: '적용 분야',
          before: (before['rqa.area'] ?? []).join(' · '),
          after: (draft.fields ?? []).join(' · '),
        },
        ...(driverChanged()
          ? [
              {
                label: '아키텍처 대상',
                before:
                  before['req.driver'] === undefined ? '' : before['req.driver'] ? '예' : '아니오',
                after: draft.driver ? '예' : '아니오',
              },
            ]
          : []),
        ...(propose
          ? []
          : [{ label: '설명', before: editing.description ?? '', after: draft.description ?? '' }]),
      ].filter((row) => row.before !== row.after)
    : [];
  return (
    <aside
      aria-label={t(
        propose ? 'req.propose.title' : editing ? 'req.edit.title.edit' : 'req.edit.title.new',
      )}
      data-screen-id="PG-REQ-04"
      className="sticky top-0 max-h-[calc(100dvh-7rem)] w-full shrink-0 overflow-y-auto rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <form noValidate onSubmit={(e) => void onSave(e)} className="flex flex-col gap-3">
        <h2 data-design-id="PG-REQ-04:title" className="text-xl font-bold text-text-strong">
          {t(
            propose ? 'req.propose.title' : editing ? 'req.edit.title.edit' : 'req.edit.title.new',
          )}
        </h2>
        <p data-design-id="PG-REQ-04:no" className="font-mono text-md text-text-subtle">
          {editing ? editing.no : t('req.edit.no.pending')}
        </p>
        {!parent && !editing ? (
          <ParentPicker projectId={projectId} value={pickedParent} onChange={setPickedParent} />
        ) : null}
        {parent && !editing ? (
          <p
            className="text-md text-text-default"
            data-field-id="parent"
            data-design-id="PG-REQ-04:parent"
          >
            <span className="text-text-muted">{t('req.child.parent')}: </span>
            {`${parent.no} ${parent.title}`.trim()}
          </p>
        ) : null}
        {proposal ? (
          <p role="status" className="text-md text-text-muted" data-field-id="again">
            {proposal.note}
          </p>
        ) : null}
        {failure ? (
          <p role="alert" className="text-tone-danger-fg">
            {failure}
          </p>
        ) : null}
        {stale && editing ? (
          <Button
            busy={latestBusy}
            onClick={() => {
              setLatestBusy(true);
              void readLatestRequirement(editing.id)
                .then(({ data }) => setLatest({ version: data.version, title: data.title ?? '' }))
                .catch(() => setFailure(t('req.edit.failed')))
                .finally(() => setLatestBusy(false));
            }}
          >
            새 버전 보기
          </Button>
        ) : null}
        {latest ? (
          <p role="status" className="text-md text-text-muted">
            새 버전 {latest.version}: {latest.title} — 적은 값은 그대로입니다. 취소 후 편집을 다시
            열어 새 버전에서 고쳐 주세요.
          </p>
        ) : null}
        <TextField
          data-design-id="PG-REQ-04:name"
          label={t('req.field.name')}
          autoComplete="off"
          maxLength={200}
          error={errors.title?.message}
          {...register('title', {
            validate: (value) => !!value.trim() || t('req.field.name.required'),
          })}
        />
        <fieldset
          data-design-id="PG-REQ-04:kind"
          role="radiogroup"
          aria-labelledby="req-kind-legend"
          aria-invalid={errors.kind ? true : undefined}
          aria-describedby={errors.kind ? 'req-kind-error' : undefined}
          className="flex flex-col gap-1"
        >
          <legend id="req-kind-legend" className="text-lg text-text-default">
            {t('req.field.kind')}
          </legend>
          <div className="inline-flex w-max overflow-hidden rounded-md border border-surface-border-strong">
            {(['기능', '비기능', ''] as const).map((value) => (
              <label
                key={value}
                className={
                  'flex h-8 cursor-pointer items-center px-4 text-lg ' +
                  (draft.kind === value
                    ? 'bg-state-selected font-semibold text-text-strong'
                    : 'bg-surface-raised text-text-default')
                }
              >
                <input type="radio" value={value} className="sr-only" {...register('kind')} />
                {value || '미정'}
              </label>
            ))}
          </div>
          {errors.kind?.message ? (
            <span id="req-kind-error" role="alert" className="text-md text-tone-danger-fg">
              {errors.kind.message}
            </span>
          ) : null}
        </fieldset>
        <SelectField
          data-design-id="PG-REQ-04:doc"
          label={t('req.field.area')}
          error={errors.areaId?.message}
          {...register('areaId', { validate: (value) => !!value || t('req.field.area.required') })}
        >
          <option value="">{t('req.field.area.pick')}</option>
          {areaChoices.map((area) => (
            <option key={area.id} value={area.id}>
              {(area.title ?? area.no) +
                (area.is_common && area.title !== '공통' ? ' (공통 영역)' : '')}
            </option>
          ))}
        </SelectField>
        {areas.isError || selectable.isError ? (
          <p role="alert" className="text-tone-danger-fg">
            {t('area.loadFailed')}{' '}
            <Button
              onClick={() => {
                void areas.refetch();
                void selectable.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          </p>
        ) : null}
        {editing && !propose ? (
          <div data-design-id="PG-REQ-04:owner" className="flex flex-col gap-1 text-lg">
            <AssignmentField projectId={projectId} recordId={editing.id} />
          </div>
        ) : null}
        <fieldset data-design-id="PG-REQ-04:rarea" className="flex flex-col gap-1">
          <legend className="text-lg text-text-default">
            적용 분야 <span className="text-md text-text-muted">선택</span>
          </legend>
          <div className="flex flex-wrap gap-4">
            {APPLICABLE_FIELDS.map((value) => (
              <Checkbox key={value} label={value} value={value} {...register('fields')} />
            ))}
          </div>
        </fieldset>
        {/* 우선순위는 적는 칸이 아니다 — 수용 기준 줄의 등급에서 계산한 값을 읽기만 한다 */}
        <div data-design-id="PG-REQ-04:pri" className="flex flex-col gap-1 text-lg">
          <span className="text-text-default">우선순위</span>
          <span className="font-semibold text-text-strong">
            {requirementPriority(before.aci_lines) ?? PRIORITY_EMPTY}
          </span>
          <span className="text-md text-text-muted">
            수용 기준 줄의 중요도 가운데 가장 높은 것입니다 — 요구에 따로 적지 않습니다
          </span>
        </div>
        <Checkbox
          data-design-id="PG-REQ-04:drv"
          label="아키텍처 대상"
          hint="아키텍처 설계가 직접 다루는 요구이면 켭니다"
          error={errors.driver?.message}
          {...register('driver')}
        />
        {!propose ? (
          <TextareaField
            data-design-id="PG-REQ-04:text"
            label="설명"
            optional
            rows={4}
            maxLength={20000}
            error={errors.description?.message}
            {...register('description', {
              maxLength: { value: 20000, message: '설명은 20000자 이내로 적어 주세요' },
            })}
          />
        ) : null}
        <TextareaField
          data-design-id="PG-REQ-04:solve"
          label={t('req.field.solution')}
          error={errors.solution?.message}
          optional
          rows={3}
          {...register('solution')}
        />
        <TextareaField
          data-design-id="PG-REQ-04:note"
          error={errors.memo?.message}
          label={t('req.field.memo')}
          optional
          rows={2}
          {...register('memo')}
        />
        <TextField
          data-design-id="PG-REQ-04:order"
          label="순서"
          type="number"
          min={1}
          optional
          error={errors.order?.message}
          {...register('order', {
            setValueAs: (value) => (value === '' ? undefined : Number(value)),
            validate: (value) =>
              value === undefined ||
              (Number.isInteger(value) && value >= 1) ||
              '1 이상의 수를 적어 주세요',
          })}
        />
        <SelectField
          data-design-id="PG-REQ-04:state"
          error={errors.status?.message}
          label={t('req.field.status')}
          {...register('status')}
        >
          {(['후보', '보류', '폐기'] as const).map((status) => (
            <option key={status}>{status}</option>
          ))}
        </SelectField>
        {!propose ? (
          <>
            <TextField
              data-design-id="PG-REQ-04:git"
              label="바깥 링크"
              hint="커밋 · PR · 이슈 주소 하나"
              optional
              type="url"
              maxLength={2048}
              error={errors.gitLink?.message}
              {...register('gitLink', {
                validate: (value) => {
                  if (!value) return true;
                  try {
                    const url = new URL(value);
                    return (
                      ['http:', 'https:'].includes(url.protocol) || '주소 모양으로 적어 주세요'
                    );
                  } catch {
                    return '주소 모양으로 적어 주세요';
                  }
                },
              })}
            />
            <Checkbox
              data-design-id="PG-REQ-04:ok-path"
              hint="설명에 파일 경로나 코드 조각이 있다는 경고를 본 뒤에만 켭니다"
              label="경로나 코드 조각이 들어 있어도 저장"
              {...register('warnAck')}
            />
          </>
        ) : null}
        {compare.length ? (
          <details open>
            <summary className="text-md font-semibold text-text-strong">작업 중 비교</summary>
            <DataTable
              label="작업 중 비교"
              columns={[
                { key: 'label', header: '칸', cell: (row) => row.label },
                { key: 'before', header: '저장된 값', cell: (row) => row.before || '해당 없음' },
                { key: 'after', header: '적은 값', cell: (row) => row.after || '해당 없음' },
              ]}
              rows={compare}
              rowKey={(row) => row.label}
              emptyText="바뀐 칸이 없습니다"
            />
          </details>
        ) : null}
        {propose ? (
          <TextField
            error={errors.reason?.message}
            label={t('req.propose.reason')}
            optional
            {...register('reason')}
          />
        ) : null}
        <div className="sticky -bottom-4 -mx-4 -mb-4 mt-2 flex justify-end gap-2 border-t border-surface-border bg-surface-raised px-4 py-3">
          <Button
            data-design-id="PG-REQ-04:b-cancel"
            disabled={busy}
            onClick={() => {
              guard.leave(onClose);
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button
            data-design-id="PG-REQ-04:b-save"
            type="submit"
            variant="primary"
            busy={busy}
            busyLabel={t('req.edit.busy')}
          >
            {t(propose ? 'req.propose.submit' : 'req.edit.save')}
          </Button>
        </div>
      </form>
    </aside>
  );
}

/** 상위 요구 고르기 — 번호 · 이름으로 찾아 하나를 고른다(목록의 상위 요구 거르기와 같은 조회) */
function ParentPicker({
  projectId,
  value,
  onChange,
}: {
  projectId: string;
  value: ParentRequirementRef | null;
  onChange: (value: ParentRequirementRef | null) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const found = useQ(
    'Q-0023-08',
    {
      path: { project_id: projectId },
      query: { ...(keyword.trim() ? { q: keyword.trim() } : {}), page: 1, size: 25 },
    },
    { retry: false },
  );
  const choices = found.data?.items ?? [];
  return (
    <div
      className="flex flex-col gap-2"
      role="group"
      aria-label="상위 요구 고르기"
      data-design-id="PG-REQ-04:parent"
    >
      <TextField
        label="상위 요구 찾기"
        optional
        type="search"
        maxLength={200}
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
      />
      <SelectField
        label="상위 요구"
        value={value?.id ?? ''}
        onChange={(event) => {
          const row = choices.find((item) => item.id === event.target.value);
          onChange(
            row ? { id: row.id, no: row.no, title: row.title ?? '', version: row.version } : null,
          );
        }}
      >
        <option value="">없음 — 맨 위 요구</option>
        {value && !choices.some((row) => row.id === value.id) ? (
          <option value={value.id}>{`${value.no} ${value.title}`.trim()}</option>
        ) : null}
        {choices.map((row) => (
          <option key={row.id} value={row.id}>
            {`${row.no} ${row.title ?? ''}`.trim()}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
