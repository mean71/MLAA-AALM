import { fireEvent, render, screen, within } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { expect, test } from 'vitest';
import { TOUR } from '../../../../shared/config/tour.generated';
import type { TourData } from '../model/tour';
import { TourPage } from './tour-page';

const sample = {
  version: 1,
  screens: [
    {
      id: 'X-1',
      title: '사용자 관리',
      path: '/org/users',
      open: 'direct',
      who: 'org-admin',
      feature: 'account',
      try: ['[사용자 발급]'],
      notYet: [],
    },
    {
      id: 'X-2',
      title: '요구사항',
      path: '/projects/:projectId/requirements',
      open: 'in-project',
      who: 'project-role',
      feature: 'records',
      try: ['[요구 만들기]'],
      notYet: ['묶기'],
    },
  ],
  flows: [
    { title: '첫 흐름', steps: ['하나', '둘'] },
    { title: '둘째 흐름', steps: ['셋'] },
  ],
  features: [
    { key: 'account', name: '계정과 조직', items: ['가입'], open: true, anchor: 'account' },
    { key: 'records', name: '요구 기록과 버전', items: ['버전'], open: true, anchor: 'records' },
  ],
  planned: {
    total: 5,
    open: 2,
    groups: [{ name: '요구', total: 5, open: 2, titles: ['요구사항 정의서', '추적표', '변경'] }],
  },
} as unknown as TourData;

function renderTour(data: TourData = sample, entry = '/about/tour') {
  const Stub = createRoutesStub([
    { path: '/about/tour', Component: () => <TourPage data={data} /> },
  ]);
  render(<Stub initialEntries={[entry]} />);
}

test('수 셋을 무엇을 센 수인지와 함께 보이고 기준을 적는다', () => {
  renderTour();
  const sum = screen.getByRole('region', { name: '요약' });
  expect(within(sum).getByText('지금 열리는 화면').nextSibling).toHaveTextContent('2개');
  expect(within(sum).getByText('따라 해 볼 흐름').nextSibling).toHaveTextContent('2개');
  expect(within(sum).getByText('첫 공개로 설계한 화면').nextSibling).toHaveTextContent('5개');
  expect(screen.getByText(/이 안내의 기준/)).toBeInTheDocument();
});

test('흐름 줄은 누른 줄만 펼쳐 단계를 보인다', () => {
  renderTour();
  const first = screen.getByRole('button', { name: '첫 흐름 펼치기' });
  const second = screen.getByRole('button', { name: '둘째 흐름 펼치기' });
  expect(first).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(first);
  expect(first).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('하나')).toBeInTheDocument();
  fireEvent.click(second);
  expect(first).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('하나')).toBeNull();
  expect(screen.getByText('셋')).toBeInTheDocument();
});

test('매개변수가 없는 주소만 링크이고, 나머지는 여는 길을 글로 적는다', () => {
  renderTour();
  expect(screen.getByRole('link', { name: '/org/users' })).toHaveAttribute('href', '/org/users');
  expect(screen.getByText('프로젝트를 연 뒤')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /projectId/ })).toBeNull();
  expect(screen.getByText('조직 관리자')).toBeInTheDocument();
  expect(screen.getByText('프로젝트 역할이 있는 사람')).toBeInTheDocument();
});

test('열린 화면은 기능 묶음별로 나뉘고 묶음 제목이 주소 조각의 자리다', () => {
  renderTour();
  expect(screen.getByRole('heading', { level: 3, name: '계정과 조직' })).toHaveAttribute(
    'id',
    'account',
  );
  expect(screen.getByRole('table', { name: '요구 기록과 버전 화면 표' })).toHaveTextContent('묶기');
});

test('설계만 된 화면 묶음을 펼치면 화면 이름이 보인다', () => {
  renderTour();
  fireEvent.click(screen.getByRole('button', { name: '요구 펼치기' }));
  expect(screen.getByText('추적표')).toBeInTheDocument();
});

test('생성 자료 그대로 그려도 화면 번호를 싣지 않는다', () => {
  renderTour(TOUR);
  expect(document.body.textContent).not.toMatch(/PG-[A-Z]+-\d/);
  expect(screen.getAllByRole('table').length).toBeGreaterThan(2);
});
