import { t } from '../../../shared/i18n/t';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { AuditPanel } from './audit-panel';

export function AuditPage({ projectId }: { projectId?: string }) {
  return (
    <>
      <PageHead title={t(projectId ? 'page.projectAudit.title' : 'page.orgAudit.title')} />
      <p className="mb-3 text-md text-text-muted">
        {t(projectId ? 'audit.projectScope' : 'audit.orgScope')}
      </p>
      <AuditPanel
        key={projectId ?? 'organization'}
        target={projectId ? { target_id: projectId } : {}}
      />
    </>
  );
}
