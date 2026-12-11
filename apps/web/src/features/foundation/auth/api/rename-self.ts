import { patchMe } from '../../../../shared/api/generated/sdk.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { writeHeaders } from '../../../../shared/api/write-headers';

/** 내 표시 이름 고치기(CMD-0019-55) — 본 구성원 버전을 함께 보낸다(그 사이 다른 바꿈이 있었으면 서버가 409) */
export async function renameSelf(
  name: string,
  memberVersion: number,
  requestKey: string,
): Promise<void> {
  await patchMe({
    headers: writeHeaders(requestKey),
    body: { member_name: name, mem_ver: memberVersion },
    throwOnError: true,
  });
}

/** 고친 뒤 — 내 계정(머리 줄 · 오른쪽 위 이름)을 다시 읽는다 */
export function useRenameSelfRefresh() {
  return useWriteInvalidation(['patch_me']);
}
