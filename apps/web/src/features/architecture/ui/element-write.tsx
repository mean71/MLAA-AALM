import { useState } from 'react';

import type { ArchitectureElement } from '../../../shared/api/generated/types.gen';
import { SelectField } from '../../../shared/ui/base/field';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
} from '../../foundation/records';
import { useTechStack } from '../api/architecture';
import { syncLinks, useStackRefresh } from '../api/links';
import { useAllElements } from '../api/write';
import { LINK_FIELD, picked } from '../model/tech';
import {
  carryValues,
  ELEMENT_IDS,
  ELEMENT_KINDS,
  elementDefaults,
  elementScreen,
  isElementKind,
  RUN_LINES,
  TECH_LINES,
  type ElementKind,
} from '../model/write-screens';
import { fieldProblem, WithRecord } from './write-parts';

/** 놓인 곳으로 고를 수 있는 배포 노드 — 자기와 자기 아래의 노드는 뺀다(놓인 곳이 돌고 돌지 않게) */
function parentChoices(
  elements: readonly ArchitectureElement[],
  selfId: string | undefined,
): Array<readonly [string, string]> {
  const parentOf = new Map(elements.map((element) => [element.id, element.parent_id]));
  const below = (id: string): boolean => {
    for (let at = parentOf.get(id), hops = 0; at && hops < 50; at = parentOf.get(at), hops++)
      if (at === selfId) return true;
    return false;
  };
  return elements
    .filter(
      (element) => element.kind === '배포 노드' && element.id !== selfId && !below(element.id),
    )
    .map((element) => [element.id, `${element.no} ${element.title}`.trim()] as const);
}

/**
 * 아키텍처 요소 쓰기 옆 패널 — 종류를 먼저 고르면 그 종류의 칸만 나온다(공통 편집 틀에 종류마다의 화면 정의를 넣어 연다).
 * 종류를 바꾸면 양식을 새로 열고, 새 종류에 없는 칸의 값은 저장할 때 버려진다.
 * 같은 이름의 요소 · 둘째 대상 시스템은 저장 전에 막는다.
 */
