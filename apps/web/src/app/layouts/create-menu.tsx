import { useId } from 'react';
import { Link, useParams } from 'react-router';
import { canWriteDecisions } from '../../features/decisions';
import {
  canDoIn,
  canWriteKind,
  useProjectPermissions,
} from '../../shared/api/use-project-permissions';
import { t } from '../../shared/i18n/t';
import { Button } from '../../shared/ui/base/button';
import { Icon } from '../../shared/ui/icon/icon';
import { usePopover } from './use-popover';

/**
 * 상단 바의 [만들기] — 프로젝트를 연 동안, 내가 쓸 수 있는 기록의 만드는 자리로 간다.
 * 쓸 수 있는 것이 하나도 없으면(권한 없음 · 보관한 프로젝트 · 아직 모름) 단추를 두지 않는다.
 */
export function CreateMenu() {
  const { projectId = '' } = useParams();
  const permissions = useProjectPermissions(projectId);
  const { open, setOpen, close, rootRef } = usePopover();
  const panelId = useId();
  if (!projectId) return null;
  const base = '/projects/' + encodeURIComponent(projectId);
  const data = permissions.data;
  const links = [
    {
      allowed: canWriteKind(data, '요구'),
      to: base + '/requirements?panel=new-requirement',
      label: 'shell.create.requirement',
    },
    {
      allowed: canWriteDecisions(data),
      to: base + '/decisions/new',
      label: 'shell.create.decision',
    },
    {
      allowed: canDoIn(data, 'P-TASK'),
      to: base + '/work?panel=new-work',
      label: 'shell.create.work',
    },
  ] as const;
  const usable = links.filter((link) => link.allowed);
  if (usable.length === 0) return null;
  return (
    <div ref={rootRef} className="relative">
      <Button
        variant="primary"
        data-design-id="PG-COM-01:b-new"
        aria-label={t('shell.create.button')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((before) => !before)}
        className="max-tablet:size-8 max-tablet:px-0"
      >
        <Icon name="plus" size="sm" />
        <span className="max-tablet:hidden">{t('shell.create.button')}</span>
      </Button>
      {open ? (
        <nav
          id={panelId}
          aria-label={t('shell.create.button')}
          className="absolute top-full right-0 z-dropdown mt-1 flex w-56 flex-col gap-1 rounded-card border border-surface-border bg-surface-popover p-2 shadow-panel"
        >
          {usable.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              onClick={close}
              className="rounded-row px-2 py-1 text-lg text-text-default hover:bg-state-hover"
            >
              {t(link.label)}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
