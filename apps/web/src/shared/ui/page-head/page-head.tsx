import type { ReactNode } from 'react';

/** 화면 머리 — 화면 제목과 오른쪽의 주 행위 */
export function PageHead({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <h1 className="text-2xl font-bold text-text-strong">{title}</h1>
      {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}
