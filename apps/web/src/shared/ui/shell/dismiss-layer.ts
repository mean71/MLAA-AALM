import { useEffect } from 'react';
const layers: { dismiss: () => void; priority: number }[] = [];
function onKey(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const layer = [...layers].sort((a, b) => a.priority - b.priority).at(-1);
  if (!layer) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  layer.dismiss();
}
/** Esc는 가장 위의 열린 영역 하나에만 전달한다. */
export function useDismissLayer(active: boolean, dismiss: () => void, priority: number) {
  useEffect(() => {
    if (!active) return;
    const layer = { dismiss, priority };
    layers.push(layer);
    if (layers.length === 1) window.addEventListener('keydown', onKey);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (!layers.length) window.removeEventListener('keydown', onKey);
    };
  }, [active, dismiss, priority]);
}
