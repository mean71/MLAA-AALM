import {
  postChangeRequestsChangeRequestIdApply,
  postChangeRequestsChangeRequestIdReject,
  postProjectsProjectIdChangeRequests,
} from '../../../shared/api/generated/sdk.gen';
import type {
  FieldPath,
  GetChangeRequestsChangeRequestIdResponse,
  GetProjectsProjectIdChangeRequestsResponse,
} from '../../../shared/api/generated/types.gen';
import { writeHeaders } from '../../../shared/api/write-headers';
import type { MessageKey } from '../../../shared/i18n/t';
import { approveWithPasskey } from '../../foundation/auth';

/** 바뀌는 칸 하나 — 어느 칸을, 무엇에서 무엇으로 */
export interface FieldChange {
  path: FieldPath;
  old?: unknown;
  new_value?: unknown;
}

/** 변경 요청이 묶은 기록 하나 — 요청이 본 버전과 바뀌는 칸들 */
export interface ChangeTarget {
  target_id: string;
  seen_ver: number;
  changes: FieldChange[];
}

/** 변경 요청 — 서버가 주는 모양 */
export interface ChangeRequest {
  id: string;
  status: string;
  acc_id: string;
  reason?: string;
  change_request_at: string;
  approval_at?: string;
  done_at?: string;
  apply_kind?: string;
  targets: ChangeTarget[];
}

type ResponseTargets = NonNullable<GetChangeRequestsChangeRequestIdResponse['targets']>;

function targetsOf(targets: ResponseTargets | undefined): ChangeTarget[] {
  return (targets ?? []).flatMap((target) =>
    target.target_id && target.seen_ver
      ? [
          {
            target_id: target.target_id,
            seen_ver: target.seen_ver,
            changes: (target.changes ?? []).map((change) => ({
              ...change,
              path: change.path ?? {},
            })),
          },
        ]
      : [],
  );
}

export function asChangeRequest(data: GetChangeRequestsChangeRequestIdResponse): ChangeRequest {
  return {
    id: '',
    status: data.status ?? '',
    acc_id: data.acc_id ?? '',
    reason: data.reason,
    change_request_at: data.change_request_at ?? '',
    approval_at: data.approval_at,
    done_at: data.done_at,
    targets: targetsOf(data.targets),
  };
}

export function asChangeRequests(
  data: GetProjectsProjectIdChangeRequestsResponse | undefined,
): ChangeRequest[] {
  return (data?.items ?? []).map((row) => ({
    id: row.id ?? '',
    status: row.status ?? '',
    acc_id: row.acc_id ?? '',
    reason: row.reason,
    change_request_at: row.at ?? '',
    approval_at: row.approval_at,
    done_at: row.done_at,
    apply_kind: row.apply_kind,
    targets: targetsOf(row.targets),
  }));
}

export function isOpen(request: ChangeRequest): boolean {
  return request.status === '열림';
}

/** 바뀌는 칸 수 — 대상 기록을 다 더한다 */
export function changeCount(request: ChangeRequest): number {
  return request.targets.reduce((sum, target) => sum + target.changes.length, 0);
}

const FIELD_LABELS: Readonly<Record<string, MessageKey>> = {
  title: 'req.field.name',
  'req.class': 'req.field.kind',
  'req.status': 'req.field.status',
  'req.group': 'req.field.area',
  'req.solution': 'req.field.solution',
  'req.memo': 'req.field.memo',
};

/** 칸의 화면 이름 — 모르는 칸은 null(칸 키를 그대로 보인다) */
export function fieldLabelKey(field: string): MessageKey | null {
  return FIELD_LABELS[field] ?? null;
}

/** 값을 글로 — 빈 값은 빈 글 */
export function valueText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function same(a: unknown, b: unknown): boolean {
  return valueText(a) === valueText(b);
}

/**
 * 승인본과 바꾸려는 값을 견주어 바뀌는 칸만 남긴다.
 * 딸린 줄(배열)은 여기서 다루지 않는다 — 칸 값만 견준다.
 */
export function diffFields(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): FieldChange[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => !Array.isArray(before[key]) && !Array.isArray(after[key]),
  );
  return keys
    .filter((key) => !same(before[key], after[key]))
    .map((key) => ({
      path: { field: key },
      old: before[key] ?? null,
      new_value: after[key] ?? null,
    }));
}

/** 변경 요청 올리기 — 승인된 기록은 직접 고치지 않고 바꾸려는 칸을 요청으로 올린다 */
export async function proposeChange(
  projectId: string,
  target: ChangeTarget,
  reason: string,
  requestKey: string,
): Promise<string> {
  const { data } = await postProjectsProjectIdChangeRequests({
    headers: writeHeaders(requestKey),
    path: { project_id: projectId },
    body: {
      targets: [
        { ...target, changes: target.changes.map(({ path, new_value }) => ({ path, new_value })) },
      ],
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    },
    throwOnError: true,
  });
  const id = data.id;
  if (!id) {
    throw new Error('올린 변경 요청의 ID가 응답에 없다');
  }
  return id;
}

/**
 * 승인하고 반영 — 패스키로 본인임을 다시 확인해 승인을 받고, 그 승인으로 대상마다 새 버전을 만든다.
 */
export async function approveAndApply(
  projectId: string,
  changeRequestId: string,
  requestKey: string,
): Promise<void> {
  const approval = await approveWithPasskey({
    target_kind: '변경 요청',
    target_id: changeRequestId,
    target_version: 1,
    project_id: projectId,
  });
  await postChangeRequestsChangeRequestIdApply({
    headers: writeHeaders(requestKey),
    path: { change_request_id: changeRequestId },
    body: { approval_id: approval.id },
    throwOnError: true,
  });
}

/** 반려 — 까닭을 남긴다 */
export async function rejectChange(
  changeRequestId: string,
  reason: string,
  requestKey: string,
): Promise<void> {
  await postChangeRequestsChangeRequestIdReject({
    headers: writeHeaders(requestKey),
    path: { change_request_id: changeRequestId },
    body: { reject_reason: reason.trim() },
    throwOnError: true,
  });
}
