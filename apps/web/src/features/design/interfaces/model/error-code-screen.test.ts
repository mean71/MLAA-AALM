import { describe, expect, it } from 'vitest';

import { checkErrorCode, CODE_KEY, codeOf, ERROR_CODE_SCREEN } from './error-code-screen';

const draft = (values: Record<string, unknown>) => ({ title: '', values });
const full = {
  'erc.code': 'stale_version',
  'erc.http': '409',
  'erc.message': '다른 저장이 있었습니다',
};

describe('오류 코드 화면 정의', () => {
  it('칸 넷 가운데 대응만 비워 둘 수 있다', () => {
    expect(ERROR_CODE_SCREEN.fields.map((field) => [field.key, !!field.required])).toEqual([
      ['erc.code', true],
      ['erc.http', true],
      ['erc.message', true],
      ['erc.action', false],
    ]);
  });

  it('이름을 묻지 않는다 — 코드 · HTTP 상태 · 보일 메시지가 차면 걸리는 칸이 없다', () => {
    expect(checkErrorCode(draft(full), [])).toEqual({});
  });

  it('빈 칸은 그 칸의 까닭으로 알린다(이름의 까닭은 내지 않는다)', () => {
    expect(Object.keys(checkErrorCode(draft({}), [])).sort()).toEqual([
      'erc.code',
      'erc.http',
      'erc.message',
    ]);
  });

  it('같은 코드가 이미 있으면 코드 칸에 알린다 — 대소문자 · 앞뒤 빈칸만 다른 것도 같다', () => {
    const found = checkErrorCode(draft({ ...full, 'erc.code': ' Stale_Version ' }), [
      'not_visible',
      'stale_version',
    ]);
    expect(found[CODE_KEY]).toContain('같은 코드가 이미 있습니다');
    expect(checkErrorCode(draft(full), ['not_visible'])).toEqual({});
  });

  it('글자 수를 넘으면 그 칸에 알린다', () => {
    const found = checkErrorCode(draft({ ...full, 'erc.http': '4'.repeat(51) }), []);
    expect(found['erc.http']).toContain('50자');
  });

  it('코드는 앞뒤 빈칸을 뗀다', () => {
    expect(codeOf(draft({ 'erc.code': '  a_b ' }))).toBe('a_b');
    expect(codeOf(draft({}))).toBe('');
  });
});
