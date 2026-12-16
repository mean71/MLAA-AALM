import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { RecordHistoryPanel } from './record-history-panel';

// 화면 단위 시험(덮음 공백 보완) — 상세 화면의 이력 하위 탭(버전·변경 요청·재확인·감사).
// 흐름 시험이 닿지 못하는 자리. 자료를 비운 채 패널이 터지지 않고 탭 묶음을 그리는지(스모크) 확인한다.
// 조회가 여럿이라 URL별로 최소 형태만 돌려준다(목록은 빈 items, 기록은 최소 객체).
const original = client.defaults.adapter;
const adapter: AxiosAdapter = (config) => {
  const url = config.url ?? '';
  let data: unknown = { items: [] };
  if (/\/records\/[^/]+$/.test(url)) data = { id: 'r1', ver: 1, title: '요구 한 줄', kind: '요구' };
  else if (/\/actions$/.test(url) || /action-names/.test(url)) data = { items: [] };
  else if (/\/members$/.test(url) || /people/.test(url)) data = { items: [] };
  return Promise.resolve({ status: 200, statusText: 'OK', headers: {}, config, data });
};
beforeEach(() => {
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = original;
});

function renderPanel() {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <QueryClientProvider client={createQueryClient()}>
          <RecordHistoryPanel recordId="r1" projectId="p1" kind={'요구' as never} />
        </QueryClientProvider>
      ),
    },
  ]);
  return render(<Stub initialEntries={['/']} />);
}

test('이력 패널이 자료 없이도 터지지 않고 탭 묶음을 그린다', () => {
  const { container } = renderPanel();
  const tablist = container.querySelector('[role="tablist"]');
  expect(tablist).toBeTruthy();
  const tabs = container.querySelectorAll('[role="tab"]');
  // 버전 · 변경 요청 · 재확인 · 감사 · 모두 = 여러 탭
  expect(tabs.length).toBeGreaterThanOrEqual(3);
});
