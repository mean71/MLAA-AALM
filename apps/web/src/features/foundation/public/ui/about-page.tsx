import { Link } from 'react-router';
import { t } from '../../../../shared/i18n/t';
import { Button } from '../../../../shared/ui/base/button';
import { LinkButton } from '../../../../shared/ui/base/link-button';
import { Skeleton } from '../../../../shared/ui/base/skeleton';
import { Icon } from '../../../../shared/ui/icon/icon';
import { useLegalDocument } from '../api/notice';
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
      <Notice />
    </div>
  );
}
