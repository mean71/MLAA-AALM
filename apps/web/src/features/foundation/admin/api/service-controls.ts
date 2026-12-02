import { putOpsServiceControls } from '../../../../shared/api/generated/sdk.gen';
import type { OpsServiceControlsChanged } from '../../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { approveWithPasskey } from '../../auth';
import { CONTROLS, canonical, raises, type ControlId } from '../model/gate';

/** 운영 제어 하나의 바꿈 — 저장 한 번에 여럿이 함께 간다 */
export interface ControlChange {
  control: ControlId;
  /** 화면이 본 지금 값 */
  base: string;
  value: string;
}

/** 승인에 묶는 입력의 지문 — 키 차례 압축 JSON의 SHA-256(서버가 같은 입력으로 다시 계산해 대조한다) */
async function digest(input: unknown): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(input)));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 묶음에 올리는 바꿈(열기 · 상한 올리기)이 있는가 — 있으면 본인 패스키 다시 확인이 한 번 걸린다 */
export function needsPasskey(changes: readonly ControlChange[]): boolean {
  return changes.some((change) => raises(change.control, change.base, change.value));
}

/** 묶음 승인에 묶는 입력 — 줄들(보낸 차례)과 사유. 서버가 같은 꼴로 다시 적는다 */
export function approvalInputs(changes: readonly ControlChange[], reason: string) {
  return {
    changes: changes.map((change) => ({
      control: CONTROLS[change.control].name,
      base_value: change.base,
      value: change.value,
    })),
    reason,
  };
}

/**
 * 운영 제어 여럿을 한 처리로 바꾼다 — 전부 바뀌거나 전부 안 바뀐다.
 * 올리는 바꿈이 하나라도 있으면 먼저 본인 패스키로 한 번 다시 확인한다 — 승인은 이 묶음 전체(줄들 · 사유)에 묶이고 한 번만 쓰인다.
 * 패스키 확인을 마치지 못하면 서버에 쓰기를 보내지 않는다. 낮추는 바꿈뿐이면 지금 로그인으로 바로 바꾼다.
 */
export async function changeControls(
  changes: readonly ControlChange[],
  reason: string,
  /** 요청 번호와, 앞서 받은 승인(응답을 받지 못해 같은 요청을 다시 보낼 때 — 패스키를 다시 묻지 않는다) */
  request: { key: string; approvalId?: string },
): Promise<OpsServiceControlsChanged> {
  if (needsPasskey(changes) && !request.approvalId) {
    const approval = await approveWithPasskey({
      target_kind: '운영 제어',
      target_version: 1,
      request_digest: await digest(approvalInputs(changes, reason)),
    });
    request.approvalId = approval.id;
  }
  const approvalId = request.approvalId;
  const result = await putOpsServiceControls({
    headers: writeHeaders(request.key),
    body: {
      changes: changes.map((change) => ({
        control: CONTROLS[change.control].key,
        base_value: change.base,
        value: change.value,
      })),
      reason,
      ...(approvalId ? { approval_id: approvalId } : {}),
    },
    throwOnError: true,
  });
  return result.data;
}

/** 바꾼 뒤 가입 문 화면을 다시 읽는다 — 생성된 무효화 표대로 */
export function useControlRefresh() {
  return useWriteInvalidation(['put_ops_service_controls'], {});
}
