import { useEffect, useRef, useState } from 'react';

import { formField } from '../../../shared/api/form-errors';
import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { useAreas } from '../api/areas';
import { createRequirement } from '../api/requirements';

type Field = 'name' | 'kind' | 'area';

const SERVER_FIELDS: Readonly<Record<string, Field>> = {
  '/title': 'name',
  '/field_values/req.class': 'kind',
  '/field_values/req.group': 'area',
};

/**
 * 빠른 줄 — 표 머리 아래 한 줄에 이름 · 분류 · 기능 영역만 넣고 Enter로 더한다.
 * 상태는 후보, 순서는 새 요구 만들기와 같은 규칙. 더하면 이름 칸만 비우고 초점을 돌려 다음 줄을 바로 적는다.
 * 기능 영역은 후보 · 승인 영역에서 보이게 고른다 — 목차에서 고른 영역, 없으면 공통이 처음 값이다.
 */
export function QuickRequirementRow({
  projectId,
  initialAreaId,
  onAdded,
}: {
  projectId: string;
  initialAreaId: string;
  onAdded: (id: string) => void;
}) {
  const areas = useAreas(projectId);
  const selectable = useAreas(projectId, true, 'select');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('');
  const [area, setArea] = useState('');
  const [areaTouched, setAreaTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestKey = useRef<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const commonAreaId = areas.data?.find((item) => item.is_common)?.id ?? '';
  // 선택지가 늦게 와도 목차의 영역을 처음 값으로 — 사람이 고른 값은 건드리지 않는다
  useEffect(() => {
    if (areaTouched || !selectable.data) return;
    const pick = selectable.data.some((item) => item.id === initialAreaId)
      ? initialAreaId
      : selectable.data.some((item) => item.id === commonAreaId)
        ? commonAreaId
        : '';
    setArea(pick);
  }, [selectable.data, initialAreaId, commonAreaId, areaTouched]);
  const add = async () => {
    const next: Partial<Record<Field, string>> = {};
    if (!name.trim()) next.name = '이름을 적으세요';
    if (kind !== '기능' && kind !== '비기능') next.kind = '분류를 고르세요';
    if (!area) next.area = t('req.field.area.required');
    setErrors(next);
    setFailure(null);
    setDone(false);
    if (Object.keys(next).length) {
      if (next.name) nameRef.current?.focus();
      return;
    }
    setBusy(true);
    requestKey.current ??= crypto.randomUUID();
    try {
      const id = await createRequirement(
        projectId,
        {
          title: name,
          kind: kind as '기능' | '비기능',
          areaId: area,
          status: '후보',
          solution: '',
          memo: '',
        },
        requestKey.current,
      );
      requestKey.current = null;
      setName('');
      setDone(true);
      onAdded(id);
      nameRef.current?.focus();
    } catch (error) {
      if (error instanceof HttpError && error.status !== 0) requestKey.current = null;
      const placed: Partial<Record<Field, string>> = {};
      if (error instanceof HttpError)
        for (const item of error.errors) {
          const field = formField(item.field, SERVER_FIELDS) as Field | null;
          if (field) placed[field] = item.message ?? '입력값을 확인해 주세요';
        }
      setErrors(placed);
      if (!Object.keys(placed).length) {
        const shape = error instanceof HttpError ? problemShape(error) : null;
        setFailure(shape === 'action-blocked' ? t('req.edit.forbidden') : t('req.edit.failed'));
      }
      if (placed.name) nameRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      aria-label="빠른 줄 더하기"
      className="flex flex-wrap items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
      onKeyDown={(event) => {
        // 고르기 칸에서도 Enter가 더하기 — 입력 칸은 양식이 그대로 보낸다
        if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'SELECT') {
          event.preventDefault();
          void add();
        }
      }}
    >
      <div data-design-id="PG-REQ-01:q-name" className="min-w-64 flex-1">
        <TextField
          ref={nameRef}
          label="새 요구 이름"
          value={name}
          maxLength={200}
          autoFocus
          error={errors.name}
          onChange={(event) => {
            setName(event.target.value);
            setDone(false);
          }}
        />
      </div>
      <div data-design-id="PG-REQ-01:q-kind">
        <SelectField
          label="새 요구 분류"
          value={kind}
          error={errors.kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="">선택 전</option>
          <option>기능</option>
          <option>비기능</option>
        </SelectField>
      </div>
      <div data-design-id="PG-REQ-01:q-area">
        <SelectField
          label="새 요구 기능 영역"
          value={area}
          error={errors.area}
          onChange={(event) => {
            setAreaTouched(true);
            setArea(event.target.value);
          }}
        >
          <option value="">{t('req.field.area.pick')}</option>
          {(selectable.data ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.title ?? item.no}
            </option>
          ))}
        </SelectField>
      </div>
      <Button data-design-id="PG-REQ-01:b-qadd" type="submit" busy={busy} className="mt-7">
        <span aria-hidden="true">＋</span>
        더하기
      </Button>
      {done ? (
        <p role="status" className="mt-9 text-md text-tone-success-fg">
          더했습니다
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="mt-9 text-md text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
    </form>
  );
}
