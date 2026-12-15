import { expect, test } from 'vitest';
import { REPORT_TABS, shortId, tabCounts, tabFilter } from './report-handling';

test('탭의 건수는 응답의 상태별 건수에서 — 열린 것은 닫힘이 아닌 것의 합, 모두는 합', () => {
  expect(
    tabCounts([
      { status: '접수됨', total: 3 },
      { status: '확인 중', total: 2 },
      { status: '답함', total: 1 },
      { status: '닫힘', total: 4 },
    ]),
  ).toEqual({ open: 6, 접수됨: 3, '확인 중': 2, 답함: 1, 닫힘: 4, all: 10 });
  // 빠진 상태는 0으로 센다
  expect(tabCounts([{ status: '닫힘', total: 2 }])).toEqual({
    open: 0,
    접수됨: 0,
    '확인 중': 0,
    답함: 0,
    닫힘: 2,
    all: 2,
  });
});

test('탭은 열린 것이 맨 앞이고, 조건은 상태 하나 — 모두는 조건 없음', () => {
  expect(REPORT_TABS).toEqual(['open', '접수됨', '확인 중', '답함', '닫힘', 'all']);
  expect(tabFilter('open')).toEqual(['status:열린 것']);
  expect(tabFilter('확인 중')).toEqual(['status:확인 중']);
  expect(tabFilter('all')).toBeUndefined();
});

test('보고 ID는 앞 8자로 보인다', () => {
  expect(shortId('019ac0de-0000-7000-8000-0000000000b1')).toBe('019ac0de');
});
