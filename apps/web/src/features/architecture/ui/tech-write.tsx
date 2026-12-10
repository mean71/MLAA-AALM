import { useState } from 'react';
import { Link } from 'react-router';

import type {
  ArchitectureStack,
  TechStackSelection,
} from '../../../shared/api/generated/types.gen';
import { Button } from '../../../shared/ui/base/button';
import { Skeleton } from '../../../shared/ui/base/skeleton';
import {
  createRecord,
  readLatestRecord,
  RecordEditor,
  saveRecord,
  useRecordWriteRefresh,
} from '../../foundation/records';
import { syncLinks, useStackRefresh } from '../api/links';
import { useDecisionList } from '../api/write';
import {
  catalogOf,
  DECISION_LINES,
  picked,
  sameItem,
  TECH_IDS,
  techInitial,
  techScreen,
  techShows,
  techValues,
  type CatalogEntry,
} from '../model/tech';

/** 고른 표준 항목의 안내 — 묶음 › 이름 · 구분 · 버전 · 따라온 까닭 */
function ItemInfo({ entry }: { entry: CatalogEntry }) {
  const { group, item } = entry;
  const level = item.followed_by
    ? `따라와서 꼭 적는 항목 — ${item.followed_by}`
    : item.level === '필수'
      ? '꼭 적는 항목'
      : item.level;
  return (
    <div
      data-design-id="PG-DSN-05:p-info"
      className="flex flex-col gap-1 rounded-md border border-surface-border p-3 text-md"
    >
      <b className="text-text-strong">
        {group} › {item.name}
      </b>
      <span className="text-text-default">
        {level}
        {item.version_required ? ' · 버전도 적음' : ''}
      </span>
      <span className="text-text-muted">{item.why}</span>
    </div>
  );
}

/** 기술 선택 하나 — 옆에서 보기 */
export function TechPeek({
  stack,
  selection,
  projectId,
  onEdit,
  onClose,
}: {
  stack: ArchitectureStack;
  selection: TechStackSelection;
  projectId: string;
  /** 쓰기 권한이 없으면 없음 */
  onEdit?: () => void;
  onClose: () => void;
}) {
  const catalog = catalogOf(stack);
  const entry = selection.std_item ? catalog.get(selection.std_item) : undefined;
  const app = stack.apps.find((one) => one.id === selection.app_id);
  const pairs: Array<[string, string | undefined, string?]> = [
    ['상태', selection.sel_state],
    ['해당 없음의 까닭', selection.na_reason],
    ['설명', selection.description],
    ['적용 앱', app ? app.title : '프로젝트 전체'],
    ['버전', selection.tech_ver ?? (selection.version_missing ? '버전 필요' : undefined)],
    ['버전 고정 방식', selection.pin],
    ['지원 종료일', selection.eol],
    ['라이선스', selection.license],
    ['쓰이는 요소', selection.used_by.map((used) => used.title).join(', ') || undefined],
  ];
  const base = '/projects/' + encodeURIComponent(projectId);
  return (
    <aside
      aria-label={selection.name}
      className="flex min-w-0 flex-col gap-3 rounded-card border border-surface-border bg-surface-raised p-4"
    >
      <div className="flex items-start gap-2">
        <h3 className="text-lg font-bold text-text-strong">
          <span className="mr-1 font-mono text-md text-text-muted">{selection.no}</span>
          {selection.name}
        </h3>
        <Button className="ml-auto" onClick={onClose}>
          닫기
        </Button>
      </div>
      {onEdit ? (
        <div>
          <Button data-design-id="PG-DSN-05:b-edit" onClick={onEdit}>
            편집
          </Button>
        </div>
      ) : null}
      {entry ? <ItemInfo entry={entry} /> : null}
      <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-md">
        {pairs
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-text-muted">{label}</dt>
              <dd className="[overflow-wrap:anywhere] text-text-default">{value}</dd>
            </div>
          ))}
      </dl>
      <section className="flex flex-col gap-2 text-md">
        <h4 className="font-semibold text-text-strong">근거 결정</h4>
        {selection.decisions.length ? (
          selection.decisions.map((basis) => (
            <div key={basis.link_id} className="flex flex-col gap-1">
              <Link
                to={base + '/decisions/' + encodeURIComponent(basis.id)}
                className="text-text-link underline"
              >
                <span className="font-mono text-sm">{basis.no}</span> {basis.title}
              </Link>
              {(
                [
                  ['PG-DSN-05:f-alt', '견준 대안', basis.options],
                  ['PG-DSN-05:f-why', '고른 까닭', basis.result ?? basis.context],
                ] as const
              ).map(([id, label, text]) => (
                <p key={id} data-design-id={id} className="whitespace-pre-wrap">
                  <span className="mr-2 text-text-muted">{label}</span>
                  {text ?? '결정에 아직 적지 않음'}
                </p>
              ))}
            </div>
          ))
        ) : (
          <p className="text-text-muted">근거 결정을 이으면 대안과 고른 까닭이 보입니다</p>
        )}
      </section>
    </aside>
  );
}

