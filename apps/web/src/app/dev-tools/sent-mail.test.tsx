import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSentMail, splitBody } from './sent-mail';
import { SentMailPage } from './sent-mail.route';

function answer(status: number, body?: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(body === undefined ? null : JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    ),
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SentMailPage />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('본문 나누기', () => {
  it('6자리 번호와 링크를 가른다', () => {
    expect(
      splitBody('인증번호는 012345 입니다. http://localhost:5173/activate#x 를 누릅니다. 1234567'),
    ).toEqual([
      { kind: 'text', text: '인증번호는 ' },
      { kind: 'code', text: '012345' },
      { kind: 'text', text: ' 입니다. ' },
      { kind: 'link', text: 'http://localhost:5173/activate#x' },
      { kind: 'text', text: ' 를 누릅니다. 1234567' },
    ]);
  });
});

describe('보낸 메일 읽기', () => {
  it('서버가 싣지 않았으면(401 · 403 · 404) 없음으로 본다', async () => {
    for (const status of [401, 403, 404]) {
      answer(status);
      await expect(readSentMail('')).resolves.toEqual({ kind: 'absent', status });
    }
  });

  it('받는 주소로 거를 때 검색어를 붙인다', async () => {
    answer(200, { capacity: 50, mails: [] });
    await readSentMail(' a@b ');
    expect(fetch).toHaveBeenCalledWith('/api/dev/mails?to=a%40b', expect.anything());
  });

  it('그 밖의 실패는 오류로 던진다', async () => {
    answer(500);
    await expect(readSentMail('')).rejects.toThrow('HTTP 500');
  });
});

describe('보낸 메일 화면', () => {
  it('맨 위에 로컬 전용을 알리고 번호에 [복사]를 붙인다', async () => {
    answer(200, {
      capacity: 50,
      mails: [
        {
          sentAt: '2026-12-01T00:00:00Z',
          to: 'someone@example.test',
          subject: 'MLAA 인증번호',
          body: '인증번호는 012345 입니다.',
        },
      ],
    });
    renderPage();
    expect(screen.getByRole('note')).toHaveTextContent('로컬 전용');
    expect(await screen.findByText('someone@example.test')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '012345 복사' })).toBeInTheDocument();
  });

  it('메일이 없으면 빈 상태를 보인다', async () => {
    answer(200, { capacity: 50, mails: [] });
    renderPage();
    expect(await screen.findByText('아직 보낸 메일이 없습니다')).toBeInTheDocument();
  });

  it('서버에 기능이 없으면 그렇다고 알린다', async () => {
    answer(401);
    renderPage();
    expect(await screen.findByText('이 서버에는 보낸 메일 보기가 없습니다')).toBeInTheDocument();
  });
});
