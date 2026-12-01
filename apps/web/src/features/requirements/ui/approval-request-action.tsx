import { useRef, useState } from 'react';

import { HttpError } from '../../../shared/api/http-error';
import { problemShape } from '../../../shared/api/problem-display';
import { personLabel, useProjectPeople } from '../../../shared/api/use-project-people';
import { useProjectPermissions } from '../../../shared/api/use-project-permissions';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import {
  requestApproval,
  useMeSeen,
  useApprovalRequestRefresh,
  useApprovalRequests,
  type ApprovalRequest,
} from '../api/approval-requests';

/** 요청 시각 — 날짜와 시 · 분 */
export function requestedWhen(iso: string | undefined): string {
  return iso
    ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
    : '';
}

/**
 * 그 기록 · 버전의 열린 결재 요청 — 결재할 일 첫 쪽(100줄)에서 찾는다.
 * 결재할 일은 내가 승인할 수 있는 요청만 오므로, 승인 권한이 없으면 남이 올린 요청은 보이지 않는다.
 */
export function useOpenRequests(
  projectId: string,
  recordId: string,
  version: number,
  enabled = true,
): readonly ApprovalRequest[] {
  const requests = useApprovalRequests(projectId, 1, 100, enabled);
  return (requests.data?.items ?? []).filter(
    (item) =>
      item.target_id === recordId && item.target_version === version && item.status === '열림',
  );
}

/**
 * [결재 요청] — 그 종류의 쓰기 권한이 있고, 지금 버전이 승인본이 아니고,
 * 같은 버전의 열린 요청을 내가 올리지 않았을 때만 보인다. 올린 뒤에는 「결재 요청됨 · 올린 사람 · 때」.
 */
export function ApprovalRequestAction({
  projectId,
  recordId,
  kind,
  version,
  approved,
}: {
  projectId: string;
  recordId: string;
  /** 기록 종류 — 종류의 쓰기 행위로 단추를 켠다 */
  kind: '요구' | '요구사항 문서';
  version: number;
  approved: boolean;
}) {
  const permissions = useProjectPermissions(projectId);
  const me = useMeSeen();
  const refresh = useApprovalRequestRefresh(projectId);
  // 결재할 일은 단추를 보일 수 있을 때만 읽는다 — 상세를 열 때 조회를 늘리지 않게
  const writeAction = permissions.data?.record_kind_actions?.[kind] ?? 'P-REQ';
  const canWrite = permissions.data?.actions.includes(writeAction) === true;
  const open = useOpenRequests(projectId, recordId, version, canWrite && !approved);
  const [sent, setSent] = useState<ApprovalRequest | null>(null);
  // 같은 버전에 내가 이미 올린 요청이 있다고 서버가 답함 — 결재할 일을 읽지 못하는 사람에게도 단추를 거둔다
  const [already, setAlready] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const key = useRef<string | null>(null);
  const shown = [
    ...(sent && sent.target_version === version ? [sent] : []),
    ...open.filter((item) => item.id !== sent?.id),
  ];
  // 이름은 보일 요청이 있을 때만 읽는다
  const people = useProjectPeople(shown.length ? projectId : undefined);
  const mine = shown.some((item) => item.requester_id === me?.id) || already === version;
  const send = () => {
    setBusy(true);
    setNote(null);
    key.current ??= crypto.randomUUID();
    requestApproval(recordId, version, key.current)
      .then((created) => {
        key.current = null;
        setSent(created);
        setNote({ ok: true, text: t('apr.request.done') });
        void refresh();
      })
      .catch((error: unknown) => {
        if (error instanceof HttpError && error.status !== 0) key.current = null;
        if (
          error instanceof HttpError &&
          error.status === 422 &&
          error.errors.some((item) => item.field === '/target_version')
        ) {
          setAlready(version);
          setNote({ ok: true, text: t('apr.request.already') });
          return;
        }
        const shape = error instanceof HttpError ? problemShape(error) : null;
        setNote({
          ok: false,
          text:
            shape === 'stale-version'
              ? t('apr.request.stale')
              : shape === 'action-blocked'
                ? t('apr.request.forbidden')
                : t('apr.request.failed'),
        });
      })
      .finally(() => setBusy(false));
  };
  if (approved) return null;
  return (
    <span className="flex flex-wrap items-center gap-2" data-action-id="b-approval-request">
      {shown.map((item) => (
        <span key={item.id} className="text-md text-text-muted" data-design-id="PG-REQ-03:n-req">
          {t('apr.request.requested', {
            who: personLabel(people, item.requester_id, me?.id),
            when: requestedWhen(item.at),
          })}
        </span>
      ))}
      {canWrite && !mine ? (
        <Button
          data-design-id="PG-REQ-03:b-req"
          busy={busy}
          busyLabel={t('apr.request.busy')}
          onClick={send}
        >
          {t('apr.request')}
        </Button>
      ) : null}
      {note ? (
        <span
          role={note.ok ? 'status' : 'alert'}
          className={note.ok ? 'text-md text-tone-success-fg' : 'text-md text-tone-danger-fg'}
        >
          {note.text}
        </span>
      ) : null}
    </span>
  );
}
