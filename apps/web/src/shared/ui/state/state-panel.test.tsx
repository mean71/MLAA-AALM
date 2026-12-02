import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { HttpError } from '../../api/http-error';
import { ErrorState, NotFoundState } from './state-panel';

test('없음 화면은 주소 틀림 · 없어짐 · 권한 없음을 가르지 않고 같은 글로 보인다', () => {
  const onHome = vi.fn();
  render(<NotFoundState onHome={onHome} />);

  expect(screen.getByRole('heading', { name: '찾는 화면이 없습니다' })).toBeInTheDocument();
  expect(
    screen.getByText('주소가 틀렸거나, 없어졌거나, 볼 권한이 없는 기록입니다'),
  ).toBeInTheDocument();
  screen.getByRole('button', { name: '대시보드로' }).click();
  expect(onHome).toHaveBeenCalledOnce();
});

test('오류는 이유와 다음 조치를 글로 보이고 요청 번호를 뒤에 붙인다', () => {
  const error = new HttpError({
    status: 503,
    code: null,
    title: 'Service Unavailable',
    detail: null,
    requestId: 'req-1',
  });
  const onRetry = vi.fn();
  render(<ErrorState error={error} onRetry={onRetry} />);

  expect(screen.getByRole('alert')).toHaveTextContent('서버에 연결하지 못했습니다');
  expect(screen.getByText('요청 번호 req-1')).toBeInTheDocument();
  screen.getByRole('button', { name: '다시 시도' }).click();
  expect(onRetry).toHaveBeenCalledOnce();
});

test('속도 제한이면 다시 시도할 수 있는 때를 보인다', () => {
  const error = new HttpError({
    status: 429,
    code: 'rate_limited',
    title: 'Too Many Requests',
    detail: null,
    retryAfterSeconds: 30,
    requestId: null,
  });
  render(<ErrorState error={error} />);

  expect(screen.getByRole('alert')).toHaveTextContent('30초 뒤에 다시 시도해 주세요');
  expect(screen.queryByRole('button')).toBeNull();
});

test('다시 시도하는 동안 단추가 불러오는 중으로 바뀌고 다시 누를 수 없다', () => {
  render(<ErrorState error={new Error('x')} onRetry={() => {}} retrying />);

  expect(screen.getByRole('button', { name: '불러오는 중…' })).toBeDisabled();
});
