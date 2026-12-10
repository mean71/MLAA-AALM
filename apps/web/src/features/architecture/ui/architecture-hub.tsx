import type { ReactNode } from 'react';
import { NavLink } from 'react-router';

import { cn } from '../../../shared/lib/cn';

export type ArchitectureTab =
  'document' | 'definition' | 'views' | 'drivers' | 'structure' | 'stack' | 'security';

/**
 * 아키텍처 설계 메뉴의 틀 — 제목과 탭(문서 · 아키텍처 정의서 · 아키텍처 뷰 · 드라이버 · 결정 · 위험 · 코드 구조 · 기술 스택 · 검증). 탭 아래 같은 자리에 고른 탭의 화면이 놓인다.
 * 아직 열리지 않은 화면(런타임 · 전략과 횡단 규칙)은 탭을 두지 않는다 — 누를 수 없는 탭을 보이지 않는다.
 */
export function ArchitectureHub({
  projectId,
  tab,
  children,
}: {
  projectId: string;
  tab: ArchitectureTab;
  children: ReactNode;
}) {
  const base = '/projects/' + encodeURIComponent(projectId) + '/architecture';
  const tabs: ReadonlyArray<{ id: ArchitectureTab; label: string; to: string }> = [
    { id: 'document', label: '문서', to: base + '?tab=document' },
    { id: 'definition', label: '아키텍처 정의서', to: base },
    { id: 'views', label: '아키텍처 뷰', to: base + '/views/context' },
    { id: 'drivers', label: '드라이버 · 결정 · 위험', to: base + '/drivers' },
    { id: 'structure', label: '코드 구조', to: base + '/structure' },
    { id: 'stack', label: '기술 스택', to: base + '/stack' },
    { id: 'security', label: '검증', to: base + '/threat-model' },
  ];
  return (
    <div>
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold text-text-strong">아키텍처 설계</h1>
        <span className="text-md text-text-muted">
          정의서 · 뷰 · 드라이버는 같은 요소 · 관계 기록에서 그린다
        </span>
      </header>
      <nav
        aria-label="아키텍처 설계의 탭"
        className="mb-5 overflow-x-auto border-b border-surface-border"
      >
        <ul className="flex">
          {tabs.map((item) => (
            <li key={item.id}>
              <NavLink
                to={item.to}
                end
                aria-current={item.id === tab ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 px-3 py-2 whitespace-nowrap',
                  item.id === tab
                    ? 'border-b-2 border-brand-primary font-semibold text-text-strong'
                    : 'text-text-muted hover:text-text-strong',
                )}
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
