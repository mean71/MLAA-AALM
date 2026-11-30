import { Link } from 'react-router';
import { TOUR } from '../../../../shared/config/tour.generated';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { InfoCard } from '../../../../shared/ui/base/info-card';
import { LinkButton } from '../../../../shared/ui/base/link-button';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../shared/ui/base/status-badge';
import { Icon } from '../../../../shared/ui/icon/icon';
import { useLegalDocument } from '../api/notice';
import { featureState } from '../model/tour';
import { AboutNav } from './about-nav';

/** 시행일 — 날짜만 */
export function dateText(value: string): string {
  return new Date(value).toLocaleDateString('ko-KR');
}

/** 운영 고지 — 지금 시행 중인 판의 본문 하나. 고지만 읽지 못해도 화면 나머지는 그대로 둔다 */
function Notice() {
  const notice = useLegalDocument('운영 고지');
  let body;
  if (notice.isPending) {
    body = (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-2">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-2/3" />
      </div>
    );
  } else if (notice.missing) {
    body = <p className="text-lg text-text-muted">{t('notice.empty')}</p>;
  } else if (notice.failed || !notice.data) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-lg text-text-default">{t('notice.error')}</p>
        <Button
          onClick={() => void notice.refetch()}
          busy={notice.isFetching}
          busyLabel={t('common.loading')}
        >
          <Icon name="refresh" size="sm" />
          {t('common.retry')}
        </Button>
      </div>
    );
  } else {
    body = (
      <>
        <p className="mb-3 text-md text-text-subtle">
          {t('notice.meta', {
            version: notice.data.version,
            date: dateText(notice.data.effective_at),
          })}
        </p>
        <div className="text-lg leading-body break-words whitespace-pre-wrap text-text-default">
          {notice.data.body}
        </div>
      </>
    );
  }
  return (
    <section
      aria-labelledby="about-notice"
      className="rounded-card border border-surface-border bg-surface-raised p-6"
    >
      <h2 id="about-notice" className="mb-3 text-xl font-bold text-text-strong">
        {t('notice.title')}
      </h2>
      {body}
    </section>
  );
}

/** 서비스 소개 — 무엇을 하는 서비스인지 한 줄, 가입 · 로그인 길, 운영 고지 */
export function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-(--mlaa-size-content-max)">
      <AboutNav />
      <section className="mb-8 rounded-panel border border-surface-border bg-linear-to-br from-frame-glow-1 to-frame-glow-2 px-6 py-10 tablet:px-10 tablet:py-16">
        <h1 className="mb-4 font-mono text-3xl font-bold text-text-strong">{t('app.name')}</h1>
        <p className="mb-6 text-xl leading-body break-keep text-text-strong">{t('about.line')}</p>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <LinkButton to="/signup" variant="primary" size="lg">
            {t('about.start')}
          </LinkButton>
          <Link to="/login" className="rounded-md px-2 py-1 text-lg text-text-link hover:underline">
            {t('auth.toLogin')}
          </Link>
        </div>
        <p className="text-md text-text-muted">{t('about.passkey')}</p>
      </section>
      <Available />
      <Planned />
      <Notice />
    </div>
  );
}

/** 지금 쓸 수 있는 기능 — 묶음 이름과 첫 줄(생성 자료), 시연 안내의 그 묶음으로 가는 길 */
function Available() {
  const ready = TOUR.features.filter((f) => f.open);
  if (!ready.length) return null;
  return (
    <section aria-labelledby="about-available" className="mb-8">
      <h2 id="about-available" className="mb-3 text-xl font-bold text-text-strong">
        {t('about.available.title')}
      </h2>
      <ul className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
        {ready.map((f) => (
          <li
            key={f.key}
            className="flex flex-col gap-1 rounded-card border border-surface-border bg-surface-raised p-4"
          >
            <span className="flex flex-wrap items-center gap-2">
              <b className="text-lg text-text-strong">{f.name}</b>
              <StatusBadge tone={featureState(f).tone}>{t(featureState(f).label)}</StatusBadge>
            </span>
            <span className="text-lg text-text-default">{f.items[0]}</span>
            {f.anchor ? (
              <Link
                to={`/about/tour#${f.anchor}`}
                aria-label={t('about.available.try', { name: f.name })}
                className="self-start text-md text-text-link hover:underline"
              >
                {t('about.features.try')}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * 준비 중인 기능 — 에이전트 연결 묶음을 할 수 있는 일과 함께, 나머지 준비 중 묶음은 이름만.
 * 상태는 생성 자료에서 계산한다(그 묶음을 여는 화면이 열리면 저절로 「지금 쓸 수 있음」).
 */
function Planned() {
  const agent = TOUR.features.find((f) => f.key === 'agent');
  const others = TOUR.features.filter((f) => !f.open && f.key !== 'agent');
  if (!agent && !others.length) return null;
  return (
    <section aria-labelledby="about-planned" className="mb-8 flex flex-col gap-4">
      <h2 id="about-planned" className="text-xl font-bold text-text-strong">
        {t('about.direction.title')}
      </h2>
      {agent ? (
        <InfoCard
          title={agent.name}
          badge={
            <StatusBadge tone={featureState(agent).tone}>
              {t(featureState(agent).label)}
            </StatusBadge>
          }
        >
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {agent.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </InfoCard>
      ) : null}
      {others.length ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {others.map((f) => (
            <li key={f.key} className="flex items-center gap-2 text-lg text-text-default">
              {f.name}
              <StatusBadge tone={featureState(f).tone}>{t(featureState(f).label)}</StatusBadge>
            </li>
          ))}
        </ul>
      ) : null}
      <Link to="/about/features" className="self-start text-lg text-text-link hover:underline">
        {t('about.direction.more')}
      </Link>
    </section>
  );
}
