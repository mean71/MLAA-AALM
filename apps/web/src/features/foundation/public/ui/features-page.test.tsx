import { render, screen, within } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { expect, test } from 'vitest';
import { TOUR } from '../../../../shared/config/tour.generated';
import type { TourData } from '../model/tour';
import { FeaturesPage } from './features-page';

const sample = {
  ...TOUR,
  features: [
    {
      key: 'agent',
      name: '맥락',
      headline: '에이전트가 설계를 읽고 일합니다',
      body: '권한 안에서 읽습니다.',
      open: false,
      anchor: null,
    },
    {
      key: 'account',
      name: '계정',
      headline: '조직을 만들고, 구성원에게 계정을 나눠 줍니다',
      body: '패스키로 로그인합니다.',
      open: true,
      anchor: 'account',
    },
    {
      key: 'trace',
      name: '추적',
      headline: '하나를 고치면, 다시 볼 곳이 따라 나옵니다',
      body: '재확인이 붙습니다.',
      open: true,
      anchor: 'records',
    },
  ],
} as unknown as TourData;

function renderFeatures(data?: TourData) {
  const Stub = createRoutesStub([
    { path: '/about', Component: () => <FeaturesPage data={data} /> },
  ]);
  render(<Stub initialEntries={['/about']} />);
}

const card = (name: string) => screen.getByRole('region', { name });

test('지금 되는 묶음을 먼저, 준비 중 묶음을 뒤에 — 준비 중에만 표지를 단다', () => {
  renderFeatures(sample);
  const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(titles).toEqual([
    '조직을 만들고, 구성원에게 계정을 나눠 줍니다',
    '하나를 고치면, 다시 볼 곳이 따라 나옵니다',
    '에이전트가 설계를 읽고 일합니다',
  ]);
  expect(within(card('에이전트가 설계를 읽고 일합니다')).getByText('준비 중')).toBeInTheDocument();
  expect(screen.getAllByText('준비 중')).toHaveLength(1);
  expect(screen.queryByText('지금 쓸 수 있음')).toBeNull();
});

test('지금 되는 묶음만 시연 안내의 그 묶음 자리로 가는 링크를 갖는다', () => {
  renderFeatures(sample);
  expect(
    within(card('조직을 만들고, 구성원에게 계정을 나눠 줍니다')).getByRole('link'),
  ).toHaveAttribute('href', '/about/tour#account');
  expect(
    within(card('하나를 고치면, 다시 볼 곳이 따라 나옵니다')).getByRole('link'),
  ).toHaveAttribute('href', '/about/tour#records');
  expect(within(card('에이전트가 설계를 읽고 일합니다')).queryByRole('link')).toBeNull();
});

test('서비스 설명의 탭 둘과 시작 단추 — 생성 자료 그대로 그려도 묶음 수가 맞다', () => {
  renderFeatures();
  const tabs = screen.getByRole('navigation', { name: '소개' });
  expect(within(tabs).getByRole('link', { name: '기능 설명' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(within(tabs).getByRole('link', { name: '시연 안내' })).toHaveAttribute(
    'href',
    '/about/tour',
  );
  expect(screen.getByRole('link', { name: '무료로 시작하기' })).toHaveAttribute('href', '/signup');
  expect(screen.getAllByRole('link', { name: '시연 안내에서 해 보기' }).length).toBe(
    TOUR.features.filter((f) => f.open).length,
  );
  expect(screen.getAllByText('준비 중').length).toBe(TOUR.features.filter((f) => !f.open).length);
});
