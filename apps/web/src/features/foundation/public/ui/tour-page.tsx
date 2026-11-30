import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { env } from '../../../../shared/config/env';
import { TOUR } from '../../../../shared/config/tour.generated';
import { t } from '../../../../shared/i18n/t';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import {
  OPEN_TEXT,
  WHO_TEXT,
  allPlannedOpen,
  screensByFeature,
  type TourData,
  type TourScreen,
} from '../model/tour';
import { AboutNav } from './about-nav';
import { StackTable } from './stack-table';

function Lines({ lines }: { lines: readonly string[] }) {
  if (!lines.length) return <span className="text-text-subtle">{t('about.tour.none')}</span>;
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function OpenCell({ screen }: { screen: TourScreen }) {
  if (screen.open === 'direct') {
    return (
      <Link to={screen.path} className="text-text-link hover:underline">
        {screen.path}
      </Link>
    );
  }
  return <span>{t(OPEN_TEXT[screen.open])}</span>;
}

/** 주소의 #묶음으로 왔으면 그 묶음 제목으로 옮기고 초점을 둔다 — 없는 묶음이면 맨 위 그대로 */
function useHashFocus() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    target.scrollIntoView?.();
    target.focus();
  }, [hash]);
}

/**
 * 시연 안내 — 지금 열리는 화면과 눌러 볼 것, 따라 해 볼 흐름, 설계만 된 화면.
 * 생성 자료만 그리고 서버를 읽지 않는다.
 */
export function TourPage({ data = TOUR }: { data?: TourData }) {
  useHashFocus();
  const groups = screensByFeature(data);
  const counts = [
    { label: t('about.tour.sum.open'), n: data.screens.length },
    { label: t('about.tour.sum.flows'), n: data.flows.length },
    { label: t('about.tour.sum.planned'), n: data.planned.total },
  ];
  return (
    <div className="mx-auto w-full max-w-(--mlaa-size-content-max)">
      <AboutNav />
      <h1 className="mb-2 text-2xl font-bold text-text-strong">{t('about.tour.title')}</h1>
      <p className="mb-6 text-lg text-text-muted">{t('about.tour.lead')}</p>
      <section aria-label={t('about.tour.sum.label')} className="mb-8">
        <dl className="grid grid-cols-1 gap-3 tablet:grid-cols-3">
          {counts.map((item) => (
            <div
              key={item.label}
              className="rounded-card border border-surface-border bg-surface-raised p-4"
            >
              <dt className="text-md text-text-muted">{item.label}</dt>
              <dd className="text-2xl font-bold text-text-strong">
                {t('about.tour.sum.count', { n: item.n })}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-md text-text-subtle">{t('about.tour.sum.plannedNote')}</p>
        <p className="mt-1 text-md text-text-subtle">
          {env.buildId === 'dev'
            ? t('about.tour.build.dev')
            : t('about.tour.build', { id: env.buildId })}
        </p>
      </section>

      <section aria-labelledby="tour-flows" className="mb-10">
        <h2 id="tour-flows" className="mb-3 text-xl font-bold text-text-strong">
          {t('about.tour.flows.title')}
        </h2>
        <StackTable
          label={t('about.tour.flows.table')}
          rows={data.flows}
          rowKey={(flow) => flow.title}
          columns={[
            { key: 'name', header: t('about.tour.flows.col.name'), cell: (flow) => flow.title },
            {
              key: 'steps',
              header: t('about.tour.flows.col.steps'),
              cell: (flow) =>
                flow.steps.length
                  ? t('about.tour.flows.steps', { n: flow.steps.length })
                  : t('about.tour.flows.noSteps'),
            },
          ]}
          expand={{
            name: (flow) => flow.title,
            body: (flow) =>
              flow.steps.length ? (
                <ol className="flex list-decimal flex-col gap-1 pl-6">
                  {flow.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              ) : null,
          }}
        />
      </section>

      <section aria-labelledby="tour-screens" className="mb-10">
        <h2 id="tour-screens" className="mb-3 text-xl font-bold text-text-strong">
          {t('about.tour.screens.title')}
        </h2>
        <div className="flex flex-col gap-6">
          {groups.map((group) => {
            const name = group.name;
            return (
              <div key={group.key}>
                <h3
                  id={group.key}
                  tabIndex={-1}
                  className="mb-2 text-lg font-bold text-text-strong"
                >
                  {name}
                </h3>
                <StackTable
                  label={t('about.tour.screens.table', { feature: name })}
                  rows={group.screens}
                  rowKey={(screen) => screen.id}
                  columns={[
                    {
                      key: 'title',
                      header: t('about.tour.col.screen'),
                      cell: (s) => <b className="text-text-strong">{s.title}</b>,
                    },
                    {
                      key: 'open',
                      header: t('about.tour.col.open'),
                      cell: (s) => <OpenCell screen={s} />,
                    },
                    {
                      key: 'who',
                      header: t('about.tour.col.who'),
                      cell: (s) => (
                        <StatusBadge tone={WHO_TEXT[s.who].tone}>
                          {t(WHO_TEXT[s.who].label)}
                        </StatusBadge>
                      ),
                    },
                    {
                      key: 'try',
                      header: t('about.tour.col.try'),
                      cell: (s) => <Lines lines={s.try} />,
                    },
                    {
                      key: 'notYet',
                      header: t('about.tour.col.notYet'),
                      cell: (s) => <Lines lines={s.notYet} />,
                    },
                  ]}
                />
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="tour-planned">
        <h2 id="tour-planned" className="mb-3 text-xl font-bold text-text-strong">
          {t('about.tour.planned.title')}
        </h2>
        {allPlannedOpen(data) ? (
          <p className="text-lg text-text-muted">{t('about.tour.planned.allOpen')}</p>
        ) : (
          <StackTable
            label={t('about.tour.planned.table')}
            rows={data.planned.groups}
            rowKey={(g) => g.name}
            columns={[
              { key: 'name', header: t('about.tour.planned.col.group'), cell: (g) => g.name },
              {
                key: 'total',
                header: t('about.tour.planned.col.total'),
                cell: (g) => t('about.tour.sum.count', { n: g.total }),
              },
              {
                key: 'open',
                header: t('about.tour.planned.col.open'),
                cell: (g) => t('about.tour.sum.count', { n: g.open }),
              },
            ]}
            expand={{
              name: (g) => g.name,
              body: (g) =>
                g.titles.length ? (
                  <ul className="flex flex-wrap gap-x-4 gap-y-1">
                    {g.titles.map((title, index) => (
                      <li key={index}>{title}</li>
                    ))}
                  </ul>
                ) : null,
            }}
          />
        )}
      </section>
    </div>
  );
}
