import type { GraphNotation } from '../../../shared/ui/relation-graph';
import type { ErdMark } from '../model/data-design';

/**
 * ERD 선 끝 표지(③ 표기 — 이 모듈의 몫). 표지는 상자 쪽을 향해 그리고(끝 x = 12) 시작 쪽은 부품이 뒤집는다.
 * 하나: 세로 막대 둘 · 여럿: 까마귀발 + 막대 · 부모 없이 있을 수 있음(부모 쪽): 빈 동그라미 + 막대.
 */
const SHAPES: Record<ErdMark, string> = {
  one: 'M6,1 L6,11 M9,1 L9,11',
  many: 'M3,1 L3,11 M3,6 L12,1 M3,6 L12,6 M3,6 L12,11',
  'zero-one': 'M9,1 L9,11',
};
const CIRCLE: Partial<Record<ErdMark, number>> = { 'zero-one': 4 };

export const erdNotation: GraphNotation = ({ id, color }) =>
  (Object.keys(SHAPES) as ErdMark[]).map((name) => (
    <marker
      key={name}
      id={id(name)}
      viewBox="-2 0 14 12"
      refX="12"
      refY="6"
      markerWidth="14"
      markerHeight="12"
      markerUnits="userSpaceOnUse"
      orient="auto-start-reverse"
    >
      <path d={SHAPES[name]} fill="none" stroke={color} strokeWidth="1.2" />
      {CIRCLE[name] !== undefined ? (
        <circle
          cx={CIRCLE[name]}
          cy="6"
          r="2.5"
          fill="var(--mlaa-color-surface-raised)"
          stroke={color}
          strokeWidth="1.2"
        />
      ) : null}
    </marker>
  ));
