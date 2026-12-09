import { describe, expect, it } from 'vitest';
import { serviceDay, upcomingVersion } from './upcoming-legal';

describe('바뀔 약관', () => {
  const now = Date.parse('2026-12-02T03:00:00Z');

  it('지금 버전보다 새롭고 시행 전인 버전 가운데 가장 새것을 고른다', () => {
    const history = [
      { version: 1, effective_at: '2026-11-01T00:00:00Z' },
      { version: 2, effective_at: '2026-12-08T15:00:00Z' },
      { version: 3, effective_at: '2027-01-01T15:00:00Z' },
    ];
    expect(upcomingVersion(history, 1, now)).toEqual({
      version: 3,
      effectiveAt: '2027-01-01T15:00:00Z',
    });
    expect(upcomingVersion(history.slice(0, 1), 1, now)).toBeNull();
    expect(upcomingVersion(undefined, 1, now)).toBeNull();
  });

  it('시행일은 서비스 날짜(한국 시각)로 보인다', () => {
    expect(serviceDay('2026-12-08T15:00:00Z')).toBe('2026-12-09');
  });
});
