import { describe, expect, it } from 'vitest';
import { readOverlay, withOverlay, withoutOverlay } from './overlay';

describe('덮개 주소 해석', () => {
  it('질의에서 대화 상자 · 옆 패널을 읽는다', () => {
    expect(readOverlay('?dialog=project-switch')).toEqual({
      kind: 'dialog',
      name: 'project-switch',
    });
    expect(readOverlay('?q=a&panel=account')).toEqual({ kind: 'panel', name: 'account' });
    expect(readOverlay('?q=a')).toBeNull();
  });

  it('한 번에 하나만 연다 — 대화 상자가 먼저다', () => {
    expect(readOverlay('?panel=account&dialog=import')).toEqual({ kind: 'dialog', name: 'import' });
  });

  it('이름 모양이 아닌 값은 받지 않는다', () => {
    expect(readOverlay('?dialog=%3Cscript%3E')).toBeNull();
    expect(readOverlay('?dialog=')).toBeNull();
  });

  it('열고 닫아도 다른 질의는 그대로다', () => {
    expect(withOverlay('?q=a&panel=x', { kind: 'dialog', name: 'import' })).toBe(
      '?q=a&dialog=import',
    );
    expect(withoutOverlay('?q=a&dialog=import')).toBe('?q=a');
    expect(withoutOverlay('?dialog=import')).toBe('');
  });
});
