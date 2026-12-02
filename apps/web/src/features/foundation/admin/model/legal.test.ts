import { describe, expect, it } from 'vitest';
import {
  checkDraft,
  filterRows,
  serviceToday,
  versionState,
  type LegalDraft,
  type VersionRow,
} from './legal';

const draft: LegalDraft = {
  kind: '이용약관',
  effectiveDate: '2026-12-02',
  summary: '첫 본문',
  body: '제1조',
  adverse: false,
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

describe('고지 문서 표의 찾기 · 거르기 · 정렬', () => {
  const rows: VersionRow[] = [
    { kind: '이용약관', version: 1, effectiveAt: '2026-11-01T00:00:00Z', current: 2 },
    {
      kind: '이용약관',
      version: 2,
      effectiveAt: '2026-12-02T00:00:00Z',
      summary: '공개 시범 본문',
      current: 2,
    },
    {
      kind: '운영 고지',
      version: 1,
      effectiveAt: '2026-12-01T00:00:00Z',
      summary: '문의 주소',
      current: 1,
    },
  ];

  it('보이는 열의 글자로 찾고 문서로 거른다', () => {
    expect(filterRows(rows, '공개 시범', '', 'effective-desc').map((r) => r.version)).toEqual([2]);
    expect(filterRows(rows, '', '운영 고지', 'effective-desc').map((r) => r.kind)).toEqual([
      '운영 고지',
    ]);
  });

  it('시행일 새것부터 · 옛것부터로 정렬한다', () => {
    expect(
      filterRows(rows, '', '', 'effective-desc').map((r) => r.effectiveAt.slice(0, 10)),
    ).toEqual(['2026-12-02', '2026-12-01', '2026-11-01']);
    expect(filterRows(rows, '', '', 'effective-asc')[0]!.version).toBe(1);
  });
});
