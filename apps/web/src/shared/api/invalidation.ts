import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { INVALIDATION, type WriteOperation } from './invalidation.generated';

export type WriteScope = Readonly<{ project_id?: string; record_id?: string; account_id?: string }>;
const sdkId = (operation: string) =>
  operation.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

/** 생성 SDK 키를 유지하고, 생성 표의 엔티티 관계와 같은 범위만 다시 읽는다. */
export function shouldInvalidate(
  key: QueryKey,
  operations: readonly WriteOperation[],
  scope: WriteScope,
): boolean {
  const first = key[0] as
    { _id?: string; path?: Record<string, string>; query?: Record<string, string> } | undefined;
  if (
    !first?._id ||
    !operations.some((op) => INVALIDATION[op].some((read) => sdkId(read) === first._id))
  )
    return false;
  for (const [name, value] of Object.entries(scope)) {
    const target = first.path?.[name] ?? (name === 'project_id' ? first.query?.[name] : undefined);
    if (value && target && value !== target) return false;
  }
  return true;
}

export function useWriteInvalidation(
  operations: readonly WriteOperation[],
  scope: WriteScope = {},
) {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      predicate: (query) => shouldInvalidate(query.queryKey, operations, scope),
    });
}
