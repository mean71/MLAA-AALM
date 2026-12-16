import { describe, expect, it } from 'vitest';

/** 데이터 설계 화면의 소스(시험 파일 빼고) — 글자 그대로 */
const sources = import.meta.glob<string>(
  ['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!../**/*.test.tsx'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

/** 실무 표준 낱말로 바꾼 옛 낱말 — 바꾼 낱말 */
const OLD_WORDS: ReadonlyArray<readonly [string, string]> = [
  ['색인', '인덱스'],
  ['가리키는 컬럼', '참조 컬럼'],
  ['정의 글', 'DDL'],
  ['칸 역조회', '쓰는 곳 보기'],
  ['키와 제약', '키 · 제약'],
  ['값 필수', '필수(NOT NULL)'],
  ['들이기 확인', '초안으로 가져오기'],
  ['정의 파일 고르기', '파일 고르기'],
  ['스키마 비교', '설계 ↔ 실제 DB'],
  // 승인 목업 낱말(관계 모델)
  ['슈퍼타입', '상위 유형'],
  ['관계 목록', '관계 표'],
  ['표시 수준', '자세함'],
  ['물리 테이블 없음', '물리에 없음'],
];

/** 계약 값이라 남는 자리 — 기록 엔진의 종류 이름 「색인」(따옴표로 싼 값) */
const CONTRACT = /'색인'/g;

describe('[0048 5-7] 데이터 설계 낱말 — 실무 표준 용어', () => {
  it('소스를 읽었다', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
  });
  it.each(OLD_WORDS)('옛 낱말 「%s」가 화면 소스에 없다(→ %s)', (old) => {
    const found = Object.entries(sources)
      .filter(([, text]) => text.replace(CONTRACT, '').includes(old))
      .map(([path]) => path);
    expect(found).toEqual([]);
  });
});

describe('[0048 7-8] ERD 배치 — 위치를 저장하지 않고 분류와 규칙으로 배치', () => {
  it('설계 항목 목록에 배치 저장 · 자동 배치로 되돌리기가 없다', async () => {
    const list = (await import('../../../../design/screen-items.json')).default as {
      screens: { id: string; items: { id: string }[] }[];
    };
    const erd = list.screens.find((screen) => screen.id === 'PG-DSN-20');
    expect(erd).toBeDefined();
    const ids = erd?.items.map((item) => item.id) ?? [];
    expect(ids).not.toContain('b-pos');
    expect(ids).not.toContain('b-auto');
    expect(ids).toContain('d-erd');
  });
});
