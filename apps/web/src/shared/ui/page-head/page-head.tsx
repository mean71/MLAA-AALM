import type { ReactNode } from 'react';

/** 화면 머리 — 화면 제목과 오른쪽의 주 행위 */
export function PageHead({
  title,
  actions,
  titleDesignId,
  note,
  level = 1,
}: {
  title: string;
  actions?: ReactNode;
  /** 제목에 다는 화면 설계 항목 ID(「화면 ID:항목 ID」) */
  titleDesignId?: string;
  /** 제목 옆의 작은 글(수 · 범위) */
  note?: ReactNode;
  /** 메뉴 틀(탭) 안의 화면이면 2 — 틀의 제목이 1 */
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <Heading
        data-design-id={titleDesignId}
        className={
          level === 1 ? 'text-2xl font-bold text-text-strong' : 'text-xl font-bold text-text-strong'
        }
      >
        {title}
      </Heading>
      {note ? <span className="text-md text-text-muted">{note}</span> : null}
      {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}
