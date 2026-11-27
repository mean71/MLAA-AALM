import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLogout, type Me } from '../../features/foundation/auth';
import type { MessageKey } from '../../shared/i18n/t';
import { t } from '../../shared/i18n/t';
import { Avatar } from '../../shared/ui/base/avatar';
import { Button } from '../../shared/ui/base/button';
import { Skeleton } from '../../shared/ui/base/skeleton';

/** 계정의 갈래 이름 */
const KIND_LABEL: Readonly<Record<string, MessageKey>> = {
  소유자: 'account.kind.owner',
  작업: 'account.kind.issued',
  '서비스 관리자': 'account.kind.admin',
};

/**
 * 내 계정 메뉴 — 상단 바의 프로필을 누르면 옆에 작은 창으로 뜬다.
 * 지금 쓰는 계정과 가는 길만 싣는다. Esc · 바깥 누름 · 항목을 고름으로 닫힌다.
 * 계정을 읽지 못했으면 이름 자리에 뼈대를 두고 로그아웃만 누를 수 있다.
 */
export function AccountMenu({ me }: { me: Me | null }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { logout, busy, failed } = useLogout();
  const name = me?.member_name ?? null;
  const kind = me?.kind ? KIND_LABEL[me.kind] : undefined;

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const onLogout = async () => {
    if (await logout()) {
      setOpen(false);
      navigate('/login', { replace: true });
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={t('account.menu.open')}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((before) => !before)}
        className="flex h-10 items-center gap-2 rounded-card px-1 hover:bg-state-hover"
      >
        {name === null ? (
          <Skeleton className="h-4 w-24" />
        ) : (
          <>
            <Avatar name={name} />
            <span className="hidden text-md font-bold text-text-strong desktop:inline">{name}</span>
          </>
        )}
      </button>
      {open ? (
        <div
          id={panelId}
          className="absolute top-full right-0 z-dropdown mt-1 flex w-64 flex-col gap-3 rounded-card border border-surface-border bg-surface-popover p-3 shadow-panel"
        >
          <div className="flex items-center gap-2">
            {name === null ? (
              <Skeleton className="h-8 w-full" />
            ) : (
              <>
                <Avatar name={name} />
                <span className="min-w-0">
                  <b className="block truncate text-lg text-text-strong">{name}</b>
                  <span className="block text-sm text-text-subtle">
                    {[me?.org_name, kind ? t(kind) : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </>
            )}
          </div>
          {me?.kind === '소유자' ? (
            <Link
              to="/org/users"
              onClick={() => setOpen(false)}
              className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
            >
              {t('account.toOrg')}
            </Link>
          ) : null}
          {failed ? (
            <p role="alert" className="text-md text-tone-danger-fg">
              {t('account.logout.failed')}
            </p>
          ) : null}
          <Button
            block
            busy={busy}
            busyLabel={t('account.logout.busy')}
            onClick={() => void onLogout()}
          >
            {t('account.logout')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
