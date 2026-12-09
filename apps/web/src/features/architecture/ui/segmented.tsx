import { cn } from '../../../shared/lib/cn';

/** 둘 가운데 하나를 고르는 짧은 단추 줄 */
export function Segmented<Id extends string>({
  label,
  items,
  value,
  onChange,
  designId,
}: {
  label: string;
  items: ReadonlyArray<{ id: Id; label: string }>;
  value: Id;
  onChange: (id: Id) => void;
  designId?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-design-id={designId}
      className="inline-flex overflow-hidden rounded-md border border-surface-border-strong"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
          className={cn(
            'px-3 py-1 text-md whitespace-nowrap',
            item.id === value
              ? 'bg-brand-primary font-semibold text-brand-on-primary'
              : 'bg-surface-raised text-text-default hover:bg-state-hover',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
