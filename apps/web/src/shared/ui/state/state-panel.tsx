import type { ReactNode } from 'react';
import { HttpError } from '../../api/http-error';
import { problemShape } from '../../api/problem-display';
import { t } from '../../i18n/t';
import { Button } from '../base/button';
import { Icon } from '../icon/icon';

/** 본문 자리 가운데의 안내 — 제목 · 글 · 단추. 좁은 화면에서는 위쪽에 붙고 단추가 가로로 찬다 */
export function StatePanel({
  title,
  message,
  note,
  actions,
  role,
  designIds,
}: {
  /** 화면 설계 항목 ID — 제목 · 글에 단다 */
  designIds?: { title?: string; message?: string };
  title: string;
  message: string;
  note?: string;
  actions?: ReactNode;
  role?: 'alert' | 'status';
}) {
  return (
    <section
      role={role}
      className="mx-auto flex w-full max-w-140 flex-col items-stretch gap-3 px-4 py-8 text-center tablet:items-center tablet:py-16"
    >
      <h1 data-design-id={designIds?.title} className="text-2xl font-bold text-text-strong">
        {title}
      </h1>
      <p data-design-id={designIds?.message} className="text-lg leading-body text-text-default">
        {message}
      </p>
      {note ? <p className="font-mono text-sm text-text-subtle">{note}</p> : null}
      {actions ? (
        <div className="mt-3 flex flex-col gap-2 tablet:flex-row tablet:justify-center">
          {actions}
        </div>
      ) : null}
    </section>
  );
}

/** 없음 · 권한 없음 — 주소가 틀림 · 없어짐 · 볼 권한 없음을 가르지 않고 같은 글로 보인다 */
export function NotFoundState({ onHome }: { onHome: () => void }) {
  return (
    <StatePanel
      designIds={{ title: 'PG-COM-20:title', message: 'PG-COM-20:d-msg' }}
      title={t('state.notFound.title')}
      message={t('state.notFound.message')}
      actions={
        <Button data-design-id="PG-COM-20:b-home" variant="primary" onClick={onHome}>
          {t('common.toDashboard')}
        </Button>
      }
    />
  );
}

/** 실패에 맞는 글을 고른다 — 내부 코드만 적지 않고, 요청 번호는 글 뒤에 붙인다 */
export function errorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    const shape = problemShape(error);
    if (shape === 'disconnected') {
      return t('state.error.disconnected');
    }
    if (shape === 'rate-limited') {
      return error.retryAfterSeconds === null
        ? t('state.error.rateLimitedNoTime')
        : t('state.error.rateLimited', { seconds: error.retryAfterSeconds });
    }
  }
  return t('state.error.generic');
}

/** 오류 — 이유와 다음 조치, [다시 시도] */
export function ErrorState({
  error,
  title,
  onRetry,
  retrying = false,
}: {
  error: unknown;
  /** 화면이 정한 제목 — 없으면 공통 제목 */
  title?: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const requestId = error instanceof HttpError ? error.requestId : null;
  return (
    <StatePanel
      role="alert"
      designIds={{ message: 'PG-COM-21:d-err' }}
      title={title ?? t('state.error.title')}
      message={errorMessage(error)}
      note={requestId ? t('common.requestId', { id: requestId }) : undefined}
      actions={
        onRetry ? (
          <Button
            data-design-id="PG-COM-21:b-retry"
            onClick={onRetry}
            busy={retrying}
            busyLabel={t('common.loading')}
          >
            <Icon name="refresh" size="sm" />
            {t('common.retry')}
          </Button>
        ) : undefined
      }
    />
  );
}
