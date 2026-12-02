import { useId, type ReactNode } from 'react';

/** 정보 카드 — 제목과 짧은 글 몇 줄, 아래에 가는 길 하나. 읽기만 하는 묶음 설명에 쓴다 */
export function InfoCard({
  title,
  badge,
  children,
  footer,
}: {
  title: string;
  /** 제목 옆의 상태 표지 */
  badge?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-5 tablet:p-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-xl font-bold text-text-strong">
          {title}
        </h2>
        {badge}
      </div>
      <div className="flex-1 text-lg leading-body text-text-default">{children}</div>
      {footer ? <div>{footer}</div> : null}
    </section>
  );
}
