import { useState } from 'react';

import type {
  ArchitectureElement,
  TechStackSelection,
} from '../../../shared/api/generated/types.gen';
import { cn } from '../../../shared/lib/cn';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import { ErrorState } from '../../../shared/ui/state/state-panel';
import { TrashConfirm, trashSummary } from '../../foundation/records';
import { useTechStack, useViewWithTech } from '../api/architecture';
import { useCanWriteArchitecture } from '../api/write';
import { stackOf } from '../model/stack';
import { ElementWritePanel } from './element-write';
import { Segmented } from './segmented';
import { StackApps } from './stack-apps';
import { StackCatalog, type SelectionActions } from './stack-catalog';
import { StackCompare, StackTable } from './stack-tables';
import { TechPeek, TechWritePanel } from './tech-write';
import { useConditionParams } from '../../../shared/ui/list-conditions/use-condition-params';

const VIEWS = ['표준 항목', '앱별', '표', '대안 견줌'] as const;
type View = (typeof VIEWS)[number];

type Panel =
  | { mode: 'peek'; id: string }
  | { mode: 'edit'; id: string }
  | { mode: 'new'; item?: string }
  | { mode: 'element'; id: string };

/**
 * 기술 스택 · 선택 표 — 표준 항목(항목표의 묶음마다) · 앱별 · 표 · 대안 견줌. 꼭 적는 항목의 셈은 서버가 계산한다.
 * 기술 선택은 옆 패널에서 보고 적는다.
 */
