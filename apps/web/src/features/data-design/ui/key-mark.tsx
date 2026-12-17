/**
 * 키 표지 — PK · FK · PK+FK. 그림 상자의 키 표지와 같은 색: 기본 키는 검토(주황) 톤, 외래 키는 진행(파랑) 톤.
 * 키가 아니면 아무것도 그리지 않는다. 색만으로 가르지 않게 글(PK · FK)이 함께 있다
 */
export function KeyMark({ role }: { role: string | undefined }) {
  if (!role) return null;
  const parts = role === 'PK+FK' ? ['PK', 'FK'] : [role];
  return (
    <span className="inline-flex gap-0.5 whitespace-nowrap">
      {parts.map((part) => (
        <i
          key={part}
          className={
            'rounded-sm px-1 font-mono text-xs font-bold not-italic ' +
            (part === 'PK'
              ? 'bg-tone-review-bg text-tone-review-fg'
              : 'bg-tone-progress-bg text-tone-progress-fg')
          }
        >
          {part}
        </i>
      ))}
    </span>
  );
}
