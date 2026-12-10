import { useQ } from '../../../shared/api/queries.generated';
import { DOCUMENT_FORM, type ViewId } from '../model/architecture';

/** 아키텍처 뷰 하나(맥락 · 컨테이너 · 배포) — 서버가 같은 요소 · 관계에서 범위만 달리 계산한다 */
export function useArchitectureView(projectId: string, view: ViewId, env?: string) {
  return useQ('Q-0049-02', {
    path: { project_id: projectId, view },
    query: env ? { env } : undefined,
  });
}

/** 드라이버 — 품질 속성 시나리오 · 제약과 아키텍처 기록에 이은 결정 · 위험 */
export function useArchitectureDrivers(projectId: string) {
  return useQ('Q-0049-03', { path: { project_id: projectId } });
}

/** 아키텍처 정의서 — 문서 보기와 같은 응답(절 열둘)을 정의서 화면도 읽는다 */
export function useArchitectureDocument(projectId: string) {
  return useQ('Q-0046-01', { path: { project_id: projectId, form: DOCUMENT_FORM } });
}

/** 코드 구조 — 구조 요소와 허용 의존(경로 · 행렬은 화면이 계산) */
export function useArchitectureStructure(projectId: string) {
  return useQ('Q-0049-04', { path: { project_id: projectId } });
}
