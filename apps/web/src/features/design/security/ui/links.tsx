import { useState } from 'react';

import type { RecordView } from '../../../../shared/api/generated/types.gen';
import { HttpError } from '../../../../shared/api/http-error';
import { useWriteInvalidation } from '../../../../shared/api/invalidation';
import { Button } from '../../../../shared/ui/base/button';
import { SelectField } from '../../../../shared/ui/base/field';
import { labelOf } from '../../ui/kind-tab';
import { endLink, makeLink, type Link, type LinkKind } from '../api/links';

/**
 * 옆 패널의 이어진 것 — 목록, 하나 골라 [잇기], 줄마다 [끊기]. 저장과 따로 한 건씩이고 기록의 판은 그대로다.
 * 쓰기 판정과 판 확인은 출발 기록으로 하므로, 보는 기록이 상대 끝이면 reverse를 준다.
 */
export function LinkSection({
  title,
  record,
  kind,
  links,
  others,
  reverse = false,
  canWrite,
  emptyText,
  designId,
}: {
  title: string;
  record: RecordView;
  kind: LinkKind;
  links: readonly Link[];
  /** 이을 수 있는 상대(보는 기록의 반대 끝) */
  others: readonly RecordView[];
  /** 상대가 출발 기록이다(위협 패널에서 대응책을 잇기) */
  reverse?: boolean;
  canWrite: boolean;
  emptyText: string;
  designId?: string;
}) {
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const refresh = useWriteInvalidation(['post_trace_links', 'post_trace_links_trace_link_id_end']);
  const byId = new Map(others.map((other) => [other.id, other]));
  const mine = links
    .filter((link) => (reverse ? link.to : link.from) === record.id)
    .map((link) => ({ link, other: byId.get(reverse ? link.from : link.to) }))
    .filter((row): row is { link: Link; other: RecordView } => !!row.other);
  const taken = new Set(mine.map((row) => row.other.id));

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      await work();
      setPicked('');
    } catch (error) {
      setFailure(
        error instanceof HttpError && error.detail ? error.detail : '연결을 바꾸지 못했습니다',
      );
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  const add = () => {
    const other = byId.get(picked);
    if (!other) return;
    const [from, to] = reverse ? [other, record] : [record, other];
    void run(() => makeLink(from.id, to, kind));
  };

  return (
    <section aria-label={title} data-design-id={designId} className="flex flex-col gap-2">
      <h3 className="text-md font-semibold text-text-strong">
        {title} <span className="font-regular text-text-muted">{mine.length}</span>
      </h3>
      {mine.length ? (
        <ul className="flex flex-col gap-1">
          {mine.map(({ link, other }) => (
            <li key={link.id} className="flex items-center justify-between gap-2">
              <span>{labelOf(other)}</span>
              {canWrite ? (
                <Button
                  disabled={busy}
                  aria-label={labelOf(other) + ' 연결 끊기'}
                  onClick={() =>
                    void run(() => endLink(link.id, reverse ? other.version : record.version))
                  }
                >
                  끊기
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-md text-text-muted">{emptyText}</p>
      )}
      {canWrite ? (
        <div className="flex items-end gap-2">
          {/* 긴 이름이 있어도 고르기 칸이 옆 패널을 넘지 않는다 */}
          <div className="min-w-0 flex-1">
            <SelectField
              label={title + ' 고르기'}
              value={picked}
              onChange={(event) => setPicked(event.target.value)}
            >
              <option value="">고르기</option>
              {others
                .filter((other) => !taken.has(other.id) && other.id !== record.id)
                .map((other) => (
                  <option key={other.id} value={other.id}>
                    {labelOf(other)}
                  </option>
                ))}
            </SelectField>
          </div>
          <Button disabled={!picked || busy} aria-label={title + ' 잇기'} onClick={add}>
            잇기
          </Button>
        </div>
      ) : null}
      {failure ? (
        <p role="alert" className="text-tone-danger-fg">
          {failure}
        </p>
      ) : null}
    </section>
  );
}
