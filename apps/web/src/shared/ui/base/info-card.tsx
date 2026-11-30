import { useId, type ReactNode } from 'react';

/** 정보 카드 — 제목과 짧은 글 몇 줄, 아래에 가는 길 하나. 읽기만 하는 묶음 설명에 쓴다 */
export function InfoCard({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-5 tablet:p-6"
    >
      <h2 id={id} className="text-xl font-bold text-text-strong">
        {title}
      </h2>
      <div className="flex-1 text-lg leading-body text-text-default">{children}</div>
      {footer ? <div>{footer}</div> : null}
    </section>
  );
}
