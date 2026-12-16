import { useId } from 'react';

/** 그림 보기의 고르기 하나 — 라디오 묶음(화살표 키로 옮겨 고른다) */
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
    <fieldset
      data-design-id={designId}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-md"
    >
      <legend className="float-left mr-1 text-text-muted">{label}</legend>
      {options.map((option) => (
        <label key={option} className="inline-flex cursor-pointer items-center gap-1">
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
          />
          {option}
        </label>
      ))}
    </fieldset>
  );
}
