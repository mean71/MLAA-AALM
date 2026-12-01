import { expect, test } from 'vitest';
import { recordPath } from './change-requests';

test('변경 요청의 대상 기록은 종류에 맞는 화면으로 연다', () => {
  expect(recordPath('p1', '요구', 'r1')).toBe('/projects/p1/requirements/r1');
  // 기능 영역은 상세 화면이 따로 없고 요구사항 목록의 목차에서 편집한다
  expect(recordPath('p1', '요구사항 문서', 'a1')).toBe('/projects/p1/requirements');
  // 여는 화면이 없는 종류는 링크를 두지 않는다
  expect(recordPath('p1', '테이블', 't1')).toBeNull();
});
