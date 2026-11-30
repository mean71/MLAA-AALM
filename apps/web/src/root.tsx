import type { ReactNode } from 'react';
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useRouteError,
} from 'react-router';
import { AppProviders } from './app/providers/app-providers';
import { t } from './shared/i18n/t';
import { ErrorState, NotFoundState } from './shared/ui/state/state-panel';
import './app/styles/globals.css';

/** 문서 제목 — 제목을 따로 정한 화면(소개 등)은 그 화면의 것을 쓴다 */
export const meta = () => [{ title: t('app.name') }];

/** 문서 틀 */
export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

/** 불러오는 동안 보이는 화면 */
export function HydrateFallback() {
  return (
    <p role="status" className="p-6">
      {t('common.loading')}
    </p>
  );
}

/** 오류 경계 — 화면을 그리지 못했을 때. 없는 주소는 없음 화면과 같은 모양으로 보인다 */
export function ErrorBoundary() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundState onHome={() => window.location.assign('/')} />;
  }
  return <ErrorState error={error} onRetry={() => window.location.reload()} />;
}

export default function Root() {
  return (
    <AppProviders>
      <Outlet />
    </AppProviders>
  );
}
