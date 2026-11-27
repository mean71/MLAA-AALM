/** 이름에서 표지 글자를 만든다 — 한글은 첫 글자, 영문은 낱말 앞 글자 둘까지 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return '';
  }
  if (/^[A-Za-z]/.test(words[0])) {
    return words
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join('');
  }
  return [...words[0]][0];
}

/** 프로필 이미지 — 그림이 없으면 이름에서 만든 글자 표지 */
export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-full bg-tone-agent-bg text-md font-bold text-tone-agent-fg"
    >
      {initials(name)}
    </span>
  );
}
