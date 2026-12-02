import { putOpsServiceControlsControl } from '../../../../shared/api/generated/sdk.gen';
import type { OpsServiceControlChanged } from '../../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { approveWithPasskey } from '../../auth';
import { CONTROLS, canonical, raises, type ControlId } from '../model/gate';

/** 운영 제어 하나 바꾸기의 입력 */
export interface ControlChange {
  control: ControlId;
  /** 화면이 본 지금 값 */
  base: string;
  value: string;
  reason: string;
}

/** 승인에 묶는 입력의 지문 — 키 차례 압축 JSON의 SHA-256(서버가 같은 입력으로 다시 계산해 대조한다) */
async function digest(input: Record<string, string>): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(input)));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * 운영 제어 하나를 바꾼다. 올리는 바꿈(열기 · 상한 올리기)이면 먼저 본인 패스키로 다시 확인한다 —
 * 승인은 이 처리(제어 · 이전 값 · 새 값 · 사유)에 묶이고 한 번만 쓰인다.
 * 낮추는 바꿈은 지금 로그인으로 바로 바꾼다.
 */
export async function changeControl(
  change: ControlChange,
  requestKey: string,
): Promise<OpsServiceControlChanged> {
  const { name, key } = CONTROLS[change.control];
  let approvalId: string | undefined;
  if (raises(change.control, change.base, change.value)) {
    const approval = await approveWithPasskey({
      target_kind: '운영 제어',
      target_version: 1,
      request_digest: await digest({
        control: name,
        base_value: change.base,
        value: change.value,
        reason: change.reason,
      }),
    });
    approvalId = approval.id;
  }
  const result = await putOpsServiceControlsControl({
    headers: writeHeaders(requestKey),
    path: { control: key },
    body: {
      base_value: change.base,
      value: change.value,
      reason: change.reason,
      ...(approvalId ? { approval_id: approvalId } : {}),
    },
    throwOnError: true,
  });
  return result.data;
}

/** 바꾼 뒤 가입 문 화면을 다시 읽는다 — 생성된 무효화 표대로 */
export function useControlRefresh() {
  return useWriteInvalidation(['put_ops_service_controls_control'], {});
}