export function ElementWritePanel({
  projectId,
  recordId,
  initialKind,
  onClose,
  onSaved,
}: {
  projectId: string;
  /** 없으면 새로 만들기 */
  recordId?: string;
  /** 새로 만들 때 미리 고를 종류 */
  initialKind?: ElementKind;
  onClose: () => void;
  /** 둘째 인자 — 저장은 됐지만 알릴 것(연결 실패) */
  onSaved: (id: string, warning?: string) => void;
}) {
  const stack = useTechStack(projectId);
  if (stack.isPending)
    return (
      <div role="status" aria-label="불러오는 중" className="w-full p-4">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  return (
    <WithRecord recordId={recordId} failure="고칠 요소를 불러오지 못했습니다">
      {(record) => (
        <ElementForm
          projectId={projectId}
          recordId={recordId}
          record={record}
          initialKind={initialKind}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </WithRecord>
  );
}

function ElementForm({
  projectId,
  recordId,
  record,
  initialKind,
  onClose,
  onSaved,
}: {
  projectId: string;
  recordId?: string;
  record: object | undefined;
  initialKind?: ElementKind;
  onClose: () => void;
  onSaved: (id: string, warning?: string) => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const refreshStack = useStackRefresh();
  const stack = useTechStack(projectId).data;
  const { elements } = useAllElements(projectId);
  const start = recordId ? snapshotOf(record) : undefined;
  const savedKind = start?.values['ael.kind'];
  const [kind, setKind] = useState<ElementKind>(
    isElementKind(savedKind) ? savedKind : (initialKind ?? '컨테이너'),
  );
  const names = new Map(elements.map((e) => [e.id, `${e.no} ${e.title}`.trim()]));
  // 이 요소에 지금 이어진 기술 선택과 올라가는 컨테이너 — 연 때의 것을 처음 값으로 둔다
  const [linked] = useState(() => ({
    tech: (stack?.selections ?? []).flatMap((selection) =>
      selection.used_by
        .filter((used) => used.id === recordId)
        .map((used) => ({ id: selection.id, link: used.link_id })),
    ),
    runs: (stack?.placements ?? [])
      .filter((placement) => placement.node_id === recordId)
      .map((placement) => ({ id: placement.container_id, link: placement.link_id })),
  }));
  const lines = (list: ReadonlyArray<{ id: string }>) =>
    list.map(({ id }) => ({ [LINK_FIELD]: id, client_line_key: 'k-' + id }));
  const initial = {
    ...(start ? carryValues(kind, start.values) : elementDefaults(kind)),
    [TECH_LINES]: lines(linked.tech),
    [RUN_LINES]: lines(linked.runs),
  };
  // 고를 수 있는 것은 정함 · 조건부인 선택 — 이미 이어진 것은 상태가 바뀌었어도 남긴다
  const techChoices = (stack?.selections ?? [])
    .filter(
      (selection) =>
        selection.sel_state === '정함' ||
        selection.sel_state === '조건부' ||
        linked.tech.some((one) => one.id === selection.id),
    )
    .map((selection) => {
      const version = selection.tech_ver ? ' ' + selection.tech_ver : '';
      return [selection.id, selection.name + version] as const;
    });
  const title = recordId ? '요소 편집' : '요소 더하기';
  return (
    <RecordEditor
      afterName={(values) => (
        <>
          <SelectField
            data-design-id={ELEMENT_IDS.kind}
            label="종류"
            value={kind}
            onChange={(event) => {
              if (isElementKind(event.target.value)) setKind(event.target.value);
            }}
          >
            {ELEMENT_KINDS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </SelectField>
          {(kind === '컨테이너' || kind === '배포 노드') && values['ael.tech'] ? (
            <p className="text-md text-text-muted">
              글로 적어 둔 기술: {String(values['ael.tech'])} — 아래에서 하나라도 고르면 고른 이름이
              보입니다
            </p>
          ) : null}
        </>
      )}
      screen={elementScreen(kind, names)}
      title={title}
      initialTitle={start?.title}
      initialValues={initial}
      initialDescription={start?.description}
      baseVersion={recordId ? (record as { version?: number } | undefined)?.version : undefined}
      readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
      choices={{
        'ael.parent': parentChoices(elements, recordId),
        [TECH_LINES]: techChoices,
        [RUN_LINES]: elements
          .filter((element) => element.kind === '컨테이너')
          .map((element) => [element.id, `${element.no} ${element.title}`.trim()] as const),
      }}
      submitLabel="저장"
      designIds={{
        heading: ELEMENT_IDS.title,
        name: ELEMENT_IDS.name,
        body: ELEMENT_IDS.desc,
        save: ELEMENT_IDS.save,
        cancel: ELEMENT_IDS.cancel,
      }}
      onClose={onClose}
      onSave={async (name, values, more) => {
        const others = elements.filter((element) => element.id !== recordId);
        if (others.some((element) => element.title.trim() === name))
          throw fieldProblem('/title', '같은 이름의 요소가 있습니다');
        if (kind === '대상 시스템' && others.some((element) => element.kind === '대상 시스템'))
          throw fieldProblem('/title', '대상 시스템이 이미 있습니다');
        const draft = {
          title: name,
          // 고른 종류에 없는 칸은 버린다. 대상 시스템은 지금 있는 것이라 늘 「현행」
          values: {
            ...carryValues(kind, values),
            ...(kind === '대상 시스템' ? { 'ael.phase': '현행' } : {}),
          },
          description: more.description,
        };
        const made =
          recordId && more.baseVersion !== undefined
            ? {
                id: recordId,
                ...(await saveRecord(
                  recordId,
                  more.baseVersion,
                  draft,
                  more.before,
                  more.requestKey,
                )),
              }
            : await createRecord(projectId, '아키텍처 요소', draft, more.requestKey);
        let failed: string | undefined;
        try {
          // 고른 기술 선택과 올라가는 컨테이너는 이 요소에서 나가는 연결 「관련」으로 둔다
          const targets = [
            ...(kind === '컨테이너' || kind === '배포 노드'
              ? [{ name: TECH_LINES, before: linked.tech }]
              : []),
            ...(kind === '배포 노드' ? [{ name: RUN_LINES, before: linked.runs }] : []),
          ];
          const versions = new Map([
            ...elements.map((element) => [element.id, element.version] as const),
            ...(stack?.selections ?? []).map((one) => [one.id, one.version] as const),
          ]);
          for (const { name, before } of targets) {
            const chosen = picked(values, name);
            await syncLinks(
              made.id,
              made.version,
              '관련',
              chosen
                .filter((to) => !before.some((one) => one.id === to))
                .map((to) => ({ id: to, version: versions.get(to) ?? 1 })),
              before.filter((one) => !chosen.includes(one.id)).map((one) => one.link),
            );
          }
        } catch {
          failed = '저장했지만 고른 연결을 다 잇지 못했습니다 — 편집에서 다시 골라 주세요';
        }
        await refresh();
        await refreshStack();
        onSaved(made.id, failed);
      }}
    />
  );
}
