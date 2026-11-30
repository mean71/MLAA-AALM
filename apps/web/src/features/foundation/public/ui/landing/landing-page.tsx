import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { TOUR } from '../../../../../shared/config/tour.generated';
import { t } from '../../../../../shared/i18n/t';
import { cn } from '../../../../../shared/lib/cn';
import { Button } from '../../../../../shared/ui/base/button';
import { LinkButton } from '../../../../../shared/ui/base/link-button';
import { Skeleton } from '../../../../../shared/ui/base/skeleton';
import { StatusBadge } from '../../../../../shared/ui/base/status-badge';
import { Tabs } from '../../../../../shared/ui/base/tabs';
import { Icon, type IconName } from '../../../../../shared/ui/icon/icon';
import { useLegalDocument } from '../../api/notice';
import {
  END,
  HERO,
  HOW,
  NEXT,
  PAIN,
  SHOTS,
  TRIAL,
  TRUST,
  WHO,
  type ShotKey,
} from '../../model/landing';
import type { FeatureKey } from '../../model/tour';
import { HeroWindow, ShotScreen } from './mock-screens';
import { useReveal } from './use-reveal';
import './landing.css';

/** 그 묶음이 아직 열리지 않았는가 — 생성 자료로 계산(모르는 묶음이면 열린 것으로 보지 않는다) */
export function isPlanned(feature: FeatureKey | undefined, features = TOUR.features): boolean {
  if (!feature) return false;
  return !features.find((f) => f.key === feature)?.open;
}

/** 준비 중 표지 — 아직 열리지 않은 것에만, 작게 */
function Planned({ feature }: { feature?: FeatureKey }) {
  if (!isPlanned(feature)) return null;
  return <StatusBadge tone="neutral">{t('about.state.planned')}</StatusBadge>;
}

const WRAP = 'mx-auto w-full max-w-(--mlaa-size-content-max) px-4 tablet:px-8';

/** 구간 — 배경 띠 · 제목 · 한 번 떠오름 */
function Section({
  id,
  tone,
  title,
  lead,
  badge,
  center = false,
  children,
}: {
  id: string;
  tone: 'frame' | 'surface' | 'glow';
  title: ReactNode;
  lead?: string;
  badge?: ReactNode;
  center?: boolean;
  children: ReactNode;
}) {
  const ref = useReveal<HTMLDivElement>();
  return (
    <section
      id={id}
      aria-labelledby={id + '-title'}
      className={cn(
        'scroll-mt-16 py-16 tablet:py-24',
        tone === 'frame' && 'bg-frame-bg',
        tone === 'surface' && 'bg-surface-bg',
        tone === 'glow' && 'lp-band-glow',
      )}
    >
      <div ref={ref} className={cn('lp-reveal', WRAP)}>
        <div
          className={cn(
            'mb-8 flex flex-col gap-3 tablet:mb-10',
            center && 'items-center text-center',
          )}
        >
          <div className={cn('flex flex-wrap items-center gap-3', center && 'justify-center')}>
            <h2
              id={id + '-title'}
              className="text-2xl font-bold tracking-tight text-text-strong tablet:text-3xl"
            >
              {title}
            </h2>
            {badge}
          </div>
          {lead ? (
            <p className="max-w-[48em] text-lg leading-body text-text-muted">{lead}</p>
          ) : null}
        </div>
        {children}
      </div>
    </section>
  );
}

