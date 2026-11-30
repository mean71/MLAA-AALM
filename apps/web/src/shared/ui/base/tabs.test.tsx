import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, test } from 'vitest';
import { Tabs, type TabsVariant } from './tabs';

const ITEMS = [
  { id: 'a', label: '하나' },
  { id: 'b', label: '둘' },
  { id: 'c', label: '셋' },
] as const;

function Harness({ variant }: { variant: TabsVariant }) {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
  return (
    <Tabs label="고르기" items={ITEMS} value={value} onChange={setValue} variant={variant}>
      <p>{value} 패널</p>
    </Tabs>
  );
}

describe.each(['line', 'pills', 'list'] as const)('탭 모양 %s', (variant) => {
  test('역할 · 고른 것 · 패널 연결', () => {
    render(<Harness variant={variant} />);
    const list = screen.getByRole('tablist', { name: '고르기' });
    if (variant === 'list') expect(list).toHaveAttribute('aria-orientation', 'vertical');
    else expect(list).not.toHaveAttribute('aria-orientation');
    const first = screen.getByRole('tab', { name: '하나' });
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(first).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: '둘' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', first.id);
  });

  test('화살표 · Home · End로 옮기고 초점도 따라간다', () => {
    render(<Harness variant={variant} />);
    const first = screen.getByRole('tab', { name: '하나' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: '둘' })).toHaveFocus();
    expect(screen.getByText('b 패널')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tab', { name: '둘' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: '셋' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: '셋' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: '하나' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: '하나' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: '셋' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: '셋' }), { key: 'Home' });
    expect(screen.getByRole('tab', { name: '하나' })).toHaveFocus();
  });

  test('세로 목록 모양만 위 · 아래 화살표로 옮긴다', () => {
    render(<Harness variant={variant} />);
    const first = screen.getByRole('tab', { name: '하나' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(screen.getByRole('tab', { name: variant === 'list' ? '둘' : '하나' })).toHaveFocus();
  });
});
