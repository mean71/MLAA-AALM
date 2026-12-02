import { describe, expect, it } from 'vitest';
import { checkDraft, serviceToday, versionState, type LegalDraft } from './legal';

const draft: LegalDraft = {
  kind: '이용약관',
  effectiveDate: '2026-12-02',
  summary: '첫 본문',
  body: '제1조',
};

describe('고지 문서 양식', () => {
  it('서비스 날짜는 한국 시각으로 센다', () => {
    expect(serviceToday(new Date('2026-12-01T15:30:00Z'))).toBe('2026-12-02');
    expect(serviceToday(new Date('2026-12-01T14:59:00Z'))).toBe('2026-12-01');
  });

  it('시행일은 오늘이나 뒤 · 앞 버전의 시행일보다 이르지 않아야 한다', () => {
    expect(checkDraft(draft, undefined, '2026-12-02')).toEqual({});
    expect(checkDraft(draft, undefined, '2026-12-03').effectiveDate).toBe('past');
    expect(checkDraft(draft, '2026-12-05T00:00:00+09:00', '2026-12-02').effectiveDate).toBe(
      'beforeLatest',
    );
  });

  it('요지 · 전문은 비울 수 없고 길이 상한이 있다', () => {
    const errors = checkDraft(
      { ...draft, summary: ' ', body: 'x'.repeat(20001) },
      undefined,
      '2026-12-02',
    );
    expect(errors).toEqual({ summary: 'empty', body: 'long' });
  });

  it('시행 예정 · 시행 중 · 지난 버전을 가른다', () => {
    const now = Date.parse('2026-12-02T03:00:00Z');
    expect(versionState(3, '2026-12-05T00:00:00Z', 2, now)).toBe('scheduled');
    expect(versionState(2, '2026-12-01T00:00:00Z', 2, now)).toBe('current');
    expect(versionState(1, '2026-11-01T00:00:00Z', 2, now)).toBe('past');
  });
});
