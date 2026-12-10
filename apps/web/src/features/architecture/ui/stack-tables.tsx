import { useState } from 'react';
import { Link } from 'react-router';

import type {
  ArchitectureStack,
  TechStackSelection,
} from '../../../shared/api/generated/types.gen';
import { Button } from '../../../shared/ui/base/button';
import { TextField } from '../../../shared/ui/base/field';
import { catalogOf } from '../model/tech';
import { SelectionButtons, type SelectionActions } from './stack-catalog';

const CELL =
  'border-b border-surface-divider px-3 py-2 align-top break-keep [overflow-wrap:anywhere]';
const HEAD =
  'border-b border-surface-border bg-table-header-bg px-3 py-2 text-left font-semibold whitespace-nowrap';
const SIZE = 50;

/** 항목표의 묶음 · 항목 차례, 그 밖의 것은 뒤 */
function ordered(stack: ArchitectureStack): TechStackSelection[] {
  const at = new Map([...catalogOf(stack).keys()].map((id, index) => [id, index]));
  return [...stack.selections].sort(
    (a, b) =>
      (at.get(a.std_item ?? '') ?? at.size) - (at.get(b.std_item ?? '') ?? at.size) ||
      a.name.localeCompare(b.name, 'ko'),
  );
}

function Basis({ projectId, selection }: { projectId: string; selection: TechStackSelection }) {
  const base = `/projects/${encodeURIComponent(projectId)}/decisions/`;
  return (
    <ul>
      {selection.decisions.map((basis) => (
        <li key={basis.link_id}>
          <Link to={base + encodeURIComponent(basis.id)} className="text-text-link underline">
            <span className="font-mono text-sm">{basis.no}</span> {basis.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const joined = (texts: Array<string | undefined>) => texts.filter(Boolean).join(' / ');

const HEADS = [
  '묶음',
  '표준 항목',
  '적용 범위',
  '고른 기술',
  '설명',
  '적용 버전',
  '버전 고정 방식',
  '지원 종료일',
  '라이선스',
  '상태',
  '견준 대안',
  '고른 까닭',
  '근거 결정',
  '쓰이는 요소',
];

/** 표 보기 — 한 줄에 기술 선택 하나. 찾고 한꺼번에 본다 */
export function StackTable({
  projectId,
  stack,
  onlyUndecided,
  actions,
}: {
  projectId: string;
  stack: ArchitectureStack;
  onlyUndecided: boolean;
  actions: SelectionActions;
}) {
  const [find, setFind] = useState('');
  const [page, setPage] = useState(1);
  const catalog = catalogOf(stack);
  const apps = new Map(stack.apps.map((app) => [app.id, app.title]));
  const text = find.trim().toLowerCase();
  const rows = ordered(stack).filter((selection) => {
    if (onlyUndecided && selection.sel_state !== '미정') return false;
    const entry = catalog.get(selection.std_item ?? '');
    return (
      !text ||
      [selection.name, selection.description, entry?.group, entry?.item.name]
        .join(' ')
        .toLowerCase()
        .includes(text)
    );
  });
  const pages = Math.max(1, Math.ceil(rows.length / SIZE));
  const at = Math.min(page, pages);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          label="찾기"
          value={find}
          onChange={(event) => {
            setFind(event.target.value);
            setPage(1);
          }}
        />
        <span role="status" className="text-md text-text-muted">
          찾은 수 {rows.length}
        </span>
      </div>
      <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
        <table
          data-design-id="PG-DSN-05:t-list"
          className="w-full min-w-[90rem] border-collapse text-md"
        >
          <caption className="sr-only">기술 선택 표</caption>
          <thead>
            <tr>
              {HEADS.map((name) => (
                <th key={name} scope="col" className={HEAD}>
                  {name}
                </th>
              ))}
              <th scope="col" className={HEAD}>
                <span className="sr-only">줄 동작</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.slice((at - 1) * SIZE, at * SIZE).map((selection) => {
                const entry = catalog.get(selection.std_item ?? '');
                return (
                  <tr key={selection.id}>
                    <td className={CELL}>{entry?.group}</td>
                    <td className={CELL}>{entry?.item.name ?? '그 밖의 기술 선택'}</td>
                    <td className={CELL}>{apps.get(selection.app_id ?? '') ?? '프로젝트 전체'}</td>
                    <td className={CELL + ' min-w-40'}>
                      <button
                        type="button"
                        className="text-left font-semibold text-text-link underline"
                        onClick={() => actions.peek(selection)}
                      >
                        {selection.sel_state === '해당 없음' ? '해당 없음' : selection.name}
                      </button>
                    </td>
                    <td className={CELL}>{selection.description}</td>
                    <td className={CELL}>
                      {selection.tech_ver ?? (selection.version_missing ? '버전 필요' : '')}
                    </td>
                    <td className={CELL}>{selection.pin}</td>
                    <td className={CELL}>{selection.eol}</td>
                    <td className={CELL}>{selection.license}</td>
                    <td className={CELL}>{selection.sel_state}</td>
                    <td className={CELL}>{joined(selection.decisions.map((d) => d.options))}</td>
                    <td className={CELL}>
                      {selection.na_reason ??
                        joined(selection.decisions.map((d) => d.result ?? d.context))}
                    </td>
                    <td className={CELL}>
                      <Basis projectId={projectId} selection={selection} />
                    </td>
                    <td className={CELL}>
                      {selection.used_by.map((used) => used.title).join(', ')}
                    </td>
                    <td className={CELL}>
                      <SelectionButtons selection={selection} actions={actions} />
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={HEADS.length + 1} className={CELL + ' py-4 text-text-muted'}>
                  {stack.selections.length
                    ? '조건에 맞는 기술 선택이 없습니다'
                    : '기술 선택이 아직 없습니다'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className="flex items-center gap-2 text-md">
          <Button disabled={at === 1} onClick={() => setPage(at - 1)}>
            앞 쪽
          </Button>
          <span>
            {at} / {pages}
          </span>
          <Button disabled={at === pages} onClick={() => setPage(at + 1)}>
            다음 쪽
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** 대안 견줌 — 근거 결정을 이은 선택마다 고른 기술 · 결정의 선택지 · 고른 까닭 */
export function StackCompare({
  projectId,
  stack,
  actions,
}: {
  projectId: string;
  stack: ArchitectureStack;
  actions: SelectionActions;
}) {
  const catalog = catalogOf(stack);
  const rows = ordered(stack).filter((selection) => selection.decisions.length);
  if (!rows.length)
    return (
      <p className="rounded-card border border-surface-border bg-surface-raised p-6 text-text-default">
        근거 결정을 이은 기술 선택이 없습니다 — 기술 편집에서 근거 결정을 고르면 여기에서 대안을
        견줍니다
      </p>
    );
  return (
    <div className="overflow-x-auto rounded-card border border-surface-border bg-surface-raised">
      <table
        data-design-id="PG-DSN-05:mx-alt"
        className="w-full min-w-[60rem] border-collapse text-md"
      >
        <caption className="sr-only">대안 견줌 — 행은 표준 항목</caption>
        <thead>
          <tr>
            {['표준 항목', '고른 기술', '견준 대안', '고른 까닭', '근거 결정'].map((name) => (
              <th key={name} scope="col" className={HEAD}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((selection) => (
            <tr key={selection.id}>
              <th scope="row" className={CELL + ' text-left font-semibold text-text-strong'}>
                {catalog.get(selection.std_item ?? '')?.item.name ?? '그 밖의 기술 선택'}
              </th>
              <td className={CELL}>
                <button
                  type="button"
                  className="text-left text-text-link underline"
                  onClick={() => actions.peek(selection)}
                >
                  {selection.name}
                </button>
              </td>
              <td className={CELL + ' whitespace-pre-wrap'}>
                {joined(selection.decisions.map((d) => d.options)) || '결정에 아직 적지 않음'}
              </td>
              <td className={CELL + ' whitespace-pre-wrap'}>
                {joined(selection.decisions.map((d) => d.result ?? d.context)) ||
                  '결정에 아직 적지 않음'}
              </td>
              <td className={CELL}>
                <Basis projectId={projectId} selection={selection} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
