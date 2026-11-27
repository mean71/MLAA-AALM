/**
 * 덮개(대화 상자 · 옆 패널)는 주소의 질의 하나로 연다 — 뒤로 가기로 닫히고, 주소를 나누면 같은 상태가 열린다.
 * 한 번에 하나만 연다: dialog가 있으면 panel은 읽지 않는다.
 */
export type Overlay = { kind: 'dialog' | 'panel'; name: string } | null;

const NAME = /^[a-z][a-z0-9-]*$/;

export function readOverlay(search: string): Overlay {
  const params = new URLSearchParams(search);
  for (const kind of ['dialog', 'panel'] as const) {
    const name = params.get(kind);
    if (name && NAME.test(name)) {
      return { kind, name };
    }
  }
  return null;
}

/** 덮개를 연 주소 — 다른 질의는 그대로 둔다 */
export function withOverlay(search: string, overlay: NonNullable<Overlay>): string {
  const params = new URLSearchParams(search);
  params.delete('dialog');
  params.delete('panel');
  params.set(overlay.kind, overlay.name);
  return `?${params.toString()}`;
}

/** 덮개를 닫은 주소 */
export function withoutOverlay(search: string): string {
  const params = new URLSearchParams(search);
  params.delete('dialog');
  params.delete('panel');
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}