export function ArchitectureStackPage({ projectId }: { projectId: string }) {
  const [params, setParams] = useConditionParams();
  const view: View = VIEWS.find((one) => one === params.get('view')) ?? '표준 항목';
  const query = useTechStack(projectId);
  const container = useViewWithTech(projectId, 'container');
  const deployment = useViewWithTech(projectId, 'deployment');
  const canWrite = useCanWriteArchitecture(projectId);
  const [only, setOnly] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [removing, setRemoving] = useState<TechStackSelection | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const stack = query.data;
  const open = (next: Panel) => {
    setNotice(null);
    setRemoving(null);
    setPanel(next);
  };
  const actions: SelectionActions = {
    peek: (selection) => open({ mode: 'peek', id: selection.id }),
    ...(canWrite
      ? {
          edit: (selection: TechStackSelection) => open({ mode: 'edit', id: selection.id }),
          remove: (selection: TechStackSelection) => {
            setNotice(null);
            setPanel(null);
            setRemoving(selection);
          },
          add: (item: string) => open({ mode: 'new', item }),
        }
      : {}),
  };
  const merged = new Map<string, ArchitectureElement>();
  for (const element of [...(container.data?.elements ?? []), ...(deployment.data?.elements ?? [])])
    merged.set(element.id, element);
  const apps = stackOf([...merged.values()]);
  const failed = query.isError || container.isError || deployment.isError;
  const ready = stack && container.data && deployment.data;
  const selected =
    panel && (panel.mode === 'peek' || panel.mode === 'edit')
      ? stack?.selections.find((one) => one.id === panel.id)
      : undefined;
  // 늦게 끝난 저장이 그 사이 연 다른 패널을 닫지 않는다 — 저장한 그 패널일 때만 닫는다
  const saved = (target: Panel | null, warning?: string) => {
    setPanel((current) => (current === target ? null : current));
    setNotice(warning ? { ok: false, text: warning } : { ok: true, text: '저장했습니다' });
  };
  const counts = stack?.counts;

  return (
    <div data-screen-id="PG-DSN-05">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 data-design-id="PG-DSN-05:title" className="text-xl font-bold text-text-strong">
          기술 스택 · 선택 표
        </h2>
        <Segmented
          label="보기"
          designId="PG-DSN-05:view"
          items={VIEWS.map((id) => ({ id, label: id }))}
          value={view}
          onChange={(next) => {
            const p = new URLSearchParams(params);
            if (next === '표준 항목') p.delete('view');
            else p.set('view', next);
            setParams(p, { replace: true });
            setOnly(false);
            setPanel(null);
          }}
        />
        {view === '대안 견줌' ? null : (
          <label className="flex items-center gap-2 text-md text-text-muted">
            빠진 것만
            <select
              data-design-id="PG-DSN-05:only"
              value={only ? 'only' : 'all'}
              onChange={(event) => setOnly(event.target.value === 'only')}
              className="rounded-md border border-surface-border-strong bg-surface-raised px-2 py-1 text-text-default"
            >
              <option value="all">전부</option>
              <option value="only">
                {view === '앱별' ? '기술이 빈 요소만' : '미정인 기술 선택'}
              </option>
            </select>
          </label>
        )}
        {canWrite && stack ? (
          <Button
            data-design-id="PG-DSN-05:b-add"
            className="ml-auto"
            onClick={() => open({ mode: 'new' })}
          >
            기술 더하기
          </Button>
        ) : null}
      </div>
      {view === '표준 항목' && counts ? (
        <p data-design-id="PG-DSN-05:sum" role="status" className="mb-3 text-md text-text-default">
          필수 {counts.required} 가운데 채움 {counts.filled} · 해당 없음 {counts.not_applicable} ·
          입력 필요 {counts.missing} · 버전 필요 {counts.version_missing}
        </p>
      ) : null}
      {view === '앱별' && ready ? (
        <p role="status" className="mb-3 text-md text-text-muted">
          요소 {apps.total} · 기술이 빈 요소 {apps.missing}
        </p>
      ) : null}
      {notice ? (
        <p
          role={notice.ok ? 'status' : 'alert'}
          className={cn('mb-3', notice.ok ? 'text-tone-success-fg' : 'text-tone-danger-fg')}
        >
          {notice.text}
        </p>
      ) : null}
      {removing ? (
        <div className="mb-3">
          <TrashConfirm
            projectId={projectId}
            targets={[
              {
                id: removing.id,
                no: removing.no,
                title: removing.name,
                version: removing.version,
              },
            ]}
            onCancel={() => setRemoving(null)}
            onDone={(results) => {
              setRemoving(null);
              void query.refetch();
              const summary = trashSummary(results);
              setNotice(
                summary.failed
                  ? { ok: false, text: summary.failed }
                  : { ok: true, text: summary.done ?? '' },
              );
            }}
          />
        </div>
      ) : null}
      {failed && !ready ? (
        <ErrorState
          error={query.error ?? container.error ?? deployment.error}
          title="기술 스택을 불러오지 못했습니다"
          onRetry={() => {
            void query.refetch();
            void container.refetch();
            void deployment.refetch();
          }}
        />
      ) : !ready ? (
        <div role="status" aria-label="불러오는 중">
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <div className={cn('grid gap-4', panel && 'desktop:grid-cols-[minmax(0,1fr)_22rem]')}>
          <div className="min-w-0">
            {view === '표준 항목' ? (
              <StackCatalog stack={stack} onlyUndecided={only} actions={actions} />
            ) : view === '앱별' ? (
              <StackApps
                stack={apps}
                onlyEmpty={only}
                onEdit={
                  canWrite ? (element) => open({ mode: 'element', id: element.id }) : undefined
                }
              />
            ) : view === '표' ? (
              <StackTable
                projectId={projectId}
                stack={stack}
                onlyUndecided={only}
                actions={actions}
              />
            ) : (
              <StackCompare projectId={projectId} stack={stack} actions={actions} />
            )}
          </div>
          {panel?.mode === 'peek' && selected ? (
            <TechPeek
              stack={stack}
              selection={selected}
              projectId={projectId}
              onEdit={canWrite ? () => open({ mode: 'edit', id: selected.id }) : undefined}
              onClose={() => setPanel(null)}
            />
          ) : panel?.mode === 'new' || (panel?.mode === 'edit' && selected) ? (
            <TechWritePanel
              key={panel.mode === 'edit' ? panel.id : `new-${panel.item ?? ''}`}
              projectId={projectId}
              stack={stack}
              selection={panel.mode === 'edit' ? selected : undefined}
              presetItem={panel.mode === 'new' ? panel.item : undefined}
              onClose={() => setPanel(null)}
              onSaved={(_, warning) => saved(panel, warning)}
            />
          ) : panel?.mode === 'element' ? (
            <ElementWritePanel
              key={panel.id}
              projectId={projectId}
              recordId={panel.id}
              onClose={() => setPanel(null)}
              onSaved={(_, warning) => saved(panel, warning)}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
