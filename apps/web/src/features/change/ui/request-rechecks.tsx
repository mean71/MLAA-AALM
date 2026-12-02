import { t } from '../../../shared/i18n/t';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { fromVersion, useRechecks } from '../api/rechecks';
import type { ChangeRequest } from '../model/change-requests';
import { RecheckTable } from './recheck-table';

/**
 * 이 요청이 낳은 재확인 대상 — 반영된 요청일 때만. 대상마다 반영으로 생긴 새 버전(본 버전 + 1)을
 * 원인으로 생긴 것을 모은다. 닫기는 여기서 하지 않는다.
 */
export function RequestRechecks({
  projectId,
  request,
}: {
  projectId: string;
  request: ChangeRequest;
}) {
  const rechecks = useRechecks(
    projectId,
    request.targets.map((target) => ({ cause_rec_id: target.target_id })),
    { closed: true },
  );
  const items = rechecks.items;
  const mine = items
    ? request.targets.flatMap((target) => fromVersion(items, target.target_id, target.seen_ver + 1))
    : undefined;
  const closed = mine?.filter((item) => item.close).length ?? 0;
  return (
    <section
      aria-label={t('chg.recheck.title')}
      className="mb-4 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <h2 className="mb-1 text-xl font-bold text-text-strong">{t('chg.recheck.title')}</h2>
      {mine && rechecks.complete ? (
        <p className="mb-3 text-md text-text-muted">
          {t('chg.recheck.count', { closed, total: mine.length })}
          {rechecks.truncated ? <span className="ml-2">{t('recheck.truncated')}</span> : null}
        </p>
      ) : null}
      {rechecks.error ? (
        <ErrorState error={rechecks.error} title={t('recheck.failed')} onRetry={rechecks.refetch} />
      ) : (
        <RecheckTable
          projectId={projectId}
          items={mine}
          cause={request.targets.length > 1}
          label={t('chg.recheck.title')}
          emptyText={t('chg.recheck.empty')}
        />
      )}
    </section>
  );
}
