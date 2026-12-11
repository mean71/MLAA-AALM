import { describe, expect, test } from 'vitest';
import { fileSummary, findModules, moduleRows, moduleValues, moreText } from './module-spec';

const element = (id: string, title: string, values: Record<string, unknown>) => ({
  id,
  no: 'AEL-' + id,
  title,
  field_values: values,
});

describe('모듈 명세 모델', () => {
  const elements = [
    element('1', '서버 앱', { 'ael.kind': '컨테이너' }),
    element('2', '설계', {
      'ael.kind': '컴포넌트',
      'ael.comp_kind': '묶음 폴더',
      'ael.parent': '1',
    }),
    element('3', '상세 설계', {
      'ael.kind': '컴포넌트',
      'ael.comp_kind': '모듈',
      'ael.parent': '2',
      'ael.folder': 'detailed',
    }),
    element('4', '감사', { 'ael.kind': '컴포넌트', 'ael.comp_kind': '모듈', 'ael.parent': '1' }),
    element('5', '예외', { 'ael.kind': '컴포넌트', 'ael.comp_kind': '예외 폴더' }),
    element('6', '서비스', { 'ael.kind': '계층', 'ael.comp_kind': '모듈' }),
  ];

  test('모듈만 고르고 묶음은 부모가 묶음 폴더일 때만', () => {
    const rows = moduleRows(elements);
    expect(rows.map((r) => r.name)).toEqual(['상세 설계', '감사']);
    expect(rows[0]).toMatchObject({ folder: 'detailed', group: '설계' });
    expect(rows[1]).toMatchObject({ folder: '', group: '' });
  });

  test('번호 · 이름 · 폴더로 찾는다', () => {
    const rows = moduleRows(elements);
    expect(findModules(rows, ' DETAIL ').map((r) => r.id)).toEqual(['3']);
    expect(findModules(rows, 'AEL-4').map((r) => r.id)).toEqual(['4']);
    expect(findModules(rows, '')).toHaveLength(2);
  });

  test('파일 요약 — 종류가 빈 것은 종류 미정, 없으면 프로그램 없음', () => {
    expect(fileSummary(0, [])).toBe('프로그램 없음');
    expect(
      fileSummary(3, [
        { kind: '서비스', count: 2 },
        { kind: '', count: 1 },
      ]),
    ).toBe('프로그램 3 — 서비스 2 · 종류 미정 1');
  });

  test('끊긴 목록의 끝 글', () => {
    expect(moreText(50, 50, '인터페이스 설계')).toBe('');
    expect(moreText(53, 50, '인터페이스 설계')).toBe('… 더 3건 — 인터페이스 설계에서 봅니다');
  });

  test('저장할 값 — 다른 칸은 두고 책임 · 명세 글만, 비우면 뺀다', () => {
    const before = { 'ael.kind': '컴포넌트', 'ael.resp': '옛 책임', 'ael.spec': '옛 글' };
    expect(moduleValues(before, '새 책임', '  ')).toEqual({
      'ael.kind': '컴포넌트',
      'ael.resp': '새 책임',
    });
    expect(before['ael.spec']).toBe('옛 글');
  });
});
