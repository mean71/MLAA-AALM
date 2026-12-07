import type {
  ArchitectureElement,
  ArchitectureRelation,
} from '../../../shared/api/generated/types.gen';
import {
  capNodes,
  focusView,
  foldHubs,
  type GraphBand,
  type GraphEdge,
  type GraphNode,
  type GraphTone,
} from '../../../shared/ui/relation-graph';

/** 문서 보기의 양식 이름 */
export const DOCUMENT_FORM = '아키텍처 정의서';

export const VIEWS = [
  { id: 'context', label: '맥락' },
  { id: 'container', label: '컨테이너' },
  { id: 'deployment', label: '배포' },
] as const;

export type ViewId = (typeof VIEWS)[number]['id'];

export function isView(value: string | undefined): value is ViewId {
  return VIEWS.some((view) => view.id === value);
}

/** 화면이 가는 곳 — 절의 원천 화면 */
export type SectionTarget =
  | { kind: 'view'; view: ViewId }
  | { kind: 'drivers'; tab: DriverTab }
  | { kind: 'decisions' }
  | null;

export type DriverTab = '품질 시나리오' | '유틸리티 트리' | '제약' | '결정' | '위험';

export const DRIVER_TABS: readonly DriverTab[] = [
  '품질 시나리오',
  '유틸리티 트리',
  '제약',
  '결정',
  '위험',
];

/**
 * 절마다 원천 — 절 열둘은 늘 같은 곳에서 채워진다(요구의 차례). 글 절의 글은 정의서 절 글 기록, 나머지는 그 기록 종류.
 * 「가는 곳」이 없는 절은 원천 화면이 아직 열리지 않았다(글 편집 · 기술 스택 · 런타임 · 횡단 규칙).
 */
export const SECTIONS: ReadonlyArray<{ no: number; source: string; target: SectionTarget }> = [
  { no: 1, source: '글 — 정의서 절 글(목표 · 이해관계자 요약)', target: null },
  { no: 2, source: '기록 — 제약', target: { kind: 'drivers', tab: '제약' } },
  {
    no: 3,
    source: '그림 — 맥락 뷰(사람 · 대상 시스템 · 바깥 시스템)',
    target: { kind: 'view', view: 'context' },
  },
  { no: 4, source: '글 — 정의서 절 글(기술 선택과 해법 전략)', target: null },
  {
    no: 5,
    source: '기록 — 컨테이너 · 공유 코드',
    target: { kind: 'view', view: 'container' },
  },
  { no: 6, source: '글 — 정의서 절 글(시퀀스와 설명)', target: null },
  { no: 7, source: '그림 — 배포 뷰(배포 노드)', target: { kind: 'view', view: 'deployment' } },
  { no: 8, source: '글 — 정의서 절 글(횡단 개념과 보안 설계)', target: null },
  { no: 9, source: '기록 — 아키텍처에 이은 결정', target: { kind: 'drivers', tab: '결정' } },
  {
    no: 10,
    source: '기록 — 품질 속성 시나리오',
    target: { kind: 'drivers', tab: '품질 시나리오' },
  },
  {
    no: 11,
    source: '기록 — 아키텍처에 이은 위험 · 기술 부채',
    target: { kind: 'drivers', tab: '위험' },
  },
  { no: 12, source: '글 — 정의서 절 글(용어)', target: null },
];

export function targetPath(projectId: string, target: SectionTarget): string | null {
  const base = '/projects/' + encodeURIComponent(projectId) + '/architecture';
  if (!target) return null;
  if (target.kind === 'view') return base + '/views/' + target.view;
  if (target.kind === 'drivers') return base + '/drivers?view=' + encodeURIComponent(target.tab);
  return '/projects/' + encodeURIComponent(projectId) + '/decisions';
}

/** 요소의 종류 글 — 색만으로 가르지 않게 상자에 늘 적는다 */
export function kindText(element: ArchitectureElement): string {
  if (element.kind === '컨테이너' && element.ckind) return '컨테이너: ' + element.ckind;
  if (element.kind === '배포 노드' && element.node_kind) return '배포 노드: ' + element.node_kind;
  return element.kind;
}

function tone(element: ArchitectureElement): GraphTone {
  switch (element.kind) {
    case '사람':
      return 'person';
    case '대상 시스템':
      return 'system';
    case '바깥 시스템':
      return 'external';
    case '컨테이너':
      return element.ckind && ['DB', '큐', '파일 저장소'].includes(element.ckind)
        ? 'store'
        : 'container';
    case '배포 노드':
      return 'node';
    default:
      return 'plain';
  }
}

/** 채울 칸이 빈 요소 — 컨테이너 · 배포 노드의 기술 */
export function missing(element: ArchitectureElement): string | undefined {
  if (element.kind === '컨테이너' && !element.tech) return '기술 미정';
  return undefined;
}

