import { Link } from 'react-router';
import { TOUR } from '../../../../shared/config/tour.generated';
import { t } from '../../../../shared/i18n/t';
import { InfoCard } from '../../../../shared/ui/base/info-card';
import { LinkButton } from '../../../../shared/ui/base/link-button';
import { FEATURE_TEXT, openFeatures, type TourData } from '../model/tour';
import { AboutNav } from './about-nav';

/**
 * 기능 설명 — 지금 쓸 수 있는 기능 묶음만(그 묶음의 화면이 하나라도 열린 것). 문장은 문구 사전,
 * 보일지는 생성 자료. 서버를 읽지 않는다.
 */
export function FeaturesPage({ data = TOUR }: { data?: TourData }) {
  const features = openFeatures(data);
  return (
    <div className="mx-auto w-full max-w-(--mlaa-size-content-max)">
      <AboutNav />
      <h1 className="mb-3 text-2xl font-bold text-text-strong">{t('about.features.title')}</h1>
      <p className="mb-2 text-lg text-text-muted">{t('about.features.lead')}</p>
      <ul className="mb-8 flex list-disc flex-col gap-1 pl-6 text-lg text-text-strong">
        <li>{t('about.features.q1')}</li>
        <li>{t('about.features.q2')}</li>
        <li>{t('about.features.q3')}</li>
      </ul>
      <div className="mb-10 grid grid-cols-1 gap-4 tablet:grid-cols-2">
        {features.map((feature) => (
          <InfoCard
            key={feature.key}
            title={t(FEATURE_TEXT[feature.key].name)}
            footer={
              feature.anchor ? (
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
              {FEATURE_TEXT[feature.key].items.map((item) => (
                <li key={item}>{t(item)}</li>
              ))}
            </ul>
          </InfoCard>
        ))}
      </div>
      <LinkButton to="/signup" variant="primary" size="lg">
        {t('about.start')}
      </LinkButton>
    </div>
  );
}
