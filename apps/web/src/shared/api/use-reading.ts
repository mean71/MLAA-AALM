import { useIsFetching } from '@tanstack/react-query';

/** 지금 서버에서 읽는 조회가 있는가 — 목록이 자식 컴포넌트에서 읽히는 화면의 「적용 중」 표시에 쓴다 */
export function useReading(): boolean {
  return useIsFetching() > 0;
}
