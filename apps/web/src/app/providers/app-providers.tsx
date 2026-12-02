import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { createQueryClient } from '../../shared/api/query-client';
import { ThemeProvider } from '../../shared/theme/theme-provider';
import { DevStubBanner } from './dev-stub-banner';
import { SessionBootstrap } from './session-bootstrap';

/** Provider 조립 — 조회 캐시 · 테마 · 세션. 정책은 각 자리에 있고 여기서는 조립만 한다 */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <div className="app-host">
          <div className="shell-notices">
            <DevStubBanner />
          </div>
          <SessionBootstrap>{children}</SessionBootstrap>
        </div>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
