/** 분류 색 토큰 — 디자인 시스템 color.category.1 ~ 10(이름을 다 적어 토큰 이름 검사가 본다) */
const CATEGORY = [
  'var(--mlaa-color-category-1)',
  'var(--mlaa-color-category-2)',
  'var(--mlaa-color-category-3)',
  'var(--mlaa-color-category-4)',
  'var(--mlaa-color-category-5)',
  'var(--mlaa-color-category-6)',
  'var(--mlaa-color-category-7)',
  'var(--mlaa-color-category-8)',
  'var(--mlaa-color-category-9)',
  'var(--mlaa-color-category-10)',
] as const;
export const CATEGORY_COUNT = CATEGORY.length;

/**
 * 주제 영역의 분류 색 — 프로젝트의 영역 이름을 가나다 차례로 세운 순번(1부터, 10을 넘으면 되풀이).
 * 같은 자료면 같은 색이고, 그림 · 지도 · 현황 막대가 같은 함수를 쓴다. 색만으로 가르지 않는다(이름을 늘 함께).
 */
export function areaColor(name: string, allNames: readonly string[]): string {
  const order = [...new Set(allNames)].sort((a, b) => a.localeCompare(b, 'ko'));
  const index = order.indexOf(name);
  return CATEGORY[(index < 0 ? 0 : index) % CATEGORY_COUNT]!;
}

/** 테이블 유형 색 — 상자 위 3px 띠(목업: 기본 파랑 · 이력 회청 · 행위 보라 · 연관 주황 · 기준 초록). 글(유형 이름)은 늘 함께 */
export function tableTypeColor(type: string | undefined): string {
  switch (type) {
    case '기본':
      return 'var(--mlaa-color-chart-progress)';
    case '이력':
      return 'var(--mlaa-color-text-subtle)';
    case '행위':
      return 'var(--mlaa-color-chart-agent)';
    case '연관':
      return 'var(--mlaa-color-chart-review)';
    case '코드':
      return 'var(--mlaa-color-chart-done)';
    default:
      return 'var(--mlaa-color-text-muted)';
  }
}
