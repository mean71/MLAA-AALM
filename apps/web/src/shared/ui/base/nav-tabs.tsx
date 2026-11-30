import { NavLink } from 'react-router';

export interface NavTabItem {
  to: string;
  label: string;
}

/**
 * 주소 탭 — 화면 사이를 오가는 이동 줄. 지금 화면에 「지금 위치」(aria-current)를 단다.
 * 모양은 화면 안 탭(Tabs)과 같고, 좁은 폭에서는 줄이 넘치지 않게 감긴다.
 */
export function NavTabs({ label, items }: { label: string; items: readonly NavTabItem[] }) {
  return (
    <nav aria-label={label} className="mb-6 border-b border-surface-border">
      <ul className="flex flex-wrap">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end
              className={({ isActive }) =>
                isActive
                  ? 'block border-b-2 border-brand-primary px-3 py-2 font-semibold text-text-strong'
                  : 'block px-3 py-2 text-text-muted hover:text-text-strong'
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
