import { fireEvent, render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { expect, test } from 'vitest';
import { HelpMenu } from './help-menu';

function renderMenu() {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <div>
          <HelpMenu />
          <p>바깥</p>
        </div>
      ),
    },
    { path: '/about', Component: () => <p>서비스 소개 화면</p> },
  ]);
  render(<Stub initialEntries={['/']} />);
}

test('물음표 단추를 누르면 소개 세 화면으로 가는 링크가 작은 창으로 열린다', () => {
  renderMenu();
  const button = screen.getByRole('button', { name: '소개 · 도움말' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('link', { name: '서비스 소개' })).toHaveAttribute('href', '/about');
  expect(screen.getByRole('link', { name: '기능 설명' })).toHaveAttribute(
    'href',
    '/about/features',
  );
  expect(screen.getByRole('link', { name: '시연 안내' })).toHaveAttribute('href', '/about/tour');
});

test('Esc · 바깥 누름으로 닫힌다', () => {
  renderMenu();
  fireEvent.click(screen.getByRole('button', { name: '소개 · 도움말' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('link', { name: '서비스 소개' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '소개 · 도움말' }));
  fireEvent.pointerDown(screen.getByText('바깥'));
  expect(screen.queryByRole('link', { name: '서비스 소개' })).toBeNull();
});

test('항목을 고르면 닫히고 그 화면으로 간다', async () => {
  renderMenu();
  fireEvent.click(screen.getByRole('button', { name: '소개 · 도움말' }));
  fireEvent.click(screen.getByRole('link', { name: '서비스 소개' }));
  expect(await screen.findByText('서비스 소개 화면')).toBeInTheDocument();
});