/** 뷰마다 띠 — 맥락 · 컨테이너는 위에서 아래(사람 → 시스템 → 바깥), 배포는 왼쪽에서 오른쪽(바깥 → 환경마다) */
export function bandsOf(
  view: ViewId,
  elements: readonly ArchitectureElement[],
): { bands: GraphBand[]; band: (element: ArchitectureElement) => string } {
  if (view === 'deployment') {
    const envs = [
      ...new Set(elements.filter((e) => e.kind === '배포 노드').map((e) => e.env || '환경 미정')),
    ];
    return {
      bands: [{ id: '바깥', label: '바깥' }, ...envs.map((env) => ({ id: env, label: env }))],
      band: (e) => (e.kind === '배포 노드' ? e.env || '환경 미정' : '바깥'),
    };
  }
  const bands: GraphBand[] = [
    { id: 'people', label: '사람' },
    { id: 'system', label: '시스템' },
  ];
  if (view === 'container') bands.push({ id: 'containers', label: '컨테이너' });
  bands.push({ id: 'outside', label: '바깥' });
  return {
    bands,
    band: (e) =>
      e.kind === '사람'
        ? 'people'
        : e.kind === '대상 시스템'
          ? 'system'
          : e.kind === '컨테이너'
            ? 'containers'
            : 'outside',
  };
}

/** 관계 표의 번호 — 그림 선의 번호와 같다(응답 차례대로 1부터) */
export function graphOf(
  view: ViewId,
  elements: readonly ArchitectureElement[],
  relations: readonly ArchitectureRelation[],
): { nodes: GraphNode[]; edges: GraphEdge[]; bands: GraphBand[] } {
  const { bands, band } = bandsOf(view, elements);
  const names = new Map(elements.map((e) => [e.id, e.title]));
  const nodes: GraphNode[] = elements.map((e) => ({
    id: e.id,
    key: e.no,
    label: e.title,
    kind: kindText(e),
    sub:
      view === 'deployment'
        ? [e.provider, e.parent_id && names.get(e.parent_id) ? '안: ' + names.get(e.parent_id) : '']
            .filter(Boolean)
            .join(' · ') || undefined
        : e.tech || undefined,
    band: band(e),
    tone: tone(e),
    mark: missing(e),
  }));
  const shown = new Set(elements.map((e) => e.id));
  const edges: GraphEdge[] = relations
    .map((r, i) => ({
      id: r.id + ':' + i,
      from: r.from_id,
      to: r.to_id,
      number: i + 1,
      label: r.what,
      short: r.tech || r.what || undefined,
    }))
    .filter((e) => shown.has(e.from) && shown.has(e.to));
  return { nodes, edges, bands };
}

/** 허브 문턱 · 상자 수 상한 — 정책 값의 처음 값(화면 공통 「그림 보기」). 정책 값 자리가 생기면 그 값을 읽는다 */
export const HUB_THRESHOLD = 10;
export const NODE_LIMIT = 200;

/**
 * 큰 그림을 다루는 법(화면 공통 「그림 보기」)을 뷰 그림에 — 허브 선은 꼬리표로, 중심 보기 1단계, 상한을 넘으면 접기.
 * 같은 자료 = 같은 출력(부품의 배치기가 기록 번호 차례로 줄 세움)
 */
export function shapeGraph(
  graph: { nodes: GraphNode[]; edges: GraphEdge[]; bands: GraphBand[] },
  options: { center: string | null; open: ReadonlySet<string> },
): { nodes: GraphNode[]; edges: GraphEdge[]; bands: GraphBand[]; over: boolean; hubs: number } {
  const names = new Map(graph.nodes.map((n) => [n.id, n.label]));
  const hub = foldHubs(graph.edges, HUB_THRESHOLD, names, { center: options.center });
  const tagged = graph.nodes.map((n) =>
    hub.tags.has(n.id) ? { ...n, tags: hub.tags.get(n.id) } : n,
  );
  const focused = focusView(tagged, hub.edges, options.center);
  const bandLabel = new Map(graph.bands.map((b) => [b.id, b.label]));
  const capped = capNodes(focused.nodes, focused.edges, NODE_LIMIT, {
    open: options.open,
    bandLabel: (band) => bandLabel.get(band) ?? band,
  });
  return {
    nodes: capped.nodes,
    edges: capped.edges,
    bands: graph.bands,
    over: capped.over,
    hubs: hub.hubs.size,
  };
}

/** 빠진 것만 — 서버 값으로 셀 수 있는 것만(배치 자료가 없는 「운영 환경에 배치되지 않은 컨테이너」는 두지 않는다) */
export const ONLY = ['전부', '관계 없는 요소', '기술 칸이 빈 컨테이너'] as const;
export type Only = (typeof ONLY)[number];

export function keep(
  only: Only,
  element: ArchitectureElement,
  relations: readonly ArchitectureRelation[],
): boolean {
  if (only === '관계 없는 요소')
    return !relations.some((r) => r.from_id === element.id || r.to_id === element.id);
  if (only === '기술 칸이 빈 컨테이너') return element.kind === '컨테이너' && !element.tech;
  return true;
}

/** 찾기 — 번호 · 이름 · 기술에서(대소문자 무시) */
export function matches(element: ArchitectureElement, keyword: string): boolean {
  const q = keyword.trim().toLowerCase();
  if (!q) return false;
  return [element.no, element.title, element.tech ?? ''].some((v) => v.toLowerCase().includes(q));
}
