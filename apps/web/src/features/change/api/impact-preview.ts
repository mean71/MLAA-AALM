import { keepPreviousData, useQuery } from '@tanstack/react-query';

import type { ImpactPreview, ImpactPreviewItem } from '../../../shared/api/generated/types.gen';
import { qOptions } from '../../../shared/api/queries.generated';

export type { ImpactPreview, ImpactPreviewItem };

/** 1단계 줄 쪽 크기 — 서버 기본값 */
export const IMPACT_PAGE_SIZE = 50;

/** 반영할 수 없는 요청의 효과 글은 이 말로 시작한다 */
const BLOCKED_PREFIX = '반영할 수 없음';

/**
 * 승인 전 영향 미리보기 — 변경 요청을 반영하면 생길 재확인 대상(1단계)과 그 뒤 다시 볼 후보 수.
 * 서버가 열 때마다 계산한다(저장하지 않음). 다시 계산은 같은 조회를 다시 읽는 것이다.
 * 쪽을 넘기는 동안은 앞 쪽을 그대로 두어 요약 수가 깜박이지 않게 한다.
 */
export function useImpactPreview(
  changeRequestId: string,
  page: number,
  settings: { enabled: boolean },
) {
  return useQuery({
    ...qOptions('Q-0017-01', {
      path: { change_request_id: changeRequestId },
      query: { page, size: IMPACT_PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
    retry: false,
    enabled: settings.enabled,
  });
}

/** 효과가 반영할 수 없음이면 그 글 — 승인 단추를 끄는 까닭 */
export function blockedEffect(preview: Pick<ImpactPreview, 'effect'>): string | null {
  return preview.effect.startsWith(BLOCKED_PREFIX) ? preview.effect : null;
}