/** 기술 선택 쓰기 옆 패널 — 기술 선택은 요소 종류 「기술」인 아키텍처 요소이고, 근거 결정은 추적 링크로 잇는다 */
export function TechWritePanel({
  projectId,
  stack,
  selection,
  presetItem,
  onClose,
  onSaved,
}: {
  projectId: string;
  stack: ArchitectureStack;
  /** 없으면 새로 만들기 */
  selection?: TechStackSelection;
  /** 새로 만들 때 미리 고른 표준 항목 */
  presetItem?: string;
  onClose: () => void;
  /** 둘째 인자 — 저장은 됐지만 알릴 것(연결 실패) */
  onSaved: (id: string, warning?: string) => void;
}) {
  const refresh = useRecordWriteRefresh(projectId);
  const refreshStack = useStackRefresh();
  const decisions = useDecisionList(projectId);
  const catalog = catalogOf(stack);
  // 연 때의 값 — 저장하는 동안 조회가 새로 와도 처음 값은 바뀌지 않는다
  const [start] = useState(() =>
    selection
      ? techInitial(selection)
      : {
          'ael.sel_state': '정함',
          ...(presetItem ? { 'ael.std_item': presetItem } : {}),
        },
  );
  if (decisions.isPending)
    return (
      <div role="status" aria-label="불러오는 중" className="w-full p-4">
        <Skeleton className="h-40 w-full" />
      </div>
    );
  const rows = decisions.data?.items ?? [];
  const names = new Map<string, string>([
    ...[...catalog].map(([id, one]) => [id, `${one.group} › ${one.item.name}`] as const),
    ...stack.apps.map((app) => [app.id, `${app.no} ${app.title}`] as const),
  ]);
  const itemName = (id: unknown) => catalog.get(String(id ?? ''))?.item.name;
  return (
    <div className="min-w-0">
      <RecordEditor
        screen={techScreen(names)}
        afterName={(values) => {
          const entry = catalog.get(String(values['ael.std_item'] ?? ''));
          const others = sameItem(stack.selections, values, selection?.id);
          return (
            <>
              {entry ? <ItemInfo entry={entry} /> : null}
              {others.length ? (
                <p role="status" className="text-md text-tone-attention-fg">
                  같은 항목에 이미 있습니다 — {others.map((one) => one.name).join(', ')}
                </p>
              ) : null}
            </>
          );
        }}
        title={selection ? '기술 편집' : '기술 더하기'}
        nameLabel="제품 이름"
        nameFor={(values) => ({
          hidden: values['ael.sel_state'] === '해당 없음',
          fallback:
            values['ael.sel_state'] === '해당 없음' || values['ael.sel_state'] === '미정'
              ? (itemName(values['ael.std_item']) ?? values['ael.sel_state'])?.toString()
              : undefined,
        })}
        initialTitle={selection?.name}
        initialDescription={selection?.description}
        initialValues={start}
        baseVersion={selection?.version}
        readLatest={selection ? () => readLatestRecord(selection.id) : undefined}
        shows={(key, values) => techShows(key, values, catalog)}
        choices={{
          'ael.std_item': [...catalog].map(
            ([id, one]) => [id, `${one.group} › ${one.item.name}`] as const,
          ),
          'ael.parent': stack.apps.map((app) => [app.id, `${app.no} ${app.title}`] as const),
          [DECISION_LINES]: rows.map((row) => [row.id, `${row.no} ${row.title}`] as const),
        }}
        submitLabel="저장"
        designIds={{
          name: TECH_IDS.name,
          body: TECH_IDS.description,
          save: TECH_IDS.save,
          cancel: TECH_IDS.cancel,
        }}
        onClose={onClose}
        onSave={async (name, values, more) => {
          const draft = {
            title: name,
            values: techValues(values, catalog),
            description: more.description,
          };
          let id = selection?.id;
          let version: number;
          if (id && more.baseVersion !== undefined) {
            ({ version } = await saveRecord(
              id,
              more.baseVersion,
              draft,
              more.before,
              more.requestKey,
            ));
          } else {
            ({ id, version } = await createRecord(
              projectId,
              '아키텍처 요소',
              draft,
              more.requestKey,
            ));
          }
          const before = selection?.decisions.filter((basis) => basis.endable) ?? [];
          const chosen = picked(values, DECISION_LINES);
          let failed: string | undefined;
          try {
            await syncLinks(
              id,
              version,
              '근거',
              rows
                .filter(
                  (row) => chosen.includes(row.id) && !before.some((basis) => basis.id === row.id),
                )
                .map((row) => ({ id: row.id, version: row.version })),
              before.filter((basis) => !chosen.includes(basis.id)).map((basis) => basis.link_id),
            );
          } catch {
            failed = '저장했지만 근거 결정을 잇지 못했습니다 — 편집에서 다시 골라 주세요';
          }
          await refresh();
          await refreshStack();
          onSaved(id, failed);
        }}
      />
    </div>
  );
}
