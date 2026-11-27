import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import AuthLayout from './auth-layout';

const originalAdapter = client.defaults.adapter;
let meCalls = 0;
let release: Array<() => void> = [];
let hold = false;

/** 로그인 전 — 내 계정 조회는 401이다. hold면 답을 붙잡아 「다시 읽는 중」을 만든다 */
const adapter: AxiosAdapter = (config) => {
  meCalls += 1;
  const reject = () =>
    Promise.reject(
      new AxiosError('로그인 필요', 'ERR_BAD_REQUEST', config, null, {
        status: 401,
        statusText: '',
        data: {},
        headers: new AxiosHeaders(),
        config,
      }),
    );
  if (!hold) {
    return reject();
  }
  return new Promise((resolve, rejectPromise) => {
    release.push(() =>
      reject()
        .catch(rejectPromise)
        .then(resolve as never),
    );
  });
};

beforeEach(() => {
  meCalls = 0;
  release = [];
  hold = false;
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  focusManager.setFocused(undefined);
});

function Form() {
  return <input aria-label="조직 이름" defaultValue="" />;
}

test('창에 초점이 돌아와 세션을 다시 읽어도 가입 양식에 넣던 값이 남는다', async () => {
  const Stub = createRoutesStub([
    { path: '/', Component: AuthLayout, children: [{ path: 'signup', Component: Form }] },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/signup']} />
    </QueryClientProvider>,
  );
  const input = await screen.findByLabelText('조직 이름');
  fireEvent.change(input, { target: { value: '하람 공방' } });

  // 다른 창에 갔다 돌아온다 — 내 계정 조회를 다시 읽고, 답이 올 때까지 붙잡는다
  hold = true;
  const before = meCalls;
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await waitFor(() => expect(meCalls).toBeGreaterThan(before));

  // 다시 읽는 동안에도 화면이 「불러오는 중」으로 바뀌지 않고, 같은 칸에 값이 그대로 있다
  expect(screen.queryByText('불러오는 중…')).not.toBeInTheDocument();
  expect(screen.getByLabelText('조직 이름')).toBe(input);
  expect(input).toHaveValue('하람 공방');

  await act(async () => {
    release.forEach((go) => go());
    await Promise.resolve();
  });
  expect(screen.getByLabelText('조직 이름')).toBe(input);
  expect(input).toHaveValue('하람 공방');
});
