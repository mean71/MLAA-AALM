import { Link } from 'react-router';
import { TOUR } from '../../../../shared/config/tour.generated';
import { t } from '../../../../shared/i18n/t';
import { InfoCard } from '../../../../shared/ui/base/info-card';
import { LinkButton } from '../../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { featureState, orderedFeatures, type TourData } from '../model/tour';
import { AboutNav } from './about-nav';

/**
 * 기능 설명 — 기능 묶음마다 「지금 쓸 수 있음」 · 「준비 중」을 글자 표지로 가른다.
 * 상태는 생성 자료(그 묶음을 여는 화면이 열렸는가)에서 오고, 지금 쓸 수 있는 묶음만 시연 안내로 가는 링크를 갖는다.
 * 서버를 읽지 않는다.
 */
export function FeaturesPage({ data = TOUR }: { data?: TourData }) {
  const features = orderedFeatures(data);
  return (
    <div className="mx-auto w-full max-w-(--mlaa-size-content-max)">
      <AboutNav />
      <h1 className="mb-3 text-2xl font-bold text-text-strong">{t('about.features.title')}</h1>
      <p className="mb-2 text-lg text-text-muted">{t('about.features.lead')}</p>
      <ul className="mb-4 flex list-disc flex-col gap-1 pl-6 text-lg text-text-strong">
        <li>{t('about.features.q1')}</li>
        <li>{t('about.features.q2')}</li>
        <li>{t('about.features.q3')}</li>
      </ul>
      <p className="mb-8 text-md text-text-subtle">{t('about.features.planned.note')}</p>
      <div className="mb-10 grid grid-cols-1 gap-4 tablet:grid-cols-2">
        {features.map((feature) => {
          const state = featureState(feature);
          return (
            <InfoCard
              key={feature.key}
              title={feature.name}
              badge={<StatusBadge tone={state.tone}>{t(state.label)}</StatusBadge>}
              footer={
                feature.open && feature.anchor ? (
                  <Link
                    to={`/about/tour#${feature.anchor}`}
                    className="text-lg text-text-link hover:underline"
                  >
                    {t('about.features.try')}
                  </Link>
                ) : null
              }
            >
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {feature.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </InfoCard>
          );
        })}
      </div>
      <LinkButton to="/signup" variant="primary" size="lg">
        {t('about.start')}
      </LinkButton>
    </div>
  );
}
