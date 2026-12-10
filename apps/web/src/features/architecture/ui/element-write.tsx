import { useState } from 'react';

import type { ArchitectureElement } from '../../../shared/api/generated/types.gen';
import { SelectField } from '../../../shared/ui/base/field';
import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  snapshotOf,
  useRecordWriteRefresh,
} from '../../foundation/records';
import { useAllElements } from '../api/write';
import {
  carryValues,
  ELEMENT_IDS,
  ELEMENT_KINDS,
  elementDefaults,
  elementScreen,
  isElementKind,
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
  onSaved: (id: string) => void;
}) {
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
  onSaved: (id: string) => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const { elements } = useAllElements(projectId);
  const start = recordId ? snapshotOf(record) : undefined;
  const savedKind = start?.values['ael.kind'];
  const [kind, setKind] = useState<ElementKind>(
    isElementKind(savedKind) ? savedKind : (initialKind ?? '컨테이너'),
  );
  const names = new Map(elements.map((e) => [e.id, `${e.no} ${e.title}`.trim()]));
  const initial = start ? carryValues(kind, start.values) : elementDefaults(kind);
  const title = recordId ? '요소 고치기' : '요소 더하기';
  return (
    <RecordEditor
      afterName={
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
      }
      screen={elementScreen(kind, names)}
      title={title}
      initialTitle={start?.title}
      initialValues={initial}
      initialDescription={start?.description}
      baseVersion={recordId ? (record as { version?: number } | undefined)?.version : undefined}
      readLatest={recordId ? () => readLatestRecord(recordId) : undefined}
      choices={{ 'ael.parent': parentChoices(elements, recordId) }}
      submitLabel="저장"
      designIds={{ name: ELEMENT_IDS.name, save: ELEMENT_IDS.save, cancel: ELEMENT_IDS.cancel }}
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
        if (recordId && more.baseVersion !== undefined) {
          await saveRecord(recordId, more.baseVersion, draft, more.before, more.requestKey);
          await refresh();
          onSaved(recordId);
        } else {
          const made = await createRecord(projectId, '아키텍처 요소', draft, more.requestKey);
          await refresh();
          onSaved(made.id);
        }
      }}
    />
  );
}
