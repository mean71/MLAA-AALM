/**
 * 관계 그림 — 층 넷 가운데 공통 둘(① 그림 면 · ② 배치기)만 여기 둔다.
 * ③ 표기(선 끝 표지 · 상자 모양)는 그림 종류의 모듈이 `notation` · 상자 칸으로 넣고, ④ 화면의 일(지도 · 보기 단계 · 찾기 색인)은 그 화면이 짓는다.
 */
// ① 그림 면
export { DETAIL_STEPS, RelationGraph, SHORT_LABELS, type GraphNotation } from './relation-graph';
export { openScale, type OpenScale } from './view';
// ② 배치기 — 띠(층) 배치 · 공통 도구
export {
  compareKey,
  layoutGraph,
  neighborhood,
  nextNode,
  sortEdges,
  sortNodes,
  type Direction,
  type GraphBand,
  type GraphEdge,
  type GraphLayout,
  type GraphNode,
  type GraphTone,
  type LayoutOptions,
  type Orientation,
  type PlacedBand,
  type PlacedEdge,
  type PlacedNode,
} from './layout';
// ② 배치기 — 관계망
export {
  capNodes,
  flowBands,
  focusView,
  foldHubs,
  groupGrid,
  type CapResult,
  type GridOptions,
  type HubFold,
} from './network';
// ② 배치기 — 나무
export { treeLayout, type TreeOptions } from './tree';