function Hero() {
  return (
    <section aria-labelledby="lp-hero-title" className="lp-hero pt-24 tablet:pt-32">
      <div className={cn(WRAP, 'flex flex-col items-center text-center')}>
        <span className="mb-6 inline-flex max-w-full items-center gap-2 rounded-card border tablet:rounded-full border-surface-border bg-surface-raised/70 py-1 pr-3 pl-1 text-sm text-text-muted backdrop-blur">
          <b className="rounded-full bg-linear-to-br from-brand-primary to-brand-signal-2 px-2 py-0.5 font-mono text-xs text-brand-on-primary">
            {HERO.badge}
          </b>
          <span className="text-left break-keep">{HERO.eyebrow}</span>
        </span>
        <h1
          id="lp-hero-title"
          className="lp-display mb-6 max-w-4xl font-bold break-keep text-text-strong"
        >
          {HERO.title}
          <br />
          <span className="lp-accent">{HERO.titleLead}</span>
          {HERO.titleTail}
        </h1>
        <p className="mb-8 max-w-2xl text-lg leading-body break-keep text-text-muted tablet:text-xl">
          {HERO.body} {HERO.bodyPlanned}
        </p>
        <div className="mb-4 flex w-full flex-col items-stretch gap-3 tablet:w-auto tablet:flex-row tablet:items-center">
          <LinkButton to="/signup" variant="primary" size="lg" className="lp-press h-12 px-6">
            {HERO.start}
            <Icon name="arrowRight" size="sm" />
          </LinkButton>
          <a
            href="#lp-tour"
            className="lp-press inline-flex h-12 items-center justify-center rounded-md border border-surface-border-strong bg-surface-raised px-6 text-xl font-semibold text-text-strong hover:bg-state-hover"
          >
            {HERO.tour}
          </a>
        </div>
        <p className="mb-12 flex items-center gap-1.5 text-md text-text-subtle">
          <Icon name="key" size="sm" />
          {HERO.sub}
        </p>
      </div>
      <div className="mx-auto w-full max-w-5xl px-4 tablet:px-8">
        <HeroWindow />
      </div>
    </section>
  );
}

