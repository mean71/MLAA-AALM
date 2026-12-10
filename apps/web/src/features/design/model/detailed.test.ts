import { describe, expect, test } from 'vitest';
import { detailedTab, orUnset, stateEventTable } from './detailed';

describe('상세 설계 모델', () => {
  test('모르는 탭은 현황', () => {
    expect(detailedTab('states')).toBe('states');
    expect(detailedTab('modules')).toBe('modules');
    expect(detailedTab('rules')).toBe('overview');
    expect(detailedTab(null)).toBe('overview');
    expect(orUnset('  ')).toBe('미정');
  });

  test('상태 × 사건 표 — 시작점 줄 · 사건 열 · 칸은 도착 상태와 조건 · 권한', () => {
    const table = stateEventTable(
      [
        { 'sts.name': '접수', 'sts.start': true, 'sts.end': false },
        { 'sts.name': '완료', 'sts.start': false, 'sts.end': true },
      ],
      [
        { 'stt.from': '(없음)', 'stt.event': '주문', 'stt.to': '접수' },
        { 'stt.from': '접수', 'stt.event': '출고', 'stt.to': '완료', 'stt.perm': 'P-SHIP' },
      ],
    );
    expect(table.rows.map((r) => r.key)).toEqual(['(없음)', '접수', '완료']);
    expect(table.groups[0].columns.map((c) => c.key)).toEqual(['주문', '출고']);
    const cell = table.mark(table.rows[1], { key: '출고' });
    expect(cell).toMatchObject({ symbol: '완료', text: '→ 완료' });
    expect(cell.detailText).toBe('→ 완료 · 조건 미정 · 필요한 권한 P-SHIP');
    expect(table.mark(table.rows[2], { key: '주문' })).toMatchObject({ tone: 'empty' });
  });
});
