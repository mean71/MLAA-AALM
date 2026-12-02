import { postOpsLegalDocuments } from '../../../../shared/api/generated/sdk.gen';
import type { OpsLegalDocumentPublished } from '../../../../shared/api/generated/types.gen';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { approveWithPasskey } from '../../auth';
import { canonical } from '../model/gate';
import type { LegalDraft } from '../model/legal';

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 승인에 묶는 입력 — 서버와 같은 열쇠(전문은 UTF-8 SHA-256 16진 글, 불리한 변경은 참 · 거짓) */
export async function publishInputs(draft: LegalDraft): Promise<Record<string, unknown>> {
  return {
    adverse: draft.adverse,
    kind: draft.kind,
    effective_date: draft.effectiveDate,
    summary: draft.summary,
    body_sha256: await sha256(draft.body),
  };
}

/**
 * 고지 문서 새 버전 게시 — 먼저 본인 패스키로 다시 확인한다. 승인은 이 게시(문서 · 시행일 · 바뀐 요지 · 전문)에 묶이고 한 번만 쓰인다.
 * 게시한 버전은 고칠 수 없다 — 바꿀 때는 다음 버전을 게시한다.
 */
export async function publishLegalDocument(
  draft: LegalDraft,
  requestKey: string,
): Promise<OpsLegalDocumentPublished> {
  const inputs = await publishInputs(draft);
  const digest = await sha256(canonical(inputs));
  const approval = await approveWithPasskey({
    target_kind: '고지 게시',
    target_version: 1,
    request_digest: digest,
  });
  const result = await postOpsLegalDocuments({
    headers: writeHeaders(requestKey),
    body: {
      kind: draft.kind,
      effective_date: draft.effectiveDate,
      summary: draft.summary,
      body: draft.body,
      adverse: draft.adverse,
      approval_id: approval.id,
    },
    throwOnError: true,
  });
  return result.data;
}

/** 게시한 뒤 고지 문서와 가입 문 화면을 다시 읽는다 — 생성된 무효화 표대로 */
export function useLegalRefresh() {
  return useWriteInvalidation(['post_ops_legal_documents'], {});
}
