import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../../shared/api/client';
import { ReportDialog } from './report-dialog';

let seen: Array<{ call: string; body: Record<string, unknown>; key: unknown }> = [];
/** 차례대로 쓰는 응답 — 다 쓰면 201 */
let answers: Array<{ status: number; data?: unknown; headers?: Record<string, string> }> = [];
const originalAdapter = client.defaults.adapter;

const adapter: AxiosAdapter = (config) => {
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  seen.push({
    call: `${config.method?.toUpperCase()} ${config.url}`,
    body,
    key: config.headers.get('Idempotency-Key'),
  });
  const next = answers.shift() ?? {
    status: 201,
    data: { id: body.request_id, status: '접수됨', sent_at: '2026-12-15T01:00:00Z' },
  };
  const response = {
    status: next.status,
    statusText: '',
    data: next.data,
    headers: next.headers ?? {},
    config,
  };
  return next.status < 400
    ? Promise.resolve(response)
    : Promise.reject(Object.assign(new Error('fail'), { isAxiosError: true, config, response }));
};

beforeEach(() => {
  seen = [];
  answers = [];
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function open(at = '/projects/p1/requirements?tab=list') {
  const onClose = vi.fn();
  render(
    <MemoryRouter initialEntries={[at + '#frag']}>
      <ReportDialog onClose={onClose} />
    </MemoryRouter>,
  );
  return onClose;
}

function fill(title: string, body: string) {
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('내용'), { target: { value: body } });
}

test('이름이 「문제 보고」인 대화 상자가 열리고 초점은 제목 칸에 있다 — 종류는 문제 보고가 골라져 있다', () => {
  open();

  expect(screen.getByRole('dialog', { name: '문제 보고' })).toBeInTheDocument();
  expect(screen.getByLabelText('제목')).toHaveFocus();
  expect(screen.getByRole('radio', { name: '문제 보고' })).toBeChecked();
  expect(screen.getByRole('radio', { name: '개선 의견' })).not.toBeChecked();
  // 함께 보내는 것 — 지금 화면의 주소(# 뒤는 뺌)와 붙지 않는 것
  const auto = screen.getByRole('region', { name: '함께 보내는 것' });
  expect(within(auto).getByText('/projects/p1/requirements?tab=list')).toBeInTheDocument();
  expect(
    within(auto).getByText('화면에 보이던 프로젝트 내용과 첨부는 붙지 않습니다'),
  ).toBeInTheDocument();
  // 전송본을 보기 전에는 보내기 · 다시 쓰기가 없다
  expect(screen.queryByRole('button', { name: '보내기' })).toBeNull();
  expect(screen.queryByRole('button', { name: '다시 쓰기' })).toBeNull();
});

test('빈 칸으로 전송본 보기를 누르면 칸마다 알리고 첫 걸린 칸으로 초점이 간다', () => {
  open();

  fireEvent.click(screen.getByRole('button', { name: '전송본 보기' }));
  expect(screen.getByText('제목을 적어 주세요')).toBeInTheDocument();
  expect(screen.getByText('내용을 적어 주세요')).toBeInTheDocument();
  expect(screen.getByLabelText('제목')).toHaveFocus();
  expect(screen.queryByRole('region', { name: '최종 전송본' })).toBeNull();

  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '제목만' } });
  fireEvent.click(screen.getByRole('button', { name: '전송본 보기' }));
  expect(screen.queryByText('제목을 적어 주세요')).toBeNull();
  expect(screen.getByLabelText('내용')).toHaveFocus();
  expect(seen).toHaveLength(0);
});

test('전송본은 서버가 저장하는 글과 같고, 보는 중에는 칸이 읽기 전용이다 — 다시 쓰기는 적던 값 그대로 연다', () => {
  open();
  fireEvent.click(screen.getByRole('radio', { name: '개선 의견' }));
  fill('  목록이 느립니다 ', '요구 목록을 열면\n한참 걸립니다  ');
  fireEvent.click(screen.getByRole('button', { name: '전송본 보기' }));

  const final = screen.getByRole('region', { name: '최종 전송본' });
  expect(within(final).getByText('개선 의견')).toBeInTheDocument();
  expect(within(final).getByText('목록이 느립니다')).toBeInTheDocument();
  const copy = within(final).getByText(/보던 화면: /);
  expect(copy.textContent).toBe(
    '요구 목록을 열면\n한참 걸립니다\n\n보던 화면: /projects/p1/requirements?tab=list',
  );
  expect(within(final).getByText('보고 번호')).toBeInTheDocument();
  expect(screen.getByLabelText('제목')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('내용')).toHaveAttribute('readonly');
  expect(screen.getByRole('radio', { name: '문제 보고' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: '전송본 보기' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '다시 쓰기' }));
  expect(screen.getByLabelText('제목')).toHaveValue('  목록이 느립니다 ');
  expect(screen.getByLabelText('제목')).not.toHaveAttribute('readonly');
  expect(screen.getByRole('radio', { name: '개선 의견' })).toBeChecked();
  expect(screen.queryByRole('region', { name: '최종 전송본' })).toBeNull();
});

