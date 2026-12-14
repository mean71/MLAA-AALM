import { useState } from 'react';

import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { DataTable } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { TrashConfirm, trashSummary } from '../../foundation/records';
import { useRules, useRuleTotal } from '../api/data-design';
import { RULE_KINDS, WHERES, type RuleRecord } from '../model/data-design';
import { canWriteDesign, newValues } from '../model/forms';
import { DesignWritePanel } from './design-write';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const ONLY = ['강제 위치 없음', 'DB 밖에서만 지킴'] as const;
type Kind = (typeof RULE_KINDS)[number];

/** 강제 위치의 톤 — DB가 막는 것과 DB 밖에서만 지키는 것을 색과 글로 함께 가른다 */
const WHERE_TONE: Record<string, 'success' | 'info' | 'warning' | 'neutral'> = {
  'DB 제약': 'success',
  트리거: 'success',
  'DB 제약 + 서비스': 'info',
  서비스: 'warning',
  검사기: 'warning',
  없음: 'neutral',
};

/** 규칙 글 — 첫 줄 앞 꺾쇠(원 분류)를 떼어 따로 보이고, 나머지 줄(DB 제약 후보 · 앱에 두는 까닭)은 아래에 */
export function splitRule(text: string | undefined) {
  const [first = '', ...rest] = (text ?? '').split('\n');
  const match = /^\[([^\]]+)\]\s*/.exec(first);
  return {
    origin: match?.[1],
    statement: match ? first.slice(match[0].length) : first,
    notes: rest.filter(Boolean),
  };
}

/**
 * 무결성 — 지켜야 하는 규칙(불변식)마다 종류와 강제 위치(DB · DB와 서비스 · 서비스 · 검사기)를 본다. 종류 탭의 수는 지금 자료에서 센다(종류마다 한
 * 번 — 25줄 한 쪽). 걸린 테이블은 테이블 상세의 「걸린 무결성 규칙」과 추적 링크에서 본다. [규칙 더하기] · 줄의 편집은 표 위 편집 패널,
 * 삭제는 공통 휴지통 확인(그 자리 한 번) 뒤 휴지통으로(테이블 정의서의 휴지통에서 복원).
 */
