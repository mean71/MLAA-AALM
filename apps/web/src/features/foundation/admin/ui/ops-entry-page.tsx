import { t } from '../../../../shared/i18n/t';
import { PageHead } from '../../../../shared/ui/page-head/page-head';
import { StatePanel } from '../../../../shared/ui/state/state-panel';
import { plannedOpsScreens, type PlannedGroup } from '../model/planned';

/**
 * 서비스 관리 입구 — 들어갈 수 있는 서비스 관리 화면이 없을 때의 본문(역할을 받으면 메뉴가 보인다).
 * 조직의 것은 아무것도 싣지 않는다. 준비 중인 화면은 이름만 보인다(링크 · 날짜 약속 없음).
 */
export function OpsEntryPage({ planned = plannedOpsScreens() }: { planned?: PlannedGroup[] }) {
  return (
    <>
      <PageHead title={t('page.ops.title')} />
      <StatePanel
        role="status"
        title={t('ops.entry.empty.title')}
        message={t('ops.entry.empty.message')}
      />
      {planned.length > 0 ? (
        <section
          data-design-id="PG-ADM-00:d-ready"
          aria-labelledby="ops-planned"
          className="mx-auto w-full max-w-140 px-4 pb-8"
        >
          <h2 id="ops-planned" className="mb-3 text-xl font-bold text-text-strong">
            {t('ops.entry.planned.title')}
          </h2>
          <dl className="flex flex-col gap-3">
            {planned.map((group) => (
              <div key={group.name}>
                <dt className="text-md font-bold text-text-muted">{group.name}</dt>
                <dd className="mt-1">
                  <ul className="flex flex-col gap-1 text-lg text-text-default">
                    {group.titles.map((title) => (
                      <li key={title} className="break-words">
                        {title}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </>
  );
}