test('보내면 본문이 전송본과 같고 닫힌다 — 끊겨서 다시 보내도 같은 보고 번호를 쓴다', async () => {
  answers = [{ status: 503, data: {} }];
  const onClose = open('/ops');
  fill('저장이 안 됩니다', '요구를 저장하면 멈춥니다');
  fireEvent.click(screen.getByRole('button', { name: '전송본 보기' }));
  const shownId = within(screen.getByRole('region', { name: '최종 전송본' })).getByText(
    /^[0-9a-f]{8}-[0-9a-f-]{27}$/,
  ).textContent;

  fireEvent.click(screen.getByRole('button', { name: '보내기' }));
  expect(await screen.findByText(/^보내지 못했습니다 — /)).toBeInTheDocument();
  // 적은 값은 그대로이고 전송본도 그대로다
  expect(screen.getByLabelText('제목')).toHaveValue('저장이 안 됩니다');
  expect(onClose).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: '보내기' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
  expect(seen).toHaveLength(2);
  expect(seen[0].call).toBe('POST /api/v1/reports');
  expect(seen[0].body).toMatchObject({
    request_id: shownId,
    kind: '일반 문의',
    title: '저장이 안 됩니다',
    body: '요구를 저장하면 멈춥니다',
    page: '/ops',
  });
  expect(seen[1].body.request_id).toBe(shownId);
  expect(seen[1].key).toBe(seen[0].key);
});

test('하루 한도(429)는 내일 다시 보내라고 알리고 적은 값을 지킨다', async () => {
  answers = [
    {
      status: 429,
      data: {
        type: 'https://mlaa.dev/problems/rate_limited',
        title: '요청이 많습니다',
        status: 429,
      },
      headers: { 'Retry-After': '3600' },
    },
  ];
  const onClose = open();
  fill('제목', '내용');
  fireEvent.click(screen.getByRole('button', { name: '전송본 보기' }));
  fireEvent.click(screen.getByRole('button', { name: '보내기' }));

  expect(
    await screen.findByText(
      '보내지 못했습니다 — 오늘 보낼 수 있는 문제 보고 수를 넘었습니다 — 내일 다시 보내 주세요',
    ),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('내용')).toHaveValue('내용');
  expect(onClose).not.toHaveBeenCalled();
});

test('칸 오류(422)는 그 칸에 붙이고 칸을 다시 연다', async () => {
  answers = [
    {
      status: 422,
      data: {
        type: 'https://mlaa.dev/problems/value_check_failed',
        title: '값을 확인해 주세요',
        status: 422,
        errors: [
          {
            field: '/body',
            code: 'value_check_failed',
            message: '비밀값처럼 보이는 글이 있어 보낼 수 없습니다 — 그 부분을 빼 주세요',
          },
        ],
      },
    },
  ];
  open();
  fill('제목', '키는 이렇습니다');
  fireEvent.click(screen.getByRole('button', { name: '전송본 보기' }));
  fireEvent.click(screen.getByRole('button', { name: '보내기' }));

  expect(
    await screen.findByText('비밀값처럼 보이는 글이 있어 보낼 수 없습니다 — 그 부분을 빼 주세요'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('내용')).not.toHaveAttribute('readonly');
  expect(screen.getByLabelText('내용')).toHaveValue('키는 이렇습니다');
  expect(screen.queryByRole('region', { name: '최종 전송본' })).toBeNull();
  await waitFor(() => expect(screen.getByLabelText('내용')).toHaveFocus());
});

test('취소는 적은 값이 없으면 바로 닫고, 있으면 버릴지 한 번 묻는다', () => {
  const onClose = open();
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(onClose).toHaveBeenCalledWith(false);
  onClose.mockClear();

  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '적던 것' } });
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(onClose).not.toHaveBeenCalled();
  const ask = screen.getByRole('group', { name: '적은 것을 버릴까요?' });
  fireEvent.click(within(ask).getByRole('button', { name: '계속 적기' }));
  expect(screen.getByLabelText('제목')).toHaveValue('적던 것');
  expect(onClose).not.toHaveBeenCalled();

  // Esc도 같은 물음을 거친다
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(
    within(screen.getByRole('group', { name: '적은 것을 버릴까요?' })).getByRole('button', {
      name: '버리기',
    }),
  );
  expect(onClose).toHaveBeenCalledWith(false);
});
