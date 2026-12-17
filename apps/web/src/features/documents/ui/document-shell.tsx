import type { ReactNode } from 'react';

import { t } from '../../../shared/i18n/t';
import { DocumentHeading, DocumentLayout, DocumentPaper } from './document-frame';
import { ProjectExportItem } from './project-export-item';
import { SignBox } from './requirements-document-page';

/** 서버 양식이 아닌 문서(다른 메뉴가 절을 만드는 문서)를 공용 틀에 싣는다 — 승인란 · 내보내기는 틀이 붙인다 */
export function DocumentShell({
  projectId,
  projectName,
  title,
  composition,
  facts,
  actions,
  toc,
  paper,
  signed,
}: {
  projectId: string;
  projectName: string;
  title: string;
  /** 구성 · 범위 고름 */
  composition: ReactNode;
  /** 식별 줄 — 이름과 값 */
  facts: [string, string][];
  /** 인쇄 · 내려받기 */
  actions: ReactNode;
  /** 절 차례 */
  toc: ReactNode;
  paper: ReactNode;
  /** 승인란을 붙일지 */
  signed: boolean;
}) {
  return (
    <DocumentLayout
      dense
      tools={
        <>
          <DocumentHeading title={title} />
          <div className="flex flex-col gap-4 print:hidden">{composition}</div>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-md">
            {facts.map(([name, value]) => (
              <div key={name} className="contents">
                <dt className="text-text-muted">{name}</dt>
                <dd className="text-text-strong">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>
          <ProjectExportItem
            projectId={projectId}
            projectName={projectName}
            designId="PG-REQ-12:b-exp"
          />
          <nav aria-label={t('doc.toc')} className="print:hidden">
            <h2 className="mb-2 text-lg font-bold text-text-strong">{t('doc.toc')}</h2>
            {toc}
          </nav>
        </>
      }
    >
      <DocumentPaper label={title} dense>
        {paper}
        {signed ? <SignBox screenId="PG-REQ-12" /> : null}
      </DocumentPaper>
    </DocumentLayout>
  );
}
