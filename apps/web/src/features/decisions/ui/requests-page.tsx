import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import type { JudgmentItem } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { formatWhen } from '../../../shared/lib/when';
import { Button } from '../../../shared/ui/base/button';
import { SelectField, TextField } from '../../../shared/ui/base/field';
import { LinkButton } from '../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { DataTable, type Column } from '../../../shared/ui/data-grid/data-table';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import {
  closeRequest,
  useRequestForm,
  useRequestRefresh,
  useRequests,
  useRequestsIn,
} from '../api/requests';
import { useDecisionMembers } from '../api/decisions';
import {
  basisOf,
  canDraftRequests,
  CLASSES,
  CLOSES,
  draftOf,
  emptyDraft,
  fieldsOf,
  optionName,
  optionsOf,
  requestTone,
  STATUSES,
  TYPES,
  UNCHECKED,
  type RequestSource,
} from '../model/requests';
import { DecisionsHub } from './decisions-hub';
import { RequestPanel } from './request-panel';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';
import { useEditGuard } from '../../../shared/ui/edit-guard/edit-guard';

/** 결정 요청 — 사람의 답이 필요한 물음. 줄을 펼쳐 선택지와 근거를 보고, 닫거나 답으로 결정 기록을 쓴다 */
export function RequestsPage({ projectId }: { projectId: string }) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const [search, setSearch] = useConditionParams();
  const keyword = search.get('q') ?? '';
  const status = search.get('status') ?? '';
  const category = search.get('class') ?? '';
  const type = search.get('type') ?? '';
  const page = Number(search.get('page')) || 1;
  const writing = search.get('new') === '1';
  const [opened, setOpened] = useState<string | null>(null);
  const [editing, setEditing] = useState<JudgmentItem | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const permissions = useProjectPermissions(projectId);
  const canDraft = canDraftRequests(permissions.data);
  const list = useRequests(projectId, { keyword, status, category, type, page, size: 25 });
  const open = useRequestsIn(projectId, '열림');
  const form = useRequestForm(projectId);
  const members = useDecisionMembers(projectId);
  const refresh = useRequestRefresh(projectId);
  const answerable = form.data?.groups.reduce((sum, group) => sum + group.items.length, 0) ?? 0;

  const update = (name: string, value: string) => {
    const next = new URLSearchParams(search);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page' && name !== 'new') next.delete('page');
    setSearch(next, { replace: true });
  };

  const done = async (text: string) => {
    await refresh();
    setNote({ ok: true, text });
  };

  const change = async (item: JudgmentItem, close: string | null, reason: string) => {
    setNote(null);
    try {
      await closeRequest(item.id, item.version, close, reason);
      await done(
        close ? `${item.no}을(를) ${close}(으)로 닫았습니다` : `${item.no}을(를) 다시 열었습니다`,
      );
    } catch (error) {
      setNote({
        ok: false,
        text:
          error instanceof HttpError
            ? (error.errors[0]?.message ?? error.detail ?? error.title)
            : '처리하지 못했습니다',
      });
    }
  };

  const columns: Column<JudgmentItem>[] = [
    { key: 'no', header: '번호', cell: (row) => <span className="font-mono">{row.no}</span> },
    {
      key: 'question',
      header: '물음',
      className: 'min-w-56',
      cell: (row) => (
        <button
          type="button"
          aria-expanded={opened === row.id}
          className="text-left text-text-link underline"
          onClick={() => setOpened(opened === row.id ? null : row.id)}
        >
          {String(fieldsOf(row)['ji.question'] ?? '')}
        </button>
      ),
    },
    {
      key: 'class',
      header: '분류 · 종류',
      cell: (row) => `${String(fieldsOf(row)['ji.class'])} · ${String(fieldsOf(row)['ji.kind'])}`,
    },
    {
      key: 'bundle',
      header: '묶음 종류',
      cell: (row) => String(fieldsOf(row)['ji.bundle'] ?? '—'),
    },
    {
      key: 'reco',
      header: '추천',
      cell: (row) => optionName(row, fieldsOf(row)['ji.reco'] as number) || '추천 없음',
    },
    {
      key: 'answer',
      header: '고른 답',
      cell: (row) => (row.answer ? optionName(row, row.answer.choice) : '—'),
    },
    {
      key: 'by',
      header: '답한 때',
      cell: (row) => (row.answer ? formatWhen(row.answer.at) : '—'),
    },
    {
      key: 'blocks',
      header: '막는 작업',
      cell: (row) =>
        row.blocks ? (
          <Link
            className="text-text-link underline"
            to={base + '/work/' + encodeURIComponent(row.blocks.id)}
          >
            {row.blocks.no} {row.blocks.title}
          </Link>
        ) : (
          '없음'
        ),
    },
    {
      key: 'status',
      header: '상태',
      cell: (row) => <StatusBadge tone={requestTone(row.status)}>{row.status}</StatusBadge>,
    },
  ];

  const filtered = !!(keyword || status || category || type);

  return (
    <DecisionsHub projectId={projectId} tab="requests">
      <section data-screen-id="PG-DEC-10">
        <header className="mb-3 flex flex-wrap items-center gap-2">
          <h2 data-design-id="PG-DEC-10:title" className="text-xl font-bold text-text-strong">
            결정 요청
          </h2>
          <span className="min-w-0 flex-1 text-md text-text-muted">
            {open.data ? `열림 ${open.data.total}` : ''}
          </span>
          <LinkButton
            data-design-id="PG-DEC-10:b-batch"
            to={base + '/decision-requests/batch-answer'}
          >
            {answerable ? `일괄 응답 ${answerable}` : '일괄 응답'}
          </LinkButton>
          {canDraft ? (
            <Button
              data-design-id="PG-DEC-10:b-new"
              variant="primary"
              onClick={() => update('new', '1')}
            >
              결정 요청 올리기
            </Button>
          ) : null}
        </header>
        <div data-design-id="PG-DEC-10:q" className="mb-3 flex flex-wrap items-end gap-3">
          <TextField
            label="물음 찾기"
            value={keyword}
            onChange={(event) => update('q', event.target.value)}
          />
          <SelectField
            label="물음 상태"
            value={status}
            onChange={(event) => update('status', event.target.value)}
          >
            <option value="">전체</option>
            {STATUSES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </SelectField>
          <SelectField
            label="분류"
            value={category}
            onChange={(event) => update('class', event.target.value)}
          >
            <option value="">전체</option>
            {CLASSES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </SelectField>
          <SelectField
            label="종류"
            value={type}
            onChange={(event) => update('type', event.target.value)}
          >
            <option value="">전체</option>
            {TYPES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </SelectField>
        </div>
        {note ? (
          <p
            role={note.ok ? 'status' : 'alert'}
            className={'mb-3 ' + (note.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
          >
            {note.text}
          </p>
        ) : null}
        {list.isError && !list.data ? (
          <ErrorState
            error={list.error}
            title="결정 요청을 불러오지 못했습니다"
            onRetry={() => void list.refetch()}
            retrying={list.isFetching}
          />
        ) : (
          <div data-design-id="PG-DEC-10:t-dq">
            <DataTable
              label="결정 요청 표"
              stack
              columns={columns}
              rows={list.data?.items}
              rowKey={(row) => row.id}
              emptyText={
                filtered
                  ? '조건에 맞는 결정 요청이 없습니다'
                  : '올린 결정 요청이 없습니다 — [결정 요청 올리기]로 정해야 할 물음을 적습니다'
              }
              expandedRow={(row) =>
                opened === row.id ? (
                  <RequestDetail
                    item={row}
                    base={base}
                    answeredBy={members.names}
                    canDraft={canDraft}
                    onEdit={() => setEditing(row)}
                    onChange={(close, reason) => void change(row, close, reason)}
                  />
                ) : null
              }
              paging={{
                page,
                size: 25,
                total: list.data?.total ?? 0,
                showRange: true,
                onPage: (value) => update('page', value === 1 ? '' : String(value)),
              }}
            />
          </div>
        )}
        {writing && canDraft ? (
          <RequestPanel
            projectId={projectId}
            initial={emptyDraft()}
            onClose={() => update('new', '')}
            onSaved={() => {
              update('new', '');
              void done('결정 요청을 올렸습니다');
            }}
          />
        ) : null}
        {editing ? (
          <RequestPanel
            key={editing.id}
            projectId={projectId}
            initial={draftOf(editing)}
            editing={{ id: editing.id, version: editing.version, no: editing.no }}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              void done(`${editing.no}을(를) 저장했습니다`);
            }}
          />
        ) : null}
      </section>
    </DecisionsHub>
  );
}

function RequestDetail({
  item,
  base,
  answeredBy,
  canDraft,
  onEdit,
  onChange,
}: {
  item: JudgmentItem;
  base: string;
  answeredBy: ReadonlyMap<string, string>;
  canDraft: boolean;
  onEdit: () => void;
  onChange: (close: string | null, reason: string) => void;
}) {
  const navigate = useNavigate();
  const [close, setClose] = useState('');
  const [reason, setReason] = useState('');
  useEditGuard(close !== '' || reason.trim() !== '');
  const values = fieldsOf(item);
  const noReason = values['ji.noreco_reason'];
  const closeReason = values['ji.close_reason'];
  const basis = basisOf(item);
  const recommended = values['ji.reco'];
  const source: RequestSource = {
    id: item.id,
    version: item.version,
    no: item.no,
    question: String(values['ji.question'] ?? ''),
    answer: item.answer ? optionName(item, item.answer.choice) : '',
  };

  return (
    <div data-design-id="PG-DEC-10:d-item" className="flex flex-col gap-3 py-2">
      <ul aria-label={`${item.no} 선택지`} className="flex flex-col gap-1">
        {optionsOf(item).map((option) => (
          <li key={option.number}>
            <b>
              {option.number}. {option.name}
            </b>
            {option.number === recommended ? ' (추천)' : ''} — {option.effect}
            {option.cost ? (
              <span className="text-text-muted"> · 비용과 보장: {option.cost}</span>
            ) : null}
            {option.follow ? (
              <span className="text-text-muted"> · 후속: {option.follow}</span>
            ) : null}
          </li>
        ))}
      </ul>
      {typeof noReason === 'string' ? <p>추천하지 못하는 이유: {noReason}</p> : null}
      {basis.length ? (
        <ul aria-label={`${item.no} 근거`} className="flex flex-col gap-1 text-md">
          {basis.map((line) => (
            <li key={line.number}>
              {line.text}{' '}
              <StatusBadge tone={line.mark === UNCHECKED ? 'warning' : 'success'}>
                {line.mark}
              </StatusBadge>
            </li>
          ))}
        </ul>
      ) : null}
      {item.answer ? (
        <p>
          답: <b>{optionName(item, item.answer.choice)}</b>
          {item.answer.utterance ? ` — “${item.answer.utterance}”` : ''}
          <span className="text-text-muted">
            {' '}
            · {answeredBy.get(item.answer.by_id ?? '') ?? ''} {formatWhen(item.answer.at)}
          </span>
        </p>
      ) : null}
      {typeof closeReason === 'string' ? <p>닫는 까닭: {closeReason}</p> : null}
      <div className="flex flex-wrap items-end gap-2">
        {item.status === '답함' ? (
          <Button
            data-design-id="PG-DEC-10:b-torec"
            variant="primary"
            onClick={() => void navigate(base + '/decisions/new', { state: { request: source } })}
          >
            이 답으로 결정 기록 쓰기
          </Button>
        ) : null}
        {canDraft && (item.status === '열림' || item.status === '답함') ? (
          <Button onClick={onEdit}>{item.no} 고치기</Button>
        ) : null}
        {item.status === '보류' && canDraft ? (
          <Button data-design-id="PG-DEC-10:b-reopen" onClick={() => onChange(null, '')}>
            다시 열기
          </Button>
        ) : null}
        {canDraft && (item.status === '열림' || item.status === '답함') ? (
          <>
            <div data-design-id="PG-DEC-10:f-close">
              <SelectField
                label="닫는 방식"
                value={close}
                onChange={(event) => setClose(event.target.value)}
              >
                <option value="">고르기</option>
                {CLOSES.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </SelectField>
            </div>
            <TextField
              label="닫는 까닭"
              optional
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <Button
              data-design-id="PG-DEC-10:b-close"
              disabled={!close}
              onClick={() => onChange(close, reason)}
            >
              물음 닫기
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
