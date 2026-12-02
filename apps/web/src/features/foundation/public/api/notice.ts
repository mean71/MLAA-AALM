import { useQuery } from '@tanstack/react-query';
import { getPublicServiceNoticeOptions } from '../../../../shared/api/generated/@tanstack/react-query.gen';
import { useQ } from '../../../../shared/api/queries.generated';
import { HttpError } from '../../../../shared/api/http-error';

/** 고지 문서의 종류 — 계약의 kind 값 그대로 */
export type LegalKind = '이용약관' | '개인정보 처리방침' | '운영 고지';

/**
 * 고지 문서 한 판 읽기(로그인 없이). 버전을 주지 않으면 지금 시행 중인 판.
 * 게시된 판이 없으면 서버가 「없음」으로 답한다 — 화면은 오류가 아니라 빈 상태로 본다.
 */
export function useLegalDocument(kind: LegalKind, version?: number) {
  const query = useQ(
    'Q-0010-01',
    { query: version === undefined ? { kind } : { kind, version } },
    { retry: false, staleTime: 5 * 60_000 },
  );
  const missing = query.error instanceof HttpError && query.error.status === 404;
  return { ...query, missing, failed: query.isError && !missing };
}

/**
 * 공개 페이지의 운영 고지 값(로그인 없이) — 운영 주체 · 문의 주소 · 제공 범위 · 운영 기간. 서버 설정에서 온다.
 * 비어 있는 칸은 서버가 싣지 않고, 화면은 그 줄을 빼고 그린다. 읽지 못하면 그 줄들을 빼고 나머지 바닥은 그대로 그린다.
 */
export function useServiceNotice() {
  return useQuery({ ...getPublicServiceNoticeOptions(), retry: false, staleTime: 10 * 60_000 });
}
