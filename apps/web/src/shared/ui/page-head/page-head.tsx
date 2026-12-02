import type { ReactNode } from 'react';

/** 화면 머리 — 화면 제목과 오른쪽의 주 행위 */
export function PageHead({
  title,
  actions,
  titleDesignId,
}: {
  title: string;
  actions?: ReactNode;
  /** 제목에 다는 화면 설계 항목 ID(「화면 ID:항목 ID」) */
  titleDesignId?: string;
}) {
  return (
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <h1 data-design-id={titleDesignId} className="text-2xl font-bold text-text-strong">
        {title}
      </h1>
      {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}
