import { expect, test } from 'vitest';
import { plannedOpsScreens } from './planned';

test('서비스 관리 묶음만 고르고 묶음 이름의 앞머리를 뗀다 — 다 열린 묶음은 뺀다', () => {
  expect(
    plannedOpsScreens([
      { name: '요구', titles: ['요구사항 정의서'] },
      { name: '서비스 관리 — 가입·계정', titles: ['운영 제어·가입 초대'] },
      { name: '서비스 관리 — 조직 지원', titles: [] },
    ]),
  ).toEqual([{ name: '가입·계정', titles: ['운영 제어·가입 초대'] }]);
});

test('생성 자료의 서비스 관리 묶음을 읽는다', () => {
  const groups = plannedOpsScreens();
  expect(groups.length).toBeGreaterThan(0);
  expect(groups.every((group) => !group.name.startsWith('서비스 관리'))).toBe(true);
});
