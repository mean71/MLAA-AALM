import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { HttpError } from '../../../shared/api/http-error';
import { useTheme } from '../../../shared/theme/use-theme';
import { Checkbox } from '../../../shared/ui/base/field';
import { StatusBadge } from '../../../shared/ui/base/status-badge';
import { Tabs } from '../../../shared/ui/base/tabs';
import { ErrorState, StatePanel } from '../../../shared/ui/state/state-panel';
import { useDrawingModel } from '../api/screens';
import type { DrawingModel } from '../drawing/model/drawing';
import { ScreenDrawing } from '../drawing/ui/screen-drawing';
import { componentRows, itemValue, screenName, stateTone } from '../model/screens';
import { ScreenDesignTables } from './screen-design-tables';

/**
 * 화면 상세 설계(읽기) — 머리(화면 번호와 이름 · 상태 · 작성 책임) · 본문 탭: 의도 · 자료에서 그린 화면 그림 · 구성요소 표 ·
 * 그 아래 동작 · 검증과 문구 · 상태 · 권한별 차이 표.
 * 그림의 번호와 표의 줄은 서로 오간다: 표 줄에서 Enter(또는 누름)면 그림의 그 번호가 강조되고 Esc로 풀린다, 그림의 번호를 누르면 표의 그 줄로 간다.
 */
export function ScreenDesignPage({ projectId, screenId }: { projectId: string; screenId: string }) {
  const model = useDrawingModel(screenId);
  const list = `/projects/${projectId}/design/screens`;
  if (model.isPending) {
    return (
      <p role="status" className="text-text-muted">
        화면 설계를 불러오는 중입니다
      </p>
    );
  }
  if (model.isError) {
    const missing = model.error instanceof HttpError && model.error.status === 404;
    return missing ? (
      <StatePanel
        title="없는 화면 설계"
        message={
          model.error instanceof HttpError && model.error.detail
            ? model.error.detail
            : '이 화면의 화면 설계를 찾을 수 없습니다'
        }
        actions={
          <Link className="text-text-link underline" to={list}>
            화면 목록으로
          </Link>
        }
      />
    ) : (
      <ErrorState
        error={model.error}
        onRetry={() => void model.refetch()}
        retrying={model.isFetching}
      />
    );
  }
  return <ScreenDesignBody projectId={projectId} model={model.data} list={list} />;
}

