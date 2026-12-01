import { expect, test } from 'vitest';
import { orgEntry } from './account-menu';

test('조직 관리 링크는 계정 종류가 아니라 조직 관리 권한으로 보이고, 들어갈 수 있는 첫 화면으로 간다', () => {
  // 조직 관리자 역할을 받은 업무 계정
  expect(orgEntry('작업', ['P-ACCOUNT-ISSUE', 'P-VIEW-META'])).toBe('/org/users');
  // 감사 보기만 받은 업무 계정 — 감사 로그로
  expect(orgEntry('작업', ['P-VIEW-META'])).toBe('/org/audit');
  // 권한이 없는 업무 계정 · 아직 모름
  expect(orgEntry('작업', [])).toBeNull();
  expect(orgEntry('소유자', undefined)).toBeNull();
  // 소유자 계정도 권한으로 판정한다
  expect(orgEntry('소유자', ['P-GRANT'])).toBe('/org/users');
  // 서비스 관리자 계정에는 조직 관리가 없다
  expect(orgEntry('서비스 관리자', ['P-GRANT'])).toBeNull();
});
