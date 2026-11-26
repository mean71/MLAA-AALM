import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import StartPage from './start';

test('빈 화면에 서비스 이름이 보인다', () => {
  render(<StartPage />);
  expect(screen.getByRole('heading', { name: 'MLAA' })).toBeInTheDocument();
});
