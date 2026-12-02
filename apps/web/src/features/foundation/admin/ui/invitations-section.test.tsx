import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../../shared/api/client';
import type { OpsInvitation } from '../../../../shared/api/generated/types.gen';
import { createQueryClient } from '../../../../shared/api/query-client';
import { dueDay, serviceDate, validDue } from '../model/invitation';
import { InvitationsSection } from './invitations-section';

let items: OpsInvitation[];
let seen: Array<{ call: string; query: string; body: Record<string, unknown> }> = [];
let revokeStatus = 200;
const originalAdapter = client.defaults.adapter;

const CODE = 'c29tZS1pbnZpdGF0aW9uLWNvZGUtZm9yLXRoZS10ZXN0';

const adapter: AxiosAdapter = (config) => {
  const [path, query = ''] = (config.url ?? '').split('?');
  const call = `${config.method?.toUpperCase()} ${path}`;
  seen.push({
    call,
    query: new URLSearchParams(config.params as Record<string, string>).toString() || query,
    body: typeof config.data === 'string' ? JSON.parse(config.data) : {},
  });
  const answer = (status: number, data: unknown) =>
    status < 400
      ? Promise.resolve({ status, statusText: '', data, headers: {}, config })
      : Promise.reject(
          Object.assign(new Error('fail'), {
            isAxiosError: true,
            config,
            response: { status, statusText: '', data, headers: {}, config },
          }),
        );
  if (call === 'GET /api/v1/ops/invitations') {
    return answer(200, { items, total: items.length, page: 1, size: 50 });
  }
  if (call === 'POST /api/v1/ops/invitations') {
    return answer(201, {
      id: '019ac0de-0000-7000-8000-0000000000b9',
      invitation_code: CODE,
      invitation_link: `http://localhost/signup#${CODE}`,
      expires_at: '2026-12-10T15:00:00Z',
    });
  }
  if (call.endsWith('/revoke')) {
    return answer(
      revokeStatus,
      revokeStatus === 200
        ? { id: items[0].id, revoked_at: '2026-12-03T01:00:00Z' }
        : {
            type: 'https://mlaa.dev/problems/version_conflict',
            title: '그 사이 다른 저장이 있었습니다',
            status: 409,
            code: 'version_conflict',
            detail: '회수할 수 없는 초대입니다 — 지금 상태: 쓰임',
          },
    );
  }
  return answer(200, {});
};

beforeEach(() => {
  seen = [];
  revokeStatus = 200;
  items = [
    {
      id: '019ac0de-0000-7000-8000-0000000000b1',
      memo: '3월 행사',
      status: '안 쓰임',
      created_at: '2026-12-02T01:00:00Z',
      expires_at: '2026-12-09T15:00:00Z',
      issued_by: '운영 담당',
    },
    {
      id: '019ac0de-0000-7000-8000-0000000000b2',
      status: '회수됨',
      created_at: '2026-12-01T01:00:00Z',
      expires_at: '2026-12-08T15:00:00Z',
      revoked_at: '2026-12-01T02:00:00Z',
      revoke_reason: '잘못 보냄',
      issued_by: '운영 담당',
    },
  ];
  client.defaults.adapter = adapter;
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function open() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <InvitationsSection />
    </QueryClientProvider>,
  );
}

/** 표는 읽는 동안에도 뼈대로 그려진다 — 줄이 온 뒤의 표를 돌려준다 */
async function loaded(): Promise<HTMLElement> {
  await screen.findByText('3월 행사', {}, { timeout: 5000 });
  return screen.getByRole('table', { name: '가입 초대 표' });
}

test('초대마다 메모 · 상태 · 기한 · 회수 이유 · 만든 사람을 보이고, 안 쓰인 초대에만 회수 단추가 있다', async () => {
  open();

  const table = await loaded();
  expect(within(table).getByText('3월 행사')).toBeInTheDocument();
  expect(within(table).getByText('안 쓰임')).toBeInTheDocument();
  expect(within(table).getByText('회수됨')).toBeInTheDocument();
  expect(within(table).getByText('잘못 보냄')).toBeInTheDocument();
  expect(within(table).getAllByText('운영 담당')).toHaveLength(2);
  expect(within(table).getAllByRole('button', { name: /초대 회수$/ })).toHaveLength(1);
});

test('초대를 만들면 링크와 코드를 한 번 보이고, 닫으면 다시 볼 수 없다', async () => {
  open();
  await loaded();

  fireEvent.click(screen.getByRole('button', { name: '초대 만들기' }));
  const form = screen.getByRole('form', { name: '초대 만들기' });
  expect(within(form).getByLabelText(/기한/)).toHaveValue(serviceDate(7));
  expect(within(form).getByText('선택')).toBeInTheDocument();
  fireEvent.change(within(form).getByLabelText(/받는 사람 메모/), {
    target: { value: ' 예비 초대 ' },
  });
  fireEvent.click(within(form).getByRole('button', { name: '만들기' }));

  const once = (await screen.findByRole('heading', { name: '초대 링크와 코드' })).closest(
    'section',
  ) as HTMLElement;
  expect(within(once).getByText(CODE)).toBeInTheDocument();
  expect(within(once).getByText(`http://localhost/signup#${CODE}`)).toBeInTheDocument();
  expect(
    screen.getByText('초대를 만들었습니다 — 링크와 코드는 지금만 보입니다'),
  ).toBeInTheDocument();
  const made = seen.find((entry) => entry.call === 'POST /api/v1/ops/invitations');
  expect(made?.body).toEqual({ expires_on: serviceDate(7), memo: '예비 초대' });

  fireEvent.click(within(once).getByRole('button', { name: '닫기' }));
  expect(screen.queryByText(CODE)).toBeNull();
});

