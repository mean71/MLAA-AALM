import { Link } from 'react-router';
import { TOUR } from '../../../../shared/config/tour.generated';
import { t } from '../../../../shared/i18n/t';
import { LinkButton } from '../../../../shared/ui/base/link-button';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Icon } from '../../../../shared/ui/icon/icon';
import { orderedFeatures, type TourData } from '../model/tour';
import { AboutNav } from './about-nav';

/**
 * 서비스 설명 › 기능 설명 — 무엇을 할 수 있는지 묶음마다 짧은 이름 · 제목 · 본문.
 * 지금 되는 묶음은 시연 안내의 그 묶음으로 가는 길을, 아직 열리지 않은 묶음은 「준비 중」 표지만 둔다.
 * 열림 여부는 생성 자료(그 묶음을 여는 화면이 열렸는가)에서 오고, 서버를 읽지 않는다.
 */
export function FeaturesPage({ data = TOUR }: { data?: TourData }) {
  const features = orderedFeatures(data);
  return (
    <div className="mx-auto w-full max-w-(--mlaa-size-content-max)">
      <AboutNav />
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-text-strong">
          {t('about.features.title')}
        </h1>
        <p className="max-w-[48em] text-lg leading-body text-text-muted">
          {t('about.features.lead')}
        </p>
      </header>
      <div className="mb-10 grid grid-cols-1 gap-4 tablet:grid-cols-2">
        {features.map((feature) => (
          <section
            key={feature.key}
            aria-labelledby={'feature-' + feature.key}
            className="flex flex-col gap-3 rounded-panel border border-surface-border bg-surface-raised p-6"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-brand-primary">{feature.name}</span>
              {feature.open ? null : (
                <StatusBadge tone="neutral">{t('about.state.planned')}</StatusBadge>
              )}
            </div>
            <h2
              id={'feature-' + feature.key}
              className="text-xl font-bold break-keep text-text-strong"
            >
              {feature.headline}
            </h2>
            <p className="flex-1 text-md leading-body text-text-muted">{feature.body}</p>
            {feature.open && feature.anchor ? (
              <Link
                to={`/about/tour#${feature.anchor}`}
                className="inline-flex items-center gap-1 self-start text-md text-text-link hover:underline"
              >
                {t('about.features.try')}
                <Icon name="arrowRight" size="sm" />
              </Link>
            ) : null}
          </section>
        ))}
      </div>
      <LinkButton to="/signup" variant="primary" size="lg">
        {t('about.start')}
      </LinkButton>
    </div>
  );
}
