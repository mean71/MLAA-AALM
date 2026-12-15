import { useQ } from '../../../shared/api/queries.generated';

import { useState } from 'react';

import { useProjectPeople } from '../../../shared/api/use-project-people';
import { t } from '../../../shared/i18n/t';
import { Button } from '../../../shared/ui/base/button';
import { Tabs } from '../../../shared/ui/base/tabs';
import { PageHead } from '../../../shared/ui/page-head/page-head';
import { useAuditTargetLabels } from '../api/audit-targets';
import { ApprovalsPanel } from './approvals-panel';
import { AuditPanel, useAuditTotal, type AuditTarget, type AuditView } from './audit-panel';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

/** 조직 계정의 표시 이름 — 조직 관리 권한이 없으면 빈 표(짧은 계정 번호가 보인다) */
function useOrgNames(): ReadonlyMap<string, string> {
  const accounts = useQ('Q-0019-03', { query: { page: 1, size: 100 } }, { retry: false });
  const names = new Map<string, string>();
  for (const row of accounts.data?.items ?? []) {
    if (row.member_name) names.set(row.id, row.member_name);
  }
  return names;
}

/**
 * 감사 로그(조직) — 조직 전체의 기록을 최근 것부터. 글자 찾기 · 정렬 · 판정으로 거르고(기간 조건은 서버가 받지 않는다),
 * 대상이 계정이면 사용자 상세로 잇는다.
 */
function OrganizationAudit() {
  const names = useOrgNames();
  const total = useAuditTotal({});
  return (
    <div data-screen-id="PG-ORG-07">
      <PageHead
        titleDesignId="PG-ORG-07:title"
        title={
          total === undefined
            ? t('page.orgAudit.title')
            : t('audit.titleCount', { title: t('page.orgAudit.title'), n: total })
        }
      />
      <p className="mb-3 text-md text-text-muted">{t('audit.orgScope')}</p>
      <AuditPanel
        designIds={{ find: 'PG-ORG-07:q', table: 'PG-ORG-07:t-aud' }}
        key="organization"
        target={{}}
        names={names}
        findable
        decisionFilter
        accountLinks
      />
    </div>
  );
}

/**
 * 이력 · 감사(프로젝트) — 보기 「줄」(기본) · 「표」. 기본 대상은 이 프로젝트이고,
 * 「이 대상의 기록만」이나 기록 이력에서 넘어오면 그 대상으로 좁힌 채 연다(주소에 실린다).
 */
function ProjectAudit({ projectId }: { projectId: string }) {
  const [search, setSearch] = useConditionParams();
  const [view, setView] = useState<AuditView>('feed');
  const names = useProjectPeople(projectId);
  const narrowed = search.get('target');
  const target: AuditTarget = narrowed
    ? {
        target_id: narrowed,
        target_kind: (search.get('kind') ?? undefined) as AuditTarget['target_kind'],
      }
    : // 좁히지 않으면 이 프로젝트와 그 안의 기록(요구 · 기능 영역 · 변경 요청 · 역할 · 추적 링크)에 한 일 전부
      { project_id: projectId };
  const total = useAuditTotal(target);
  const targetLabel = useAuditTargetLabels(projectId);
  const narrowedLabel = narrowed
    ? (targetLabel({ target_id: narrowed, target_kind: target.target_kind })?.text ??
      target.target_kind ??
      t('audit.kindUnknown'))
    : '';
  const narrow = (next: AuditTarget | null) => {
    const params = new URLSearchParams(search);
    params.delete('target');
    params.delete('kind');
    if (next?.target_id) {
      params.set('target', next.target_id);
      if (next.target_kind) params.set('kind', next.target_kind);
    }
    setSearch(params);
  };
  return (
    <div data-screen-id="PG-PRJ-02">
      <PageHead
        titleDesignId="PG-PRJ-02:title"
        title={
          total === undefined
            ? t('page.projectAudit.title')
            : t('audit.titleCount', { title: t('page.projectAudit.title'), n: total })
        }
      />
      {narrowed ? (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-md">
          <span className="rounded-full border border-tone-info-border bg-tone-info-bg px-2 text-tone-info-fg">
            {t('audit.narrowed', { target: narrowedLabel })}
          </span>
          <Button variant="text" onClick={() => narrow(null)}>
            {t('audit.clearNarrow')}
          </Button>
        </p>
      ) : (
        <p className="mb-3 text-md text-text-muted">{t('audit.projectScope')}</p>
      )}
      <div data-design-id="PG-PRJ-02:view" className="min-w-0">
        <Tabs
          label={t('audit.view')}
          items={[
            { id: 'feed', label: t('audit.view.feed') },
            { id: 'table', label: t('audit.view.table') },
          ]}
          value={view}
          onChange={setView}
        >
          <AuditPanel
            designIds={{
              find: 'PG-PRJ-02:q',
              table: view === 'feed' ? 'PG-PRJ-02:t-feed' : 'PG-PRJ-02:t-aud',
            }}
            key={target.target_id}
            target={target}
            view={view}
            findable
            decisionFilter
            names={names}
            projectId={projectId}
            targetLabel={targetLabel}
            onOnlyTarget={narrow}
            expanded={(row) =>
              row.action_id === 'P-BASELINE-CHANGE' && row.target_id ? (
                <section data-design-id="PG-PRJ-02:d-appr" aria-label={t('audit.approval')}>
                  <h3 className="mb-1 font-semibold text-text-strong">{t('audit.approval')}</h3>
                  <ApprovalsPanel projectId={projectId} targetId={row.target_id} />
                </section>
              ) : null
            }
          />
        </Tabs>
      </div>
    </div>
  );
}

export function AuditPage({ projectId }: { projectId?: string }) {
  return projectId ? <ProjectAudit projectId={projectId} /> : <OrganizationAudit />;
}
