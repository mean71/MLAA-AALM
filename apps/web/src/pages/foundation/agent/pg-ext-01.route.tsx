import { useSearchParams } from 'react-router';
import { ConsentPage } from '../../../features/foundation/agent-connections';

/** 에이전트 연결 동의 — 주소에는 저장해 둔 요청 번호만 있다 */
export default function AgentConsentRoute() {
  const [params] = useSearchParams();
  return <ConsentPage request={params.get('request') ?? ''} />;
}
