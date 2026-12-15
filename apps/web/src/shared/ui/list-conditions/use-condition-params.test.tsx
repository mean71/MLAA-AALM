import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it } from 'vitest';

import { useConditionParams } from './use-condition-params';

afterEach(cleanup);

function Conditions() {
  const [search, setSearch, following] = useConditionParams();
  const add = (key: string) => {
    const next = new URLSearchParams(search);
    next.set(key, '1');
    setSearch(next, { replace: true });
  };
  return (
    <>
      <button onClick={() => add('a')}>a</button>
      <button onClick={() => add('b')}>b</button>
      <button onClick={() => add('c')}>c</button>
      <output>{search.toString()}</output>
      <p>{following ? '따라오는 중' : '따라옴'}</p>
    </>
  );
}

it('주소가 따라오기 전에 조건을 연달아 바꿔도 앞 조건이 남는다', async () => {
  // 주소가 바뀌는 일을 붙잡아 둔다 — 풀기 전까지 화면은 옛 주소를 본다
  const waiting: (() => void)[] = [];
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Conditions />,
        loader: ({ request }) =>
          new URL(request.url).search
            ? new Promise<null>((resolve) => waiting.push(() => resolve(null)))
            : null,
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);

  fireEvent.click(await screen.findByRole('button', { name: 'a' }));
  fireEvent.click(screen.getByRole('button', { name: 'b' }));
  fireEvent.click(screen.getByRole('button', { name: 'c' }));
  expect(router.state.location.search).toBe('');
  expect(screen.getByRole('status').textContent).toBe('a=1&b=1&c=1');
  expect(screen.getByText('따라오는 중')).toBeTruthy();

  await act(async () => waiting.forEach((release) => release()));
  await screen.findByText('따라옴');
  expect(router.state.location.search).toBe('?a=1&b=1&c=1');
  expect(screen.getByRole('status').textContent).toBe('a=1&b=1&c=1');
});

function Outer() {
  const [search, setSearch] = useConditionParams();
  const open = () => {
    const next = new URLSearchParams(search);
    next.set('tab', 'history');
    setSearch(next);
  };
  return (
    <>
      <button onClick={open}>이력</button>
      {search.get('tab') === 'history' ? <Inner /> : null}
    </>
  );
}

function Inner() {
  const [search, setSearch] = useConditionParams();
  const open = () => {
    const next = new URLSearchParams(search);
    next.set('kind', 'version');
    setSearch(next);
  };
  return (
    <>
      <button onClick={open}>버전</button>
      <output>{search.toString()}</output>
    </>
  );
}

it('화면과 그 안의 패널이 함께 써도 주소가 따라오기 전의 조건을 덮지 않는다', async () => {
  const waiting: (() => void)[] = [];
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Outer />,
        loader: ({ request }) =>
          new URL(request.url).search
            ? new Promise<null>((resolve) => waiting.push(() => resolve(null)))
            : null,
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);

  fireEvent.click(await screen.findByRole('button', { name: '이력' }));
  fireEvent.click(screen.getByRole('button', { name: '버전' }));
  expect(screen.getByRole('status').textContent).toBe('tab=history&kind=version');

  await act(async () => waiting.forEach((release) => release()));
  expect(router.state.location.search).toBe('?tab=history&kind=version');
  expect(screen.getByRole('status').textContent).toBe('tab=history&kind=version');
});