function ScreenDesignBody({
  projectId,
  model,
  list,
}: {
  projectId: string;
  model: DrawingModel;
  list: string;
}) {
  const { applied } = useTheme();
  const [showNumbers, setShowNumbers] = useState(true);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [tab, setTab] = useState<'body'>('body');
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const title = screenName(model.head);
  useEffect(() => {
    document.title = title;
  }, [title]);
  const rows = componentRows(model);
  const jobs = (model.head.purpose ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const toRow = (no: string) => {
    setHighlight(no);
    const row = rowRefs.current.get(no);
    row?.scrollIntoView?.({ block: 'nearest' });
    row?.focus();
  };
  const tabs = model.head.tabs;
  return (
    <div data-screen-id="PG-DSN-12" className="grid gap-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-surface-border pb-3">
        <h1 data-design-id="PG-DSN-12:title" className="text-2xl font-bold text-text-strong">
          {title}
        </h1>
        <span data-design-id="PG-DSN-12:status">
          <StatusBadge tone={stateTone(model.basis.state)}>{model.basis.state}</StatusBadge>
        </span>
        <span data-design-id="PG-DSN-12:owner" className="text-md text-text-muted">
          작성 책임 <span className="text-text-default">정하지 않음</span>
        </span>
        <Link
          data-design-id="PG-DSN-12:parent"
          className="ml-auto text-md text-text-link underline"
          to={list}
        >
          화면 목록으로
        </Link>
      </header>
      {tabs.length ? (
        <nav aria-label="함께 그린 탭" className="flex flex-wrap items-center gap-2 text-md">
          <span className="text-text-muted">탭</span>
          {tabs.map((t) =>
            t.current ? (
              <span key={t.id} aria-current="page" className="font-semibold text-text-strong">
                {t.ext_no || t.no} {t.title}
              </span>
            ) : (
              <Link
                key={t.id}
                className="text-text-link underline"
                to={`/projects/${projectId}/design/screens/${t.id}`}
              >
                {t.ext_no || t.no} {t.title}
              </Link>
            ),
          )}
        </nav>
      ) : null}
      <div data-design-id="PG-DSN-12:tabs">
        <Tabs
          label="화면 설계"
          items={[{ id: 'body', label: '본문' }]}
          value={tab}
          onChange={setTab}
        >
          <div className="grid gap-4">
            <section
              aria-label="의도"
              className="grid gap-3 rounded-md border border-surface-border bg-surface-raised p-4 tablet:grid-cols-2"
            >
              <div data-design-id="PG-DSN-12-T1:it-job">
                <p className="text-sm text-text-muted">하러 오는 일</p>
                {jobs.length > 1 ? (
                  <ol className="list-decimal space-y-0.5 pl-5 text-text-default">
                    {jobs.map((job, index) => (
                      <li key={index}>{job}</li>
                    ))}
                  </ol>
                ) : (
                  <p className="whitespace-pre-wrap text-text-default">{jobs[0] ?? '적지 않음'}</p>
                )}
              </div>
              <div data-design-id="PG-DSN-12-T1:it-done">
                <p className="text-sm text-text-muted">끝나면</p>
                <p className="whitespace-pre-wrap text-text-default">
                  {model.head.done || '적지 않음'}
                </p>
              </div>
            </section>
            <div className="grid gap-4">
              <section aria-label="화면 그림" className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-bold text-text-strong">화면 그림</h2>
                  <label
                    data-design-id="PG-DSN-12-T1:width"
                    className="flex items-center gap-2 text-sm text-text-muted"
                  >
                    화면 폭
                    <select
                      className="input h-8 rounded-md border border-surface-border-strong bg-surface-raised px-2 text-text-strong"
                      value="PC"
                      onChange={() => undefined}
                    >
                      <option value="PC">PC</option>
                    </select>
                  </label>
                  <span data-design-id="PG-DSN-12-T1:nums">
                    <Checkbox
                      label="번호 보이기"
                      checked={showNumbers}
                      onChange={(event) => setShowNumbers(event.target.checked)}
                    />
                  </span>
                </div>
                <ScreenDrawing
                  model={model}
                  showNumbers={showNumbers}
                  highlight={highlight}
                  onNumber={toRow}
                  theme={applied === 'dark' ? 'dark' : 'light'}
                />
              </section>
              <section aria-label="구성요소" className="min-w-0">
                <h2 className="mb-2 text-lg font-bold text-text-strong">
                  구성요소 {rows.filter((r) => !r.group).length}
                </h2>
                {rows.length ? (
                  <div className="overflow-x-auto rounded-md border border-table-border">
                    <table data-design-id="PG-DSN-12-T1:t-items" className="w-full text-sm">
                      <caption className="sr-only">
                        구성요소 표 — 줄에서 Enter를 누르면 화면 그림의 그 번호가 강조되고 Esc로
                        풀립니다
                      </caption>
                      <thead className="bg-table-header-bg text-left text-text-strong">
                        <tr>
                          <th scope="col" className="whitespace-nowrap px-2 py-2">
                            번호
                          </th>
                          <th scope="col" className="px-2 py-2">
                            이름
                          </th>
                          <th scope="col" className="whitespace-nowrap px-2 py-2">
                            유형
                          </th>
                          <th scope="col" className="px-2 py-2">
                            값
                          </th>
                          <th scope="col" className="whitespace-nowrap px-2 py-2">
                            필수
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => {
                          const no = row.group ? row.area.no : row.item.no;
                          const selected = highlight === no;
                          return (
                            <tr
                              key={(row.group ? 'a' : 'i') + no}
                              ref={(el) => {
                                if (el) rowRefs.current.set(no, el);
                                else rowRefs.current.delete(no);
                              }}
                              tabIndex={0}
                              aria-selected={selected}
                              data-row-no={no}
                              className={`cursor-pointer border-t border-table-border focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                                selected
                                  ? 'bg-state-selected'
                                  : row.group
                                    ? 'bg-surface-sunken'
                                    : 'hover:bg-table-row-hover'
                              }`}
                              onClick={() => setHighlight(selected ? null : no)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  setHighlight(no);
                                } else if (event.key === 'Escape') {
                                  setHighlight(null);
                                }
                              }}
                            >
                              <td className="whitespace-nowrap px-2 py-2 font-mono">{no}</td>
                              {row.group ? (
                                <td
                                  colSpan={4}
                                  className="px-2 py-2 font-semibold text-text-strong"
                                >
                                  {row.area.name}
                                </td>
                              ) : (
                                <>
                                  <td className="min-w-24 px-2 py-2 text-text-strong">
                                    {row.item.name}
                                  </td>
                                  <td className="whitespace-nowrap px-2 py-2 text-text-muted">
                                    {row.item.ui_type || '적지 않음'}
                                  </td>
                                  <td className="px-2 py-2">{itemValue(row.item)}</td>
                                  <td className="whitespace-nowrap px-2 py-2">
                                    {row.item.required ? '필수' : ''}
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-text-muted">구성요소가 아직 없습니다</p>
                )}
                <p role="status" className="sr-only">
                  {highlight ? `구성요소 ${highlight}을 그림에서 강조함` : ''}
                </p>
              </section>
            </div>
            <ScreenDesignTables model={model} onItem={toRow} />
          </div>
        </Tabs>
      </div>
    </div>
  );
}
