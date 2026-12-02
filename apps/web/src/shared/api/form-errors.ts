import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import { HttpError } from './http-error';

/** JSON Pointer 원천 칸을 양식 칸에 대응한다. 별표는 0부터 시작하는 배열 위치 하나다. */
export function formField(field: string, mapping: Readonly<Record<string, string>>): string | null {
  const decode = (value: string) =>
    value.startsWith('/')
      ? value
          .slice(1)
          .split('/')
          .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
      : [value];
  const parts = decode(field);
  for (const [source, target] of Object.entries(mapping)) {
    const pattern = decode(source);
    const indexes: string[] = [];
    if (
      pattern.length !== parts.length ||
      !pattern.every((part, i) =>
        part === '*' ? /^\d+$/.test(parts[i]) && !!indexes.push(parts[i]) : part === parts[i],
      )
    )
      continue;
    let index = 0;
    return target.replace(/\*/g, () => indexes[index++]);
  }
  return null;
}

/** 모르는 경로는 특정 칸에 붙이지 않는다. 화면 위 실패 안내는 호출한 양식이 보존한다. */
export function applyFormErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  mapping: Readonly<Record<string, FieldPath<T>>>,
): number {
  if (!(error instanceof HttpError)) return 0;
  let count = 0;
  for (const item of error.errors) {
    const field = formField(item.field, mapping);
    if (!field) continue;
    setError(field as FieldPath<T>, {
      type: 'server',
      message: item.message ?? '입력값을 확인해 주세요',
    });
    count++;
  }
  return count;
}
