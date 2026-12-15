import { expect, test } from 'vitest';
import { contactAddress, passkeyLossText } from './signup';

const NOTICE = ['운영: 시험 운영자(개인)', '문의: ask@mlaa.test', '제공 범위: 무료 시범 운영'].join(
  '\n',
);

test('운영 고지의 문의 줄에서 주소를 읽는다 — 그 줄이 없거나 주소가 없으면 없음', () => {
  expect(contactAddress(NOTICE)).toBe('ask@mlaa.test');
  expect(contactAddress('- **문의 주소**: 메일 ask@mlaa.test.')).toBe('ask@mlaa.test');
  expect(contactAddress('문의: https://mlaa.test/contact')).toBe('https://mlaa.test/contact');
  expect(contactAddress('운영: 시험 운영자\n담당 other@mlaa.test')).toBeNull();
  expect(contactAddress('문의: 준비 중')).toBeNull();
  expect(contactAddress('')).toBeNull();
  expect(contactAddress(undefined)).toBeNull();
});

test('패스키를 잃었을 때의 안내 — 문의 주소가 있으면 그 주소를, 없으면 공개 페이지를 가리킨다', () => {
  expect(passkeyLossText(NOTICE)).toBe(
    '패스키를 모두 잃으면 지금은 스스로 복구할 수 없습니다. 문의 주소(ask@mlaa.test)로 연락해 주세요',
  );
  for (const missing of [undefined, null, '', '운영: 시험 운영자']) {
    expect(passkeyLossText(missing)).toBe(
      '패스키를 모두 잃으면 지금은 스스로 복구할 수 없습니다. 공개 페이지의 문의 주소로 연락해 주세요',
    );
  }
});
