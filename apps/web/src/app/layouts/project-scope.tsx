import { Outlet } from 'react-router';

/**
 * 프로젝트 범위 — 주소의 프로젝트를 아래 화면들의 맥락으로 삼는다.
 * 볼 권한은 서버가 판정한다: 아래 화면의 조회가 「없음」으로 답하면 그 화면이 이 주소 그대로 없음 화면을 보인다.
 */
export default function ProjectScope() {
  return <Outlet />;
}
