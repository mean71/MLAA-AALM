import { cn } from '../../lib/cn';

/** 뼈대 — 불러오는 동안 자리를 지킨다. 읽어 주는 글은 부르는 쪽이 둔다 */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('skeleton block rounded-sm', className)} />;
}