export function IntegrityTab({ projectId }: { projectId: string }) {
  const [search, setSearch] = useConditionParams();
  const rawKind = search.get('kind') ?? '';
  const kind: Kind = (RULE_KINDS as readonly string[]).includes(rawKind)
    ? (rawKind as Kind)
    : '사용자 정의';
  const where = search.get('where') ?? '';
  const only = search.get('only') ?? '';
  const keyword = search.get('q') ?? '';
  const page = Math.max(1, Number(search.get('page')) || 1);
  const update = (name: string, value: string) => {
    const next = new URLSearchParams(search);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setSearch(next, { replace: name === 'q' });
  };
  const list = useRules(projectId, { keyword, kind, where, only, page, size: 50 });
  const counts = {
    '사용자 정의': useRuleTotal(projectId, '사용자 정의'),
    개체: useRuleTotal(projectId, '개체'),
    참조: useRuleTotal(projectId, '참조'),
    도메인: useRuleTotal(projectId, '도메인'),
  };
  const gaps = list.data?.gaps ?? {};
  const canWrite = canWriteDesign(useProjectPermissions(projectId).data);
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const [removing, setRemoving] = useState<RuleRecord | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div data-screen-id="PG-DSN-27-T2">
      <h2 className="mb-3 text-xl font-bold text-text-strong">무결성</h2>
      <p className="mb-3 rounded-card border border-tone-info-border bg-tone-info-bg px-4 py-2 text-md text-tone-info-fg">
        지켜야 하는 규칙(불변식)마다 어디서 강제하는지입니다. DB 제약 = DB가 막음 · DB 제약 + 서비스
        = 둘 다 · 서비스 · 검사기 = 쓰기 처리에서만(DB가 막지 못함 — 시험으로 지킴).
      </p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-48">
          <SelectField
            label="강제 위치"
            data-design-id="PG-DSN-27-T2:where"
            value={where}
            onChange={(event) => update('where', event.target.value)}
          >
            <option value="">전체</option>
            {[...WHERES, 'DB 밖에서만 지킴'].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-72">
          <TextField
            label="규칙 찾기"
            value={keyword}
            maxLength={200}
            onChange={(event) => update('q', event.target.value)}
          />
        </div>
        <div role="group" aria-label="빠진 것 — 걸린 수" className="flex flex-wrap gap-2 pb-1">
          {ONLY.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={only === name}
              onClick={() => update('only', only === name ? '' : name)}
              className={
                'flex items-center gap-2 rounded-full border px-3 py-1 text-md ' +
                (only === name
                  ? 'border-brand-primary bg-state-selected text-text-strong'
                  : 'border-surface-border bg-surface-raised text-text-muted hover:bg-state-hover')
              }
            >
              {name}
              <b className="text-text-strong">{gaps[name] ?? '…'}</b>
            </button>
          ))}
        </div>
        <p role="status" className="ml-auto pb-1 text-md text-text-muted">
          {list.data ? `${list.data.total}개` : ''}
        </p>
        {canWrite ? (
          <Button
            variant="primary"
            data-design-id="PG-DSN-27-T2:b-add"
            disabled={editing !== null}
            onClick={() => {
              setRemoving(null);
              setNotice(null);
              setEditing({ id: null });
            }}
          >
            규칙 더하기
          </Button>
        ) : null}
      </div>
      {editing ? (
        <div className="mb-3">
          <DesignWritePanel
            projectId={projectId}
            kind="rule"
            recordId={editing.id ?? undefined}
            title={editing.id ? '규칙 편집' : '규칙 더하기'}
            initialValues={newValues('rule', { 'itr.kind': kind })}
            onSaved={() => setEditing(null)}
            onClose={() => setEditing(null)}
          />
        </div>
      ) : null}
      {removing ? (
        <div className="mb-3">
          <TrashConfirm
            projectId={projectId}
            targets={[
              {
                id: removing.id,
                no: removing.no,
                title: removing.title ?? '',
                version: removing.version,
              },
            ]}
            designId="PG-DSN-27-T2:b-del"
            onDone={(results) => {
              setRemoving(null);
              const summary = trashSummary(results);
              setNotice(
                summary.failed
                  ? { ok: false, text: summary.failed }
                  : { ok: true, text: summary.done ?? '' },
              );
            }}
            onCancel={() => setRemoving(null)}
          />
        </div>
      ) : null}
      {notice ? (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={'mb-3 ' + (notice.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
        >
          {notice.text}
        </p>
      ) : null}
      <div data-design-id="PG-DSN-27-T2:kind">
        <Tabs<Kind>
          label="무결성 종류"
          variant="pills"
          items={RULE_KINDS.map((id) => ({ id, label: id + ' 무결성', count: counts[id].total }))}
          value={kind}
          onChange={(value) => update('kind', value === '사용자 정의' ? '' : value)}
        >
          {list.isError && !list.data ? (
            <ErrorState
              error={list.error}
              title="무결성 규칙을 불러오지 못했습니다"
              onRetry={() => void list.refetch()}
              retrying={list.isFetching}
            />
          ) : (
            <div data-design-id="PG-DSN-27-T2:t-inv">
              <DataTable<RuleRecord>
                label="규칙 표"
                rows={list.data?.items}
                rowKey={(row) => row.id}
                emptyText="맞는 규칙이 없습니다"
                stack
                paging={{
                  page,
                  size: 50,
                  total: list.data?.total ?? 0,
                  showRange: true,
                  onPage: (value) => update('page', value > 1 ? String(value) : ''),
                }}
                columns={[
                  {
                    key: 'no',
                    header: '규칙',
                    className: 'whitespace-nowrap font-mono',
                    cell: (row) => row.no,
                  },
                  {
                    key: 'text',
                    header: '불변식',
                    className: 'min-w-80',
                    cell: (row) => {
                      const rule = splitRule(row.field_values?.['itr.text']);
                      return (
                        <span className="flex flex-col gap-1">
                          <span className="text-text-strong">{rule.statement}</span>
                          {rule.notes.map((note) => (
                            <span key={note} className="text-md text-text-muted">
                              {note}
                            </span>
                          ))}
                        </span>
                      );
                    },
                  },
                  {
                    key: 'origin',
                    header: '원 분류',
                    className: 'whitespace-nowrap text-md',
                    cell: (row) => splitRule(row.field_values?.['itr.text']).origin ?? '',
                  },
                  {
                    key: 'where',
                    header: '강제 위치',
                    className: 'whitespace-nowrap',
                    cell: (row) => {
                      const value = row.field_values?.['itr.where'] ?? '';
                      return (
                        <StatusBadge tone={WHERE_TONE[value] ?? 'neutral'}>{value}</StatusBadge>
                      );
                    },
                  },
                  ...(canWrite
                    ? [
                        {
                          key: 'act',
                          header: '고치기',
                          cell: (row: RuleRecord) => (
                            <span className="flex gap-1">
                              <Button
                                aria-label={`${row.no} 편집`}
                                disabled={editing !== null}
                                onClick={() => {
                                  setRemoving(null);
                                  setEditing({ id: row.id });
                                }}
                              >
                                편집
                              </Button>
                              <Button
                                aria-label={`${row.no} 삭제`}
                                onClick={() => {
                                  setNotice(null);
                                  setRemoving(row);
                                }}
                              >
                                삭제
                              </Button>
                            </span>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
