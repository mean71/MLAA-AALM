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
import { ZOD_JITLESS_SCRIPT } from './shared/config/zod-jitless';
import { PALETTE_BOOT_SCRIPT } from './shared/theme/palette-boot';
import { t } from './shared/i18n/t';
import { EditGuardProvider } from './shared/ui/edit-guard/edit-guard';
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
        {/* 시연 기간에는 어느 주소도 검색에 싣지 않는다 — 운영 환경을 열 때 공개 화면만 허용으로 바꾼다 */}
        <meta name="robots" content="noindex" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        {/* 묶음보다 먼저 실행돼야 하는 설정 — 고정 글이며 내용 보안 정책의 해시는 빌드가 계산한다 */}
        <script dangerouslySetInnerHTML={{ __html: ZOD_JITLESS_SCRIPT }} />
        {/* 첫 그림 전에 기억한 색 테마를 건다 — 고정 글, 해시는 빌드가 계산한다 */}
        <script dangerouslySetInnerHTML={{ __html: PALETTE_BOOT_SCRIPT }} />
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
      <EditGuardProvider>
        <Outlet />
      </EditGuardProvider>
    </AppProviders>
  );
}
