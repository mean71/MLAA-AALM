import { useQuery } from '@tanstack/react-query';
import { client } from '../../../../shared/api/client';
import { managementDigest } from '../../../../shared/api/management-digest';
import { writeHeaders } from '../../../../shared/api/write-headers';
import { approveWithPasskey } from '../../auth';

/** 저장해 둔 인가 요청 — 화면은 주소의 요청 번호로 서버에 저장한 값만 읽어 보인다 */
export interface ConsentRequest {
  clientName: string;
  redirectUri: string;
  projectId: string;
  projectName: string;
  writeRequested: boolean;
  defaultName: string;
  blocked: 'owner_account' | 'not_permitted' | null;
  idleDays: number;
  maxDays: number;
}

const PATH = '/api/oauth2/consent';

async function readConsent(request: string): Promise<ConsentRequest> {
  const response = await client.get<ConsentRequest>(PATH, { params: { request } });
  return response.data;
}

/** 저장해 둔 요청 읽기 — 한 번 쓰면 사라지는 값이라 다시 시도하거나 남겨 두지 않는다 */
export function useConsent(request: string) {
  return useQuery({
    queryKey: ['agent-consent', request],
    queryFn: () => readConsent(request),
    enabled: request !== '',
    retry: false,
    gcTime: 0,
  });
}

async function decide(body: Record<string, unknown>): Promise<string> {
  const response = await client.post<{ redirect_to: string }>(PATH, body, {
    headers: writeHeaders(),
  });
  return response.data.redirect_to;
}

/** 허락 — 매번 같은 패스키를 다시 확인한 승인을 새로 만들어 함께 보낸다 */
export async function allowConnection(
  request: string,
  projectId: string,
  name: string,
  write: boolean,
): Promise<string> {
  const approval = await approveWithPasskey({
    target_kind: '에이전트 연결',
    target_version: 1,
    project_id: projectId,
    request_digest: await managementDigest({ request, name, scope_write: write }),
  });
  return decide({
    request,
    decision: 'approve',
    approval_id: approval.id,
    name,
    scope_write: write,
  });
}

export function denyConnection(request: string): Promise<string> {
  return decide({ request, decision: 'deny' });
}
