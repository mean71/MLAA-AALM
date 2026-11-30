import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { expect, test } from 'vitest';
import { TOUR } from '../../../../shared/config/tour.generated';
import type { TourData } from '../model/tour';
import { FeaturesPage } from './features-page';

const sample = {
  ...TOUR,
  features: [
    { key: 'account', open: true, anchor: 'account' },
    { key: 'trace', open: true, anchor: 'records' },
    { key: 'document', open: false, anchor: null },
  ],
} as unknown as TourData;

function renderFeatures(data?: TourData) {
  const Stub = createRoutesStub([
    { path: '/about/features', Component: () => <FeaturesPage data={data} /> },
  ]);
  render(<Stub initialEntries={['/about/features']} />);
}

test('열린 기능 묶음만 카드로 보인다', () => {
  renderFeatures(sample);
  expect(screen.getByRole('heading', { level: 2, name: '계정과 조직' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: '추적과 재확인' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '문서 보기' })).toBeNull();
  expect(screen.getByText('비밀번호 없이 패스키로 로그인합니다')).toBeInTheDocument();
});

test('묶음마다 시연 안내의 그 묶음 자리로 가는 링크가 있다', () => {
  renderFeatures(sample);
  const links = screen.getAllByRole('link', { name: '시연 안내에서 해 보기' });
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/about/tour#account',
    '/about/tour#records',
  ]);
});

test('머리글 물음 셋과 시작 단추가 있다', () => {
  renderFeatures();
  expect(screen.getByText('누가 언제 승인했나')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '무료로 시작하기' })).toHaveAttribute('href', '/signup');
  expect(screen.getAllByRole('link', { name: '시연 안내에서 해 보기' }).length).toBe(
    TOUR.features.filter((f) => f.open).length,
  );
});
