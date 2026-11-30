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
      name: '에이전트 연결',
      items: ['연결한 사람의 권한 안에서'],
      open: false,
      anchor: null,
    },
    {
      key: 'account',
      name: '계정과 조직',
      items: ['패스키로 로그인'],
      open: true,
      anchor: 'account',
    },
    { key: 'trace', name: '추적과 재확인', items: ['재확인 대상'], open: true, anchor: 'records' },
  ],
} as unknown as TourData;

function renderFeatures(data?: TourData) {
  const Stub = createRoutesStub([
    { path: '/about/features', Component: () => <FeaturesPage data={data} /> },
  ]);
  render(<Stub initialEntries={['/about/features']} />);
}

const card = (name: string) => screen.getByRole('region', { name });

test('지금 쓸 수 있는 묶음을 먼저, 준비 중 묶음을 뒤에 — 상태를 글자 표지로 가른다', () => {
  renderFeatures(sample);
  const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(titles).toEqual(['계정과 조직', '추적과 재확인', '에이전트 연결']);
  expect(within(card('계정과 조직')).getByText('지금 쓸 수 있음')).toBeInTheDocument();
  expect(within(card('에이전트 연결')).getByText('준비 중')).toBeInTheDocument();
});

test('지금 쓸 수 있는 묶음만 시연 안내의 그 묶음 자리로 가는 링크를 갖는다', () => {
  renderFeatures(sample);
  expect(within(card('계정과 조직')).getByRole('link')).toHaveAttribute(
    'href',
    '/about/tour#account',
  );
  expect(within(card('추적과 재확인')).getByRole('link')).toHaveAttribute(
    'href',
    '/about/tour#records',
  );
  expect(within(card('에이전트 연결')).queryByRole('link')).toBeNull();
  expect(within(card('에이전트 연결')).queryByRole('button')).toBeNull();
});

test('머리글 물음 셋과 시작 단추가 있다 — 생성 자료 그대로 그려도 묶음 수가 맞다', () => {
  renderFeatures();
  expect(screen.getByText('누가 언제 승인했나')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '무료로 시작하기' })).toHaveAttribute('href', '/signup');
  expect(screen.getAllByRole('link', { name: '시연 안내에서 해 보기' }).length).toBe(
    TOUR.features.filter((f) => f.open).length,
  );
  expect(screen.getAllByText('준비 중').length).toBe(TOUR.features.filter((f) => !f.open).length);
});
