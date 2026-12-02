import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { client } from '../../shared/api/client';
import { createQueryClient } from '../../shared/api/query-client';
import { getApiV1MePermissionsQueryKey } from '../../shared/api/generated/@tanstack/react-query.gen';
import ProjectScope from './project-scope';
const original = client.defaults.adapter;
afterEach(() => {
  client.defaults.adapter = original;
});
test.each(['없는 프로젝트', '볼 수 없는 프로젝트'])(
  '%s의 권한 조회 404는 같은 없음 화면이고 하위 업무를 열지 않는다',
  async () => {
    let opened = false;
    const adapter: AxiosAdapter = (config) =>
      Promise.reject(
        new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
          status: 404,
          statusText: '',
          data: { type: 'https://mlaa.dev/problems/not_visible' },
          headers: new AxiosHeaders(),
          config,
        }),
      );
    client.defaults.adapter = adapter;
    const cache = createQueryClient();
    const Stub = createRoutesStub([
      {
        path: '/projects/:projectId',
        Component: ProjectScope,
        children: [
          {
            path: 'requirements',
            Component: () => {
              opened = true;
              return <p>프로젝트 내용</p>;
            },
          },
        ],
      },
    ]);
    render(
      <QueryClientProvider client={cache}>
        <Stub initialEntries={['/projects/p1/requirements']} />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { name: '찾는 화면이 없습니다' }),
    ).toBeInTheDocument();
    expect(opened).toBe(false);
    expect(
      cache.getQueryData(getApiV1MePermissionsQueryKey({ query: { project_id: 'p1' } })),
    ).toBeUndefined();
  },
);
