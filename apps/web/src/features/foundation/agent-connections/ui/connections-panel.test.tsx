import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import { createQueryClient } from '../../../../shared/api/query-client';
import { AgentConnectionsPanel } from './connections-panel';

const PROJECT = '019ac0de-0000-7000-8000-0000000000a1';
const originalAdapter = client.defaults.adapter;
let items: unknown[] = [];

const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  if (config.method === 'get' && path === `/api/v1/projects/${PROJECT}/agent-connections`) {
    return Promise.resolve({
      status: 200,
      statusText: '',
      data: { mcp_url: `https://mlaa.example/api/mcp/p/${PROJECT}`, items },
      headers: {},
      config,
    });
  }
  return Promise.reject(new Error(`예상하지 않은 호출 ${config.method} ${path}`));
};

const connection = {
  id: '019ac0de-0000-7000-8000-0000000000c1',
  name: '내 노트북',
  client_name: '코딩 에이전트',
  scope_write: true,
  connected_at: '2026-12-15T01:00:00Z',
  state: '유효',
};

beforeEach(() => {
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  items = [];
});

const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AgentConnectionsPanel projectId={PROJECT} projectName="우리 프로젝트" />
    </QueryClientProvider>,
  );

const guide = async () => {
  const summary = await screen.findByText('연결하는 법', { selector: 'summary' });
  return summary.closest('details') as HTMLDetailsElement;
};

test('연결이 없으면 연결하는 법 판을 펼쳐 세 묶음을 보인다', async () => {
  show();
  const panel = await guide();
  expect(panel.open).toBe(true);
  expect([...panel.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
    '연결하는 차례',
    '도구 묶음과 권한',
    '권하는 순서',
  ]);
});

test('연결이 하나라도 있으면 연결하는 법 판은 접힌 한 줄이다', async () => {
  items = [connection];
  show();
  await screen.findByText('내 노트북');
  const panel = await guide();
  expect(panel.open).toBe(false);
});

test('연결하는 법 판에는 도구 이름을 적지 않는다', async () => {
  show();
  const panel = await guide();
  expect(panel.textContent ?? '').not.toMatch(/\b[a-z]+_[a-z_]+\b/);
});