test('기한이 30일 뒤를 넘으면 만들지 않고 까닭을 칸 아래에 보인다', async () => {
  open();
  await loaded();

  fireEvent.click(screen.getByRole('button', { name: '초대 만들기' }));
  const form = screen.getByRole('form', { name: '초대 만들기' });
  fireEvent.change(within(form).getByLabelText(/기한/), { target: { value: serviceDate(31) } });
  fireEvent.click(within(form).getByRole('button', { name: '만들기' }));

  expect(
    await within(form).findByText('오늘부터 30일 뒤까지의 날을 골라 주세요'),
  ).toBeInTheDocument();
  expect(seen.some((entry) => entry.call === 'POST /api/v1/ops/invitations')).toBe(false);
});

test('회수는 이유를 적고 한 번 확인받은 뒤에 한다', async () => {
  open();
  const table = await loaded();

  fireEvent.click(within(table).getByRole('button', { name: '3월 행사 초대 회수' }));
  const form = screen.getByRole('form', { name: '초대 회수' });
  fireEvent.click(within(form).getByRole('button', { name: '회수' }));
  expect(within(form).getByText('회수 이유를 적어 주세요')).toBeInTheDocument();

  fireEvent.change(within(form).getByLabelText('회수 이유'), { target: { value: '잘못 만듦' } });
  fireEvent.click(within(form).getByRole('button', { name: '회수' }));
  expect(
    within(form).getByText('이 초대는 더 쓸 수 없게 됩니다 — 되돌릴 수 없습니다'),
  ).toBeInTheDocument();
  expect(seen.some((entry) => entry.call.endsWith('/revoke'))).toBe(false);
  fireEvent.click(within(form).getByRole('button', { name: '회수하기' }));

  expect(await screen.findByText('회수했습니다')).toBeInTheDocument();
  const revoked = seen.find((entry) => entry.call.endsWith('/revoke'));
  expect(revoked?.call).toBe(
    'POST /api/v1/ops/invitations/019ac0de-0000-7000-8000-0000000000b1/revoke',
  );
  expect(revoked?.body).toEqual({ reason: '잘못 만듦' });
});

test('그 사이에 쓰인 초대는 회수하지 않고 까닭을 그 칸 위에 보이며 적은 이유는 그대로 둔다', async () => {
  revokeStatus = 409;
  open();
  const table = await loaded();

  fireEvent.click(within(table).getByRole('button', { name: '3월 행사 초대 회수' }));
  const form = screen.getByRole('form', { name: '초대 회수' });
  fireEvent.change(within(form).getByLabelText('회수 이유'), { target: { value: '늦은 회수' } });
  fireEvent.click(within(form).getByRole('button', { name: '회수' }));
  fireEvent.click(within(form).getByRole('button', { name: '회수하기' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('회수하지 못했습니다');
  expect(screen.getByLabelText('회수 이유')).toHaveValue('늦은 회수');
});

test('상태를 고르면 그 조건으로 1쪽을 다시 읽는다', async () => {
  open();
  await loaded();

  fireEvent.change(screen.getByLabelText('상태'), { target: { value: '기한 지남' } });

  await screen.findByRole('table', { name: '가입 초대 표' });
  const last = seen.filter((entry) => entry.call === 'GET /api/v1/ops/invitations').at(-1);
  expect(decodeURIComponent(last?.query ?? '')).toContain('status:기한 지남');
});

test('기한 날짜의 계산 — 서비스 날짜로 오늘부터 30일 뒤까지', () => {
  const now = new Date('2026-12-02T16:30:00Z'); // 한국 시각 12-03 01:30
  expect(serviceDate(0, now)).toBe('2026-12-03');
  expect(serviceDate(7, now)).toBe('2026-12-10');
  expect(serviceDate(30, now)).toBe('2027-01-02');
  expect(validDue('2026-12-03', now)).toBe(true);
  expect(validDue('2027-01-02', now)).toBe(true);
  expect(validDue('2027-01-03', now)).toBe(false);
  expect(validDue('2026-12-02', now)).toBe(false);
  expect(validDue('', now)).toBe(false);
  // 끝 시각(다음 날 0시)은 쓸 수 있는 마지막 날로 보인다
  expect(dueDay('2026-12-09T15:00:00Z')).toBe('2026. 12. 9.');
});