function Pain() {
  return (
    <Section id="lp-pain" tone="surface" title={PAIN.title} lead={PAIN.lead} center>
      <div className="grid grid-cols-1 gap-4 desktop:grid-cols-3">
        {PAIN.quotes.map(([question, when]) => (
          <figure
            key={question}
            className="rounded-[var(--mlaa-radius-panel)_var(--mlaa-radius-panel)_var(--mlaa-radius-panel)_4px] border border-surface-border bg-linear-to-b from-surface-raised to-transparent p-6"
          >
            <span aria-hidden="true" className="font-mono text-3xl leading-none text-brand-primary">
              &ldquo;
            </span>
            <blockquote className="mb-3 text-xl font-bold break-keep text-text-strong">
              {question}
            </blockquote>
            <figcaption className="text-md text-text-muted">{when}</figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}

function Shots() {
  const [value, setValue] = useState<ShotKey>('records');
  const shot = SHOTS.items.find((item) => item.key === value) ?? SHOTS.items[0];
  return (
    <Section id="lp-tour" tone="frame" title={SHOTS.title} lead={SHOTS.lead}>
      <Tabs
        label={SHOTS.label}
        variant="list"
        items={SHOTS.items.map((item) => ({ id: item.key, label: item.tab }))}
        value={value}
        onChange={setValue}
        panelClassName="min-w-0 rounded-panel focus-visible:outline-offset-4"
      >
        <div key={shot.key} className="lp-swap flex flex-col gap-4">
          <div>
            <h3 className="mb-1 text-xl font-bold text-text-strong">{shot.title}</h3>
            <p className="max-w-[48em] text-lg leading-body text-text-muted">{shot.body}</p>
          </div>
          <ShotScreen shot={shot.key} />
        </div>
      </Tabs>
      <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-lg">
        <Link to="/about" className="inline-flex items-center gap-1 text-text-link hover:underline">
          {SHOTS.more}
          <Icon name="arrowRight" size="sm" />
        </Link>
        <Link
          to="/about/tour"
          className="inline-flex items-center gap-1 text-text-link hover:underline"
        >
          {SHOTS.demo}
          <Icon name="arrowRight" size="sm" />
        </Link>
      </div>
    </Section>
  );
}

function How() {
  return (
    <Section id="lp-how" tone="surface" title={HOW.title} lead={HOW.lead} center>
      <ol className="relative grid grid-cols-1 gap-8 desktop:grid-cols-3 desktop:gap-6">
        <span
          aria-hidden="true"
          className="absolute top-5 right-[16%] left-[16%] hidden h-px bg-linear-to-r from-brand-primary via-surface-border-strong to-brand-signal-2 desktop:block"
        />
        {HOW.steps.map((step, index) => (
          <li key={step.title} className="relative flex flex-col items-center gap-3 text-center">
            <span className="grid size-10 place-items-center rounded-full border border-brand-primary bg-surface-bg font-mono font-bold text-brand-primary">
              {index + 1}
            </span>
            <h3 className="flex flex-wrap items-center justify-center gap-2 text-xl font-bold text-text-strong">
              {step.title}
              <Planned feature={'feature' in step ? step.feature : undefined} />
            </h3>
            <p className="max-w-xs text-md leading-body text-text-muted">{step.body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Who() {
  const [value, setValue] = useState('0');
  const seat = WHO.seats[Number(value)] ?? WHO.seats[0];
  return (
    <Section id="lp-who" tone="frame" title={WHO.title} lead={WHO.lead}>
      <Tabs
        label={WHO.label}
        variant="pills"
        items={WHO.seats.map((s, index) => ({ id: String(index), label: s.role }))}
        value={value}
        onChange={setValue}
        panelClassName="rounded-panel focus-visible:outline-offset-4"
      >
        <article
          key={value}
          className="lp-swap grid grid-cols-1 gap-6 rounded-panel border border-surface-border bg-surface-raised p-6 tablet:p-8 desktop:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
        >
          <div className="flex flex-col gap-5">
            <h3 className="flex flex-wrap items-center gap-2 text-2xl font-bold break-keep text-text-strong">
              {seat.title}
              <Planned feature={'feature' in seat ? seat.feature : undefined} />
            </h3>
            <div className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
              <div className="rounded-card border border-surface-border bg-surface-bg p-4">
                <span className="text-sm font-bold text-text-subtle">{WHO.now}</span>
                <p className="mt-1 text-lg leading-body text-text-muted">{seat.now}</p>
              </div>
              <div className="rounded-card border border-brand-primary bg-surface-bg p-4">
                <span className="text-sm font-bold text-brand-primary">{WHO.here}</span>
                <p className="mt-1 text-lg leading-body text-text-strong">{seat.here}</p>
              </div>
            </div>
          </div>
          <ul className="flex flex-col justify-center gap-3">
            {seat.lines.map((line) => (
              <li key={line.text} className="flex items-start gap-2 text-lg text-text-default">
                <span className="mt-1 text-brand-primary">
                  <Icon name="check" size="sm" />
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {line.text}
                  <Planned feature={line.feature} />
                </span>
              </li>
            ))}
          </ul>
        </article>
      </Tabs>
    </Section>
  );
}

const FLOW_TONE: Record<string, string> = {
  plan: 'bg-tone-progress-bg text-tone-progress-fg border-tone-progress-border',
  write: 'bg-tone-agent-bg text-tone-agent-fg border-tone-agent-border',
  review: 'bg-tone-info-bg text-tone-info-fg border-tone-info-border',
  human: 'bg-tone-attention-bg text-tone-attention-fg border-tone-attention-border',
};

function Next() {
  return (
    <Section
      id="lp-next"
      tone="glow"
      title={NEXT.title}
      lead={NEXT.lead}
      badge={<Planned feature={NEXT.feature} />}
    >
      <div className="grid grid-cols-1 gap-4 desktop:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-panel border border-surface-border bg-surface-raised p-6">
          <h3 className="text-xl font-bold text-text-strong">{NEXT.connect.title}</h3>
          <ul className="flex flex-col gap-2">
            {NEXT.connect.lines.map((line) => (
              <li key={line} className="flex items-start gap-2 text-md text-text-default">
                <span className="mt-0.5 text-tone-agent-fg">
                  <Icon name="check" size="sm" />
                </span>
                {line}
              </li>
            ))}
          </ul>
          <div
            aria-hidden="true"
            className="lp-term overflow-hidden rounded-card font-mono text-sm"
          >
            <div className="lp-term-dim border-b border-white/10 px-4 py-2 text-xs">
              {NEXT.connect.termTitle}
            </div>
            <pre className="overflow-x-auto px-4 py-3 leading-relaxed whitespace-pre">
              {NEXT.connect.term.map(([mark, text]) => (
                <span key={text} className="block">
                  <span className="lp-term-dim inline-block w-5">{mark}</span>
                  {text}
                </span>
              ))}
            </pre>
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-panel border border-surface-border bg-surface-raised p-6">
          <h3 className="text-xl font-bold text-text-strong">{NEXT.flow.title}</h3>
          <div aria-hidden="true" className="flex flex-col gap-3">
            {NEXT.flow.lanes.map((lane) => (
              <div
                key={lane.name}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2"
              >
                <span className="text-sm font-bold text-text-muted">{lane.name}</span>
                <div className="lp-flow">
                  {lane.blocks.map((block) => (
                    <span
                      key={block.text}
                      style={{ gridColumn: `${block.from} / ${block.to}` }}
                      className={cn(
                        'truncate rounded-sm border px-1.5 py-1 text-xs font-semibold',
                        FLOW_TONE[block.kind],
                      )}
                    >
                      {block.text}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-6 flex flex-col gap-3 rounded-panel border border-surface-border bg-surface-raised p-5">
        <p className="flex flex-wrap items-center gap-2 text-lg font-bold text-text-strong">
          {NEXT.forms.title}
          <Planned feature="forms" />
        </p>
        <div className="lp-marquee overflow-hidden" aria-label={NEXT.forms.title}>
          <div className="lp-marquee-track">
            {[0, 1].map((copy) => (
              <ul
                key={copy}
                className={cn('lp-marquee-list flex gap-2', copy === 1 && 'lp-marquee-dup')}
                aria-hidden={copy === 1 || undefined}
              >
                {NEXT.forms.names.map((name) => (
                  <li
                    key={name}
                    className="rounded-full border border-surface-border px-3 py-1 text-md whitespace-nowrap text-text-muted"
                  >
                    {name}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

function Trust() {
  return (
    <Section id="lp-trust" tone="surface" title={TRUST.title} lead={TRUST.lead}>
      <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-panel border border-surface-border bg-surface-border tablet:grid-cols-2 desktop:grid-cols-3">
        {TRUST.items.map((item) => (
          <li key={item.title} className="flex flex-col gap-2 bg-surface-bg p-6">
            <span className="grid size-10 place-items-center rounded-card bg-tone-success-bg text-tone-success-fg">
              <Icon name={item.icon as IconName} />
            </span>
            <h3 className="text-lg font-bold text-text-strong">{item.title}</h3>
            <p className="text-md leading-body text-text-muted">{item.body}</p>
          </li>
        ))}
        <li className="flex flex-col justify-center gap-2 bg-surface-raised p-6">
          <span className="text-sm font-bold text-brand-primary">{TRUST.first.tag}</span>
          <h3 className="text-lg font-bold text-text-strong">{TRUST.first.title}</h3>
          <p className="text-md leading-body text-text-muted">{TRUST.first.body}</p>
        </li>
      </ul>
      <p className="mt-4 text-md text-text-subtle">{TRUST.honest}</p>
    </Section>
  );
}

function Rows({ rows }: { rows: readonly (readonly [string, string, string])[] }) {
  return (
    <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-3">
      {rows.map(([key, value, note]) => (
        <div key={key} className="contents">
          <dt className="text-md text-text-subtle">{key}</dt>
          <dd className="text-md text-text-strong">
            {value}
            {note ? <span className="ml-1 text-text-subtle">({note})</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Trial() {
  return (
    <Section id="lp-trial" tone="frame" title={TRIAL.title} lead={TRIAL.lead}>
      <div className="grid grid-cols-1 gap-4 desktop:grid-cols-2">
        {[TRIAL.can, TRIAL.know].map((box) => (
          <div
            key={box.title}
            className="rounded-panel border border-surface-border bg-surface-raised p-6"
          >
            <h3 className="mb-4 text-lg font-bold text-text-strong">{box.title}</h3>
            <Rows rows={box.rows} />
          </div>
        ))}
      </div>
    </Section>
  );
}

/** 운영 고지 — 맨 아래 작은 영역. 지금 시행 중인 판의 본문(접어 둠) */
function Notice() {
  const notice = useLegalDocument('운영 고지');
  let body;
  if (notice.isPending) {
    body = (
      <div role="status" aria-label={t('common.loading')} className="flex flex-col gap-2">
        <Skeleton className="h-4 w-1/2" />
      </div>
    );
  } else if (notice.missing) {
    body = <p className="text-md text-text-muted">{t('notice.empty')}</p>;
  } else if (notice.failed || !notice.data) {
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <p className="text-md text-text-default">{t('notice.error')}</p>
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
      <details>
        <summary className="cursor-pointer text-md text-text-muted">
          {t('notice.meta', {
            version: notice.data.version,
            date: new Date(notice.data.effective_at).toLocaleDateString('ko-KR'),
          })}
        </summary>
        <div className="mt-3 text-md leading-body break-words whitespace-pre-wrap text-text-default">
          {notice.data.body}
        </div>
      </details>
    );
  }
  return (
    <section aria-labelledby="lp-notice-title" className={cn(WRAP, 'pb-10')}>
      <div className="rounded-card border border-surface-border bg-surface-raised p-5">
        <h2 id="lp-notice-title" className="mb-2 text-lg font-bold text-text-strong">
          {t('notice.title')}
        </h2>
        {body}
      </div>
    </section>
  );
}

function End() {
  const ref = useReveal<HTMLDivElement>();
  return (
    <section aria-labelledby="lp-end-title" className={cn(WRAP, 'py-16 tablet:py-24')}>
      <div
        ref={ref}
        className="lp-reveal lp-end rounded-[calc(var(--mlaa-radius-panel)+2px)] p-0.5"
      >
        <div className="flex flex-col items-center gap-5 rounded-panel bg-frame-bg px-6 py-16 text-center">
          <h2
            id="lp-end-title"
            className="text-2xl font-bold break-keep text-text-strong tablet:text-3xl"
          >
            {END.title[0]}
            <br />
            {END.title[1]}
          </h2>
          <p className="max-w-2xl text-lg leading-body text-text-muted">{END.body}</p>
          <div className="flex w-full flex-col gap-3 tablet:w-auto tablet:flex-row">
            <LinkButton to="/signup" variant="primary" size="lg" className="lp-press h-12 px-6">
              {HERO.start}
              <Icon name="arrowRight" size="sm" />
            </LinkButton>
            <LinkButton to="/login" variant="secondary" size="lg" className="lp-press h-12 px-6">
              {t('auth.toLogin')}
            </LinkButton>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * 메인 페이지 — 로그인하지 않고 첫 주소로 온 사람에게. 이게 무엇인지(첫 화면) → 왜 필요한지(문제) →
 * 어떻게 생겼는지(화면 둘러보기) → 일하는 차례 → 자리별로 달라지는 것 → 앞으로(준비 중) →
 * 믿어도 되는 까닭 → 시범 운영 조건 → 시작하기.
 */
export function LandingPage() {
  return (
    <div className="lp-root">
      <Hero />
      <Pain />
      <Shots />
      <How />
      <Who />
      <Next />
      <Trust />
      <Trial />
      <End />
      <Notice />
    </div>
  );
}
