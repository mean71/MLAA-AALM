import { useId } from 'react';

/** 그림 보기의 고르기 하나 — 이름 붙은 묶음 단추 꼴의 라디오(화살표 키로 옮겨 고른다). 찾기 줄 한 줄에 들도록 좁게 */
export function RadioRow<T extends string>({
  label,
  designId,
  options,
  value,
  onChange,
}: {
  label: string;
  designId: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset data-design-id={designId} className="inline-flex items-center gap-1 text-sm">
      <legend className="float-left mr-1 text-text-muted">{label}</legend>
      <span className="inline-flex overflow-hidden rounded-md border border-surface-border">
        {options.map((option) => (
          <label
            key={option}
            className="cursor-pointer border-l border-surface-border first:border-l-0"
          >
            <input
              type="radio"
              className="peer sr-only"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span className="inline-block px-2 py-1 whitespace-nowrap text-text-muted peer-checked:bg-state-selected peer-checked:font-semibold peer-checked:text-text-strong peer-focus-visible:outline-2 peer-focus-visible:outline-focus-ring">
              {option}
            </span>
          </label>
        ))}
      </span>
    </fieldset>
  );
}
