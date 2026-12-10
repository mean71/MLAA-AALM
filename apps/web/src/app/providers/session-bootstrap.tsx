import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useSession } from '../../features/foundation/auth';
import { endSelfLogout, onSessionEnded } from '../../shared/api/auth-transport';
import { t } from '../../shared/i18n/t';
import { Button } from '../../shared/ui/base/button';
import { Dialog } from '../../shared/ui/base/dialog';
import { loginPath } from '../router/guard';

/**
 * 세션 — 새로 고친 뒤 세션을 다시 확인하고, 쓰던 중에 로그인이 끝나면 보던 화면 위에 덮개를 띄운다.
 * 보던 화면과 적던 값은 덮개 아래에 그대로 둔다. 다시 로그인하러 갈 때 조회 캐시를 모두 비운다
 * (다른 계정으로 로그인해도 앞 계정이 읽은 것이 남지 않게).
 */
export function SessionBootstrap({ children }: { children: ReactNode }) {
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [ended, setEnded] = useState(false);
  const signedIn = session.status === 'signed-in';

  useEffect(() => {
    // 다시 로그인했으면 그 뒤의 401은 다시 「쓰던 중에 끝남」이다
    if (signedIn) {
      endSelfLogout();
    }
  }, [signedIn]);

  useEffect(() => {
    // 로그인한 적이 없으면(로그인 전 화면의 401) 덮개를 띄우지 않는다
    return onSessionEnded(() => {
      if (signedIn) {
        setEnded(true);
      }
    });
  }, [signedIn]);

  const loginAgain = () => {
    const target = loginPath(location);
    queryClient.clear();
    setEnded(false);
    navigate(target, { replace: true });
  };

  return (
    <>
      {children}
      <Dialog
        open={ended}
        title={t('session.ended.title')}
        dismissible={false}
        actions={
          <Button data-design-id="PG-COM-21:b-login" variant="primary" onClick={loginAgain}>
            {t('session.ended.login')}
          </Button>
        }
      >
        <span data-design-id="PG-COM-21:d-sess">{t('session.ended.message')}</span>
      </Dialog>
    </>
  );
}
