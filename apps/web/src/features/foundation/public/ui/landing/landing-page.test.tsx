import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../../shared/api/client';
import { createQueryClient } from '../../../../../shared/api/query-client';
import * as CONTENT from '../../model/landing';
import { LandingPage } from './landing-page';
import { Planned } from './planned';

const originalAdapter = client.defaults.adapter;
let noticeStatus = 404;

/** 운영 고지 — 404면 아직 게시하지 않음 */
const adapter: AxiosAdapter = (config) => {
  if (noticeStatus === 200) {
    return Promise.resolve({
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: {
        kind: '운영 고지',
        version: 2,
        effective_at: '2026-12-01T00:00:00Z',
        body: '운영 주체: 시험',
      },
    });
  }
  return Promise.reject(
    new AxiosError('실패', 'ERR_BAD_REQUEST', config, null, {
      status: noticeStatus,
      statusText: '',
      data: {},
      headers: new AxiosHeaders(),
      config,
    }),
  );
};

beforeEach(() => {
  noticeStatus = 404;
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function renderLanding() {
  const Stub = createRoutesStub([
    { path: '/', Component: LandingPage },
    { path: '/signup', Component: () => <p>가입 화면</p> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={['/']} />
    </QueryClientProvider>,
  );
}

test('첫 화면 — 제목 하나 · 시작 단추 · 둘러보기 길', () => {
  renderLanding();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    '사람은 목표를, AI는 구현을.그 사이의 모든 기록은 MLAA가.',
  );
  expect(screen.getAllByRole('link', { name: '무료로 시작하기' })[0]).toHaveAttribute(
    'href',
    '/signup',
  );
  expect(screen.getByRole('link', { name: '화면 둘러보기' })).toHaveAttribute('href', '#lp-tour');
});

test('구간마다 h2 하나 — 이야기 차례', () => {
  renderLanding();
  const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent ?? '');
  expect(titles.map((title) => title.split('준비 중')[0])).toEqual([
    CONTENT.PAIN.title,
    CONTENT.SHOTS.title,
    CONTENT.HOW.title,
    CONTENT.WHO.title,
    CONTENT.NEXT.title,
    CONTENT.TRUST.title,
    CONTENT.TRIAL.title,
    CONTENT.END.title.join(''),
    '운영 고지',
  ]);
});

test('화면 둘러보기 — 고르면 한 장이 바뀌고 모형이 실제 칸 이름을 쓴다', () => {
  renderLanding();
  const list = screen.getByRole('tablist', { name: CONTENT.SHOTS.label });
  expect(within(list).getAllByRole('tab')).toHaveLength(5);
  fireEvent.click(within(list).getByRole('tab', { name: '승인과 변경 비교' }));
  const panel = screen.getAllByRole('tabpanel')[0];
  expect(within(panel).getByRole('heading', { level: 3 })).toHaveTextContent(
    '정하는 것은 사람입니다',
  );
  expect(panel).toHaveTextContent('이전 값');
  expect(panel).toHaveTextContent('패스키로 승인');
});

test('자리를 고르면 그 자리의 앞 · 뒤가 한 장으로 바뀐다', () => {
  renderLanding();
  const list = screen.getByRole('tablist', { name: CONTENT.WHO.label });
  fireEvent.click(within(list).getByRole('tab', { name: '맡기는 사람' }));
  expect(
    screen.getByRole('heading', { name: '뭘 만들고 있는지, 요구마다 보입니다' }),
  ).toBeInTheDocument();
});

test('준비 중 표지는 아직 열리지 않은 묶음에만 — 지금 되는 것에는 없다', () => {
  renderLanding();
  const trust = screen.getByRole('region', { name: CONTENT.TRUST.title });
  expect(within(trust).queryByText('준비 중')).toBeNull();
  expect(screen.queryByText('지금 쓸 수 있음')).toBeNull();
});

test('에이전트 연결은 지금 쓸 수 있다 — 첫 문장 · 제품 창 · 에이전트 구간에 준비 중이 없고 연결하는 차례로 간다', () => {
  renderLanding();
  const hero = screen.getByRole('region', { name: /사람은 목표를/ });
  expect(hero).toHaveTextContent(CONTENT.HERO.bodyAgent);
  expect(hero).not.toHaveTextContent('준비 중');
  const next = screen.getByRole('region', { name: CONTENT.NEXT.title });
  expect(within(next).queryByText('준비 중')).toBeNull();
  expect(within(next).getByRole('link', { name: CONTENT.NEXT.connect.try })).toHaveAttribute(
    'href',
    '/about/tour#agent',
  );
});

test('묶음이 닫혀 있으면 준비 중 표지를 단다', () => {
  render(<Planned feature="agent" features={[{ key: 'agent', open: false }]} />);
  expect(screen.getByText('준비 중')).toBeInTheDocument();
});

test('운영 고지는 맨 아래 작은 영역 — 없으면 준비 중 문장', async () => {
  renderLanding();
  expect(await screen.findByText('운영 고지를 준비하고 있습니다')).toBeInTheDocument();
});

test('소개 글에 내부 낱말이 없다', () => {
  const text = JSON.stringify(CONTENT);
  expect(text).not.toMatch(
    /PG-[A-Z]+-\d|\b(?:Q|CMD)-\d{4}|\bAR-\d|\bREV-\d|\bT\d\b|LNB|GNB|TODO|가설/,
  );
  renderLanding();
  expect(document.body.textContent).not.toMatch(/PG-[A-Z]+-\d|\b(?:Q|CMD)-\d{4}|\bAR-\d|\bT\d /);
});
