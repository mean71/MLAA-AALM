import { describe, expect, it } from 'vitest';
import type { OpsServiceControls } from '../../../../shared/api/generated/types.gen';
import { RECENT_EVENTS, entrySummary } from './entry';

function controls(overrides: Partial<OpsServiceControls> = {}): OpsServiceControls {
  return {
    gate: { value: '열림', effective: '열림' },
    signup: { limit: '20', today: 7, reached_today: false },
    code: { limit: '100', today: 41, reached_today: false },
    history: Array.from({ length: 8 }, (_, i) => ({
      id: `00000000-0000-7000-8000-00000000000${i}`,
      control: '가입 문',
      previous: '닫힘',
      value: '열림',
      reason: `사유 ${i}`,
      at: `2026-12-0${i + 1}T00:00:00Z`,
    })),
    ...overrides,
  } as OpsServiceControls;
}

describe('서비스 관리 한눈에', () => {
  it('가입 문 · 오늘 가입 · 오늘 보낸 인증번호를 주인 화면의 값 그대로 싣는다', () => {
    const summary = entrySummary(controls());
    expect(summary.gate).toBe('열림');
    expect(summary.gateToday).toBeNull();
    expect(summary.signup).toEqual({ today: 7, limit: '20', reached: false });
    expect(summary.code).toEqual({ today: 41, limit: '100', reached: false });
  });

  it('상한에 닿아 오늘 받는 값이 다르면 그 값을 함께 싣는다', () => {
    const summary = entrySummary(
      controls({
        gate: { value: '열림', effective: '초대만' },
        code: { limit: '100', today: 100, reached_today: true },
      }),
    );
    expect(summary.gateToday).toBe('초대만');
    expect(summary.code.reached).toBe(true);
  });

  it('최근 운영 사건은 새것부터 다섯 줄만', () => {
    const summary = entrySummary(controls());
    expect(summary.recent).toHaveLength(RECENT_EVENTS);
    expect(summary.recent[0]!.reason).toBe('사유 7');
    expect(summary.recent[4]!.reason).toBe('사유 3');
  });
});
