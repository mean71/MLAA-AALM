import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import type { Me } from '../../features/foundation/auth';
import { AccountMenu } from './account-menu';

// 화면 단위 시험(덮음 공백 보완) — PG-COM-04 계정 바꾸기.
// 흐름 시험은 소유자 1계정이라 계정 전환 자리를 밟지 못한다. 여기서는 메뉴를 열고
// 계정 바꾸기 단추가 보이며 눌러 안내가 펼쳐지는지, 데이터 설계 id로 확인한다(문구에 의존하지 않음).
const original = client.defaults.adapter;
const adapter: AxiosAdapter = (config) =>
  Promise.resolve({ status: 200, statusText: 'OK', headers: {}, config, data: { actions: [] } });
beforeEach(() => {
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});

const me = {
  member_name: '민기',
  org_name: '보기 조직',
  kind: '소유자',
} as unknown as Me;

function renderMenu(value: Me | null = me) {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <QueryClientProvider client={createQueryClient()}>
          <AccountMenu me={value} />
        </QueryClientProvider>
      ),
    },
  ]);
  return render(<Stub initialEntries={['/']} />);
}
const byId = (c: HTMLElement, id: string) => c.querySelector(`[data-design-id="${id}"]`);

test('프로필 단추를 누르면 계정 메뉴가 열리고 계정 바꾸기 자리가 보인다', () => {
  const { container } = renderMenu();
  const open = byId(container, 'PG-COM-01:b-my') as HTMLButtonElement;
  expect(open).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(open);
  expect(open).toHaveAttribute('aria-expanded', 'true');
  expect(byId(container, 'PG-COM-03:l-me')).toBeInTheDocument();
  expect(byId(container, 'PG-COM-03:l-switch')).toBeInTheDocument();
});

test('계정 바꾸기 단추를 누르면 전환 안내가 펼쳐진다(PG-COM-04)', () => {
  const { container } = renderMenu();
  fireEvent.click(byId(container, 'PG-COM-01:b-my') as HTMLButtonElement);
  const sw = byId(container, 'PG-COM-03:l-switch') as HTMLButtonElement;
  expect(sw).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(sw);
  expect(sw).toHaveAttribute('aria-expanded', 'true');
  // 펼치면 안내 문단이 하나 더 생긴다
  expect(sw.parentElement?.querySelector('p')).toBeTruthy();
});

test('계정을 읽지 못하면 문제 보기는 없고 로그아웃은 가능하다', () => {
  const { container } = renderMenu(null);
  fireEvent.click(byId(container, 'PG-COM-01:b-my') as HTMLButtonElement);
  // me 가 null 이면 「문제 보기」(me 로 가려짐)는 없고, 로그아웃은 늘 있다
  expect(byId(container, 'PG-COM-03:l-report')).toBeNull();
  expect(byId(container, 'PG-COM-03:b-out')).toBeInTheDocument();
});
