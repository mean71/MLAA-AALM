import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useBlocker } from 'react-router';
import { t } from '../../i18n/t';
import { Button } from '../base/button';
import { Dialog } from '../base/dialog';

interface Guard {
  set: (id: string, dirty: boolean) => void;
  ask: (action: () => void) => void;
}

const GuardContext = createContext<Guard | null>(null);

function useUnloadWarning(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [on]);
}

/** 떠날 때 확인 대화 상자 — 다른 화면으로 갈 때와 패널을 닫을 때 같은 것을 쓴다 */
export function LeaveConfirm({
  open = true,
  onStay,
  onDiscard,
}: {
  open?: boolean;
  onStay: () => void;
  onDiscard: () => void;
}) {
  return (
    <Dialog
      open={open}
      title={t('common.leave.title')}
      onClose={onStay}
      actions={
        <>
          <Button onClick={onStay}>{t('common.leave.stay')}</Button>
          <Button variant="danger" onClick={onDiscard}>
            {t('common.leave.discard')}
          </Button>
        </>
      }
    >
      <p>{t('common.leave.body')}</p>
    </Dialog>
  );
}

/**
 * 편집 공통 틀 — 화면에 「바뀐 것 있음」이 하나라도 켜져 있으면 떠날 때 한 번 묻는다.
 * 다른 화면으로 가기 · 새로 고침 · 창 닫기는 여기서, 같은 화면 안에서 닫기 · 옮기기는 useEditGuard의 leave로 묻는다.
 */
export function EditGuardProvider({ children }: { children: ReactNode }) {
  const dirtyIds = useRef(new Set<string>());
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const guard = useMemo<Guard>(
    () => ({
      set(id, on) {
        if (on) dirtyIds.current.add(id);
        else dirtyIds.current.delete(id);
        setDirty(dirtyIds.current.size > 0);
      },
      ask(action) {
        if (dirtyIds.current.size > 0) setPending(() => action);
        else action();
      },
    }),
    [],
  );
  // 저장 직후의 이동은 묻지 않는다 — 그리기 전이라도 지금 켜진 것만 본다
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirtyIds.current.size > 0 && currentLocation.pathname !== nextLocation.pathname,
  );
  useUnloadWarning(dirty);

  const blocked = blocker.state === 'blocked';
  const stay = () => {
    setPending(null);
    if (blocked) blocker.reset();
  };
  const discard = () => {
    const action = pending;
    setPending(null);
    if (blocked) blocker.proceed();
    action?.();
  };
  return (
    <GuardContext.Provider value={guard}>
      {children}
      <LeaveConfirm open={blocked || pending !== null} onStay={stay} onDiscard={discard} />
    </GuardContext.Provider>
  );
}

export interface EditGuard {
  /** 닫기 · 취소 · 다른 줄로 옮기기 — 바뀐 것이 있으면 한 번 묻고, 버리기로 하면 한다 */
  leave: (action: () => void) => void;
  /** 저장에 성공한 바로 뒤 다른 화면으로 갈 때 — 묻지 않게 먼저 끈다 */
  release: () => void;
  /** 저장이 실패했을 때 — 끈 것을 다시 켠다 */
  hold: () => void;
}

/** 편집 부품이 부른다 — dirty는 처음 값과 지금 적힌 값이 다른가 */
export function useEditGuard(dirty: boolean): EditGuard {
  const guard = useContext(GuardContext);
  const id = useId();
  useEffect(() => {
    guard?.set(id, dirty);
    return () => guard?.set(id, false);
  }, [guard, id, dirty]);
  // 틀 밖에서 따로 그려도 새로 고침 · 창 닫기는 묻는다
  useUnloadWarning(!guard && dirty);
  return useMemo(
    () => ({
      leave: (action) => {
        if (!dirty) action();
        else if (guard) guard.ask(action);
        // 틀 밖에서 따로 그렸을 때 — 묻지 않고 버리지는 않는다
        else if (window.confirm(`${t('common.leave.title')} — ${t('common.leave.body')}`)) action();
      },
      release: () => guard?.set(id, false),
      hold: () => guard?.set(id, dirty),
    }),
    [guard, id, dirty],
  );
}
