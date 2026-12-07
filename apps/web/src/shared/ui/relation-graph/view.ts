/**
 * ① 그림 면의 계산 — 처음 열 때의 배율. 순수 함수.
 *
 * 그림 전체가 칸(폭 · 높이)에 들게 맞추되 키우지는 않는다. 맞춘 배율이 글을 읽을 수 있는 최소 배율보다 작으면
 * 그 최소 배율로 열고 `cut`(칸 밖으로 나간 것이 있음)을 알린다 — 사람은 끌어 옮기거나 [화면에 맞춤]으로 전체를 본다.
 */
export const FRAME_PAD = 16;
/** 칸 안쪽 여백(테두리 · 스크롤 막대 몫) */
const INSET = 24;

export interface OpenScale {
  /** 열 때의 배율 */
  scale: number;
  /** 전체가 칸에 드는 배율(키우지 않음 — 1 이하) */
  fit: number;
  /** 읽을 수 있는 최소 배율로 열어 칸 밖으로 나간 것이 있음 */
  cut: boolean;
}

export function openScale(
  content: { width: number; height: number },
  frame: { width: number; height: number },
  readable: number,
): OpenScale {
  const fit = Math.min(
    1,
    (frame.width - INSET) / Math.max(1, content.width + FRAME_PAD),
    (frame.height - INSET) / Math.max(1, content.height + FRAME_PAD),
  );
  const rounded = Math.floor(fit * 100) / 100;
  if (rounded >= readable) return { scale: rounded, fit: rounded, cut: false };
  return { scale: readable, fit: Math.max(0.01, rounded), cut: true };
}
