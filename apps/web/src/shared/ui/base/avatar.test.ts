import { expect, test } from 'vitest';
import { initials } from './avatar';

test('한글 이름은 첫 글자, 영문 이름은 낱말 앞 글자 둘', () => {
  expect(initials('정하람')).toBe('정');
  expect(initials('Owner Account')).toBe('OA');
  expect(initials('  ')).toBe('');
});
