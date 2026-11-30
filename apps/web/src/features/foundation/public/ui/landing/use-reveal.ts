import { useEffect, useRef } from 'react';

/**
 * 구간이 화면에 들어올 때 한 번 떠오르게 한다(클래스 lp-in을 단다).
 * 관찰 기능이 없으면 처음부터 보인다. 「움직임 줄이기」면 CSS가 움직임 없이 그대로 보인다.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('lp-in');
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('lp-in');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}
