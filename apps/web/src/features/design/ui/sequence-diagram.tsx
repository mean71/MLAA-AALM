import { layoutSequence, COLUMN, type SequenceDraft } from '../model/sequence';

const clip = (text: string, max: number) =>
  text.length > max ? text.slice(0, max - 1) + '…' : text;

/** 화살표 머리 — 동기 호출은 채운 머리, 비동기 · 응답은 열린 머리 */
function Head({ x, y, left, filled }: { x: number; y: number; left: boolean; filled: boolean }) {
  const back = left ? x + 8 : x - 8;
  return filled ? (
    <path d={`M${x} ${y} L${back} ${y - 4} L${back} ${y + 4} Z`} fill="currentColor" />
  ) : (
    <path d={`M${back} ${y - 4} L${x} ${y} L${back} ${y + 4}`} fill="none" stroke="currentColor" />
  );
}

/**
 * UML 시퀀스 그림 — 참여자 머리 · 생명선 · 메시지(호출은 실선, 응답은 점선) · 조각 상자. 기록에서 그린다.
 * 같은 내용의 메시지 표가 늘 함께 있으므로 그림은 하나의 이미지로 읽힌다.
 */
export function SequenceDiagram({
  draft,
  nameOf,
}: {
  draft: SequenceDraft;
  /** 참여자 요소의 이름 */
  nameOf: (element: string) => string;
}) {
  const layout = layoutSequence(draft);
  const column = new Map(draft.participants.map((p, i) => [p.key, i]));
  return (
    <figure data-design-id="PG-DSN-40-T1:d-pic" className="flex flex-col gap-2">
      <div
        // 넘치면 가로로 굴린다 — 키보드로도 굴릴 수 있게 초점을 받는다
        tabIndex={0}
        className="overflow-x-auto rounded-md border border-surface-border"
      >
        <svg
          role="img"
          aria-label={`시퀀스 그림 — 참여자 ${draft.participants.length} · 메시지 ${draft.messages.length}`}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          style={{ width: '100%', minWidth: layout.width * 0.7, maxWidth: layout.width }}
          className="text-text-default"
          fontSize={12}
        >
          {draft.participants.map((p, i) => (
            <g key={p.key}>
              <line
                x1={layout.x(i)}
                x2={layout.x(i)}
                y1={36}
                y2={layout.height}
                stroke="currentColor"
                strokeDasharray="2 4"
                opacity={0.5}
              />
              <rect
                x={layout.x(i) - COLUMN / 2 + 14}
                y={8}
                width={COLUMN - 28}
                height={28}
                rx={4}
                fill="none"
                stroke="currentColor"
              />
              <text x={layout.x(i)} y={26} textAnchor="middle" fill="currentColor" fontWeight={600}>
                {clip(nameOf(p.el), 14)}
                <title>{nameOf(p.el)}</title>
              </text>
            </g>
          ))}
          {layout.boxes.map((box) => (
            <g key={box.key}>
              <rect
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                rx={3}
                fill="none"
                stroke="currentColor"
                opacity={0.6}
              />
              <text x={box.x + 6} y={box.y + 15} fill="currentColor" fontWeight={600}>
                {clip(box.label, Math.max(8, Math.floor(box.width / 12)))}
                <title>{box.label}</title>
              </text>
            </g>
          ))}
          {draft.messages.map((m, index) => {
            const from = column.get(m.from);
            const to = column.get(m.to);
            if (from === undefined || to === undefined) return null;
            const y = layout.y[index]!;
            const x1 = layout.x(from);
            const x2 = layout.x(to);
            const dash = m.reply ? '5 4' : undefined;
            const filled = m.sync && !m.reply;
            const label = `${index + 1}. ${m.text}`;
            const self = from === to;
            const span = Math.max(COLUMN, Math.abs(x2 - x1));
            return (
              <g key={m.key}>
                {self ? (
                  <>
                    <path
                      d={`M${x1} ${y - 10} h36 v12 h-36`}
                      fill="none"
                      stroke="currentColor"
                      strokeDasharray={dash}
                    />
                    <Head x={x1} y={y + 2} left filled={filled} />
                  </>
                ) : (
                  <>
                    <line
                      x1={x1}
                      x2={x2}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray={dash}
                    />
                    <Head x={x2} y={y} left={x2 < x1} filled={filled} />
                  </>
                )}
                <text
                  x={self ? x1 + 42 : (x1 + x2) / 2}
                  y={self ? y - 1 : y - 5}
                  textAnchor={self ? 'start' : 'middle'}
                  fill="currentColor"
                >
                  {clip(label, Math.floor((self ? COLUMN - 48 : span - 12) / 11))}
                  <title>{label}</title>
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="text-sm text-text-muted">
        실선 · 채운 머리 = 동기 호출 · 실선 · 열린 머리 = 비동기 · 점선 = 응답
      </figcaption>
    </figure>
  );
}
