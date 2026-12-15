import { useDismissLayer } from '../../shared/ui/shell/dismiss-layer';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLogout, type Me } from '../../features/foundation/auth';
import type { MessageKey } from '../../shared/i18n/t';
import { t } from '../../shared/i18n/t';
import { Avatar } from '../../shared/ui/base/avatar';
import { Button } from '../../shared/ui/base/button';
import { Skeleton } from '../../shared/ui/base/skeleton';
import { APP_NAV, visibleNav } from './nav';
import { OPS_ENTRY_PATH } from '../../features/foundation/admin';
import { ReportDialog } from '../../features/foundation/report';
import { useOrgPermissions } from '../../shared/api/use-org-permissions';

/** 「보냈습니다」 알림을 보여 두는 시간 */
const REPORTED_NOTICE_MS = 6000;

/** 계정의 갈래 이름 */
const KIND_LABEL: Readonly<Record<string, MessageKey>> = {
  소유자: 'account.kind.owner',
  작업: 'account.kind.issued',
  '서비스 관리자': 'account.kind.admin',
};

/**
 * 조직 관리로 가는 주소 — 조직 관리 메뉴에서 내 유효 권한으로 들어갈 수 있는 첫 화면. 없거나 아직 모르면 null.
 * 계정 종류가 아니라 권한으로 판정한다(서비스 관리자 계정에는 조직 관리가 없다).
 */
export function orgEntry(
  kind: string | undefined,
  actions: readonly string[] | undefined,
): string | null {
  if (kind === '서비스 관리자' || !actions) return null;
  const group = visibleNav(APP_NAV, actions).groups.find((g) => g.label === 'nav.group.org');
  return group?.items[0]?.to ?? null;
}

/**
 * 내 계정 메뉴 — 상단 바의 프로필을 누르면 옆에 작은 창으로 뜬다.
 * 지금 쓰는 계정과 가는 길만 싣는다. Esc · 바깥 누름 · 항목을 고름으로 닫힌다.
 * 계정을 읽지 못했으면 이름 자리에 뼈대를 두고 로그아웃만 누를 수 있다.
 * 「문제 보고」는 로그인한 누구에게나 보이고(서비스 관리자 계정도) 대화 상자를 연다 — 닫으면 초점이 이 메뉴의 단추로 돌아온다.
 */
export function AccountMenu({ me }: { me: Me | null }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { logout, busy, failed } = useLogout();
  // 로그아웃을 시작하면 권한을 다시 묻지 않는다 — 세션이 끝난 뒤의 조회는 401이 된다
  const [leaving, setLeaving] = useState(false);
  // 메뉴를 펼쳤고 내 계정을 읽었을 때만 묻는다 — 세션을 확인하는 동안(로그인 전일 수 있음) 보내지 않는다
  const permissions = useOrgPermissions(open && me !== null && !leaving);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const toOrg = orgEntry(me?.kind, permissions.data?.actions);
  const name = me?.member_name ?? null;
  const kind = me?.kind ? KIND_LABEL[me.kind] : undefined;

  const closeMenu = useCallback(() => setOpen(false), []);
  useDismissLayer(open, closeMenu, 20);
  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  // 「보냈습니다」는 잠깐 보이고 사라진다 — 메뉴를 다시 열어도 지운다
  useEffect(() => {
    if (!reported) {
      return;
    }
    const timer = window.setTimeout(() => setReported(false), REPORTED_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [reported]);

  const onReportClose = (sent: boolean) => {
    setReporting(false);
    setReported(sent);
    refocus.current = true;
  };
  // 대화 상자가 사라진 뒤에 연 단추(이 메뉴의 단추)로 초점을 돌린다 — 떠 있는 동안에는 뒤 화면이 초점을 받지 않는다
  const refocus = useRef(false);
  useEffect(() => {
    if (!reporting && refocus.current) {
      refocus.current = false;
      toggleRef.current?.focus();
    }
  }, [reporting]);

  const onLogout = async () => {
    setLeaving(true);
    if (!(await logout())) {
      setLeaving(false);
      return;
    }
    setOpen(false);
    navigate('/login', { replace: true });
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={toggleRef}
        type="button"
        aria-label={t('account.menu.open')}
        data-design-id="PG-COM-01:b-my"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setReported(false);
          setOpen((before) => !before);
        }}
        className="flex h-10 items-center gap-2 rounded-card px-1 hover:bg-state-hover"
      >
        {name === null ? (
          <Skeleton className="h-4 w-24" />
        ) : (
          <>
            <span data-design-id="PG-COM-01:p-av">
              <Avatar name={name} />
            </span>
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
                <span data-design-id="PG-COM-03:p-av">
                  <Avatar name={name} />
                </span>
                <span className="min-w-0" data-design-id="PG-COM-03:d-acc">
                  <b className="block truncate text-lg text-text-strong">{name}</b>
                  <span className="block text-sm text-text-subtle">
                    {[me?.org_name, kind ? t(kind) : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </>
            )}
          </div>
          <Link
            data-design-id="PG-COM-03:l-me"
            to="/me"
            onClick={() => setOpen(false)}
            className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
          >
            {t('account.toMe')}
          </Link>
          <button
            type="button"
            data-design-id="PG-COM-03:l-switch"
            aria-expanded={switchOpen}
            onClick={() => setSwitchOpen((before) => !before)}
            className="rounded-row px-2 py-1 text-left text-lg text-text-default hover:bg-state-hover"
          >
            {t('account.switch')}
          </button>
          {switchOpen ? (
            <p className="px-2 text-md leading-body text-text-muted">{t('account.switch.how')}</p>
          ) : null}
          {toOrg ? (
            <Link
              data-design-id="PG-COM-03:l-org"
              to={toOrg}
              onClick={() => setOpen(false)}
              className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
            >
              {t('account.toOrg')}
            </Link>
          ) : null}
          {me?.kind === '서비스 관리자' ? (
            <Link
              data-design-id="PG-COM-03:l-adm"
              to={OPS_ENTRY_PATH}
              onClick={() => setOpen(false)}
              className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
            >
              {t('account.toOps')}
            </Link>
          ) : null}
          {me ? (
            <button
              type="button"
              data-design-id="PG-COM-03:l-report"
              onClick={() => {
                setOpen(false);
                setReporting(true);
              }}
              className="rounded-row px-2 py-1 text-left text-lg text-text-default hover:bg-state-hover"
            >
              {t('account.report')}
            </button>
          ) : null}
          {failed ? (
            <p role="alert" className="text-md text-tone-danger-fg">
              {t('account.logout.failed')}
            </p>
          ) : null}
          <Button
            data-design-id="PG-COM-03:b-out"
            block
            busy={busy}
            busyLabel={t('account.logout.busy')}
            onClick={() => void onLogout()}
          >
            {t('account.logout')}
          </Button>
        </div>
      ) : null}
      {/* 알림 자리는 늘 있고 글만 바뀐다 — 읽어 주는 영역 */}
      <p
        role="status"
        className={
          reported
            ? 'absolute top-full right-0 z-dropdown mt-1 rounded-card border border-surface-border bg-surface-popover px-3 py-2 text-md whitespace-nowrap text-tone-success-fg shadow-panel'
            : 'sr-only'
        }
      >
        {reported ? t('report.sent') : ''}
      </p>
      {reporting ? <ReportDialog onClose={onReportClose} /> : null}
    </div>
  );
}
