import { Button } from '../../../shared/ui/base/button';
import { Icon } from '../../../shared/ui/icon/icon';

/** 표 줄의 편집 · 삭제 — 삭제는 휴지통 아이콘, 이름은 대상까지 */
export function RowActions({
  name,
  onEdit,
  onDelete,
}: {
  name: string;
  onEdit: () => void;
  onDelete?: () => void;
}) {
  return (
    <span className="flex gap-1">
      <Button aria-label={`${name} 편집`} onClick={onEdit}>
        편집
      </Button>
      {onDelete ? (
        <Button aria-label={`${name} 삭제`} title="삭제" onClick={onDelete}>
          <Icon name="trash" size="sm" />
        </Button>
      ) : null}
    </span>
  );
}

/** 줄 지우기의 확인 — 창 없이 그 자리에서 한 번 */
export function DeleteConfirm({
  text,
  busy,
  request,
  onConfirm,
  onCancel,
}: {
  text: string;
  busy: boolean;
  /** 승인본이 있어 변경 요청으로 올리는가 */
  request: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="삭제 확인"
      className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-tone-warning-border bg-tone-warning-bg p-3"
    >
      <p className="text-md font-semibold text-text-strong">{text}</p>
      <span className="flex gap-2">
        <Button disabled={busy} onClick={onCancel}>
          취소
        </Button>
        <Button variant="danger" busy={busy} onClick={onConfirm}>
          {request ? '변경 요청으로 올리기' : '삭제'}
        </Button>
      </span>
    </div>
  );
}
