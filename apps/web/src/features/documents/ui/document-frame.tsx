import type { ReactNode } from 'react';

import { t } from '../../../shared/i18n/t';
import { StatusBadge } from '../../../shared/ui/base/status-badge';

/** 문서 보기의 공용 틀 — 왼쪽 문서 도구 칸, 오른쪽 종이. 모든 메뉴의 문서가 같은 모양을 쓴다 */
export function DocumentLayout({
  dense,
  tools,
  children,
}: {
  dense: boolean;
  tools: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={dense ? 'mt-2' : 'body-split mt-2'}>
      <div
        className={
          dense
            ? 'grid items-start gap-4 wide:grid-cols-[13rem_minmax(0,1fr)] print:block'
            : 'split-pair split-toc'
        }
      >
        <aside
          aria-label={t('doc.tools')}
          className="flex w-full shrink-0 flex-col gap-4 print:hidden"
        >
          {tools}
        </aside>
        <div className="flex min-w-0 flex-col gap-4">{children}</div>
      </div>
    </div>
  );
}

export function DocumentHeading({
  title,
  titleId,
  markId,
}: {
  title: string;
  titleId?: string;
  markId?: string;
}) {
  return (
    <header className="flex flex-col gap-2">
      <h1 data-design-id={titleId} className="text-2xl font-bold text-text-strong">
        {title}
      </h1>
      <p data-design-id={markId}>
        <StatusBadge tone="warning">{t('doc.review')}</StatusBadge>
      </p>
    </header>
  );
}

export function DocumentPaper({
  label,
  dense,
  children,
}: {
  label: string;
  dense: boolean;
  children: ReactNode;
}) {
  return (
    <article
      aria-label={label}
      className={
        'w-full min-w-0 border border-paper-border bg-paper-bg p-5 text-paper-text shadow-sm print:border-0 print:p-0 print:shadow-none ' +
        (dense ? 'tablet:p-4' : 'max-w-5xl tablet:p-8')
      }
    >
      {children}
    </article>
  );
}
