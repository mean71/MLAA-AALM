import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { client } from '../../../shared/api/client';
import { createQueryClient } from '../../../shared/api/query-client';
import { BatchAnswerPage } from './batch-answer-page';
import { RequestsPage } from './requests-page';

const originalAdapter = client.defaults.adapter;
let calls: Array<{ method: string; path: string; body: unknown }> = [];
let status = '열림';

const OPTIONS = [
  { line_id: 1, 'opt.no': '1', 'opt.name': '둔다', 'opt.effect': '바로 낸다' },
  { line_id: 2, 'opt.no': '2', 'opt.name': '두지 않는다', 'opt.effect': '문서에서 낸다' },
];

const item = () => ({
  id: 'q1',
  no: 'DQ-0001',
  title: '목록에 내보내기를 둘까',
  version: 1,
  state: '초안',
  status,
  unchecked_count: 0,
  field_values: {
    'ji.question': '목록에 내보내기를 둘까',
    'ji.class': '화면',
    'ji.kind': '제품 동작',
    'ji.bundle': '가',
    'ji.reco': 2,
    opt_lines: OPTIONS,
    jb_lines: [{ line_id: 3, 'jb.no': '1', 'jb.text': '로그를 봤다', 'jb.mark': '확인함' }],
  },
});

const adapter: AxiosAdapter = (config) => {
  const path = (config.url ?? '').split('?')[0];
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : undefined;
  calls.push({ method: config.method ?? '', path, body });
  let data: unknown = { items: [], total: 0, page: 1, size: 25 };
  let code = 200;
  if (path === '/api/v1/me/permissions')
    data = {
      actions: ['P-VIEW-CONTENT', 'P-JUDGMENT-DRAFT'],
      project_archived: false,
      record_kind_actions: {},
    };
  else if (path === '/api/v1/projects/p1/judgment-items')
    data = { items: [item()], total: 1, page: 1, size: 25 };
  else if (path === '/api/v1/projects/p1/judgment-form')
    data = {
      groups: [
        {
          bundle: '가',
          items: [
            {
              id: 'q1',
              version: 1,
              no: 'DQ-0001',
              question: '목록에 내보내기를 둘까',
              reco: 2,
              basis: [{ text: '로그를 봤다', mark: '확인함' }],
              options: [
                { line_id: 1, name: '둔다', effect: '바로 낸다' },
                { line_id: 2, name: '두지 않는다', effect: '문서에서 낸다' },
              ],
            },
          ],
        },
      ],
    };
  else if (path === '/api/v1/projects/p1/judgment-answers')
    data = { batch_id: 'b1', results: [{ item_id: 'q1', result: '기록됨' }] };
  else if (path === '/api/v1/records/q1/judgment-close') data = { id: 'q1', version: 2 };
  else if (path === '/api/v1/projects/p1/records' && config.method === 'post') {
    data = { id: 'q9', version: 1 };
    code = 201;
  }
  return Promise.resolve({ data, status: code, statusText: '', headers: {}, config });
};

beforeEach(() => {
  calls = [];
  status = '열림';
  client.defaults.adapter = adapter;
});
afterEach(() => {
  client.defaults.adapter = originalAdapter;
});

function show(path: string) {
  const Stub = createRoutesStub([
    { path: '/projects/p1/decision-requests', Component: () => <RequestsPage projectId="p1" /> },
    {
      path: '/projects/p1/decision-requests/batch-answer',
      Component: () => <BatchAnswerPage projectId="p1" />,
    },
    { path: '*', Component: () => <p>다른 화면</p> },
  ]);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Stub initialEntries={[path]} />
    </QueryClientProvider>,
  );
}

const writes = () => calls.filter((call) => call.method === 'post');

test('목록 — 줄을 펼쳐 선택지와 근거를 읽고 닫는다', async () => {
  show('/projects/p1/decision-requests');
  fireEvent.click(await screen.findByRole('button', { name: '목록에 내보내기를 둘까' }));
  const options = screen.getByRole('list', { name: 'DQ-0001 선택지' });
  expect(within(options).getAllByRole('listitem')).toHaveLength(2);
  expect(options).toHaveTextContent('두지 않는다 (추천)');
  fireEvent.change(screen.getByLabelText('닫는 방식'), { target: { value: '보류' } });
  fireEvent.click(screen.getByRole('button', { name: '물음 닫기' }));
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(writes()[0]).toMatchObject({
    path: '/api/v1/records/q1/judgment-close',
    body: { base_version: 1, close: '보류' },
  });
});

test('보류는 다시 연다 — 닫음 값 없이 보낸다', async () => {
  status = '보류';
  show('/projects/p1/decision-requests');
  fireEvent.click(await screen.findByRole('button', { name: '목록에 내보내기를 둘까' }));
  fireEvent.click(screen.getByRole('button', { name: '다시 열기' }));
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(writes()[0].body).toEqual({ base_version: 1, close: null });
});

test('올리기 — 빠진 칸을 알리고, 추천은 선택지 차례의 번호로 보낸다', async () => {
  show('/projects/p1/decision-requests?new=1');
  const panel = await screen.findByRole('dialog', { name: '결정 요청 올리기' });
  fireEvent.click(within(panel).getByRole('button', { name: '올리기' }));
  expect(within(panel).getByText('물음을 적어 주세요')).toBeInTheDocument();
  expect(writes()).toHaveLength(0);

  const fill = (label: string, value: string) =>
    fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
  fill('물음', '언제 낼까');
  fill('분류', '화면');
  fill('종류', '제품 동작');
  fill('선택지 1 이름', '지금');
  fill('선택지 1 — 고르면 무엇이 바뀌나', '바로 보인다');
  fill('선택지 2 이름', '뒤');
  fill('선택지 2 — 고르면 무엇이 바뀌나', '미뤄진다');
  fill('추천', 'o2');
  fill('근거 1', '써 봤다');
  fireEvent.click(within(panel).getByRole('button', { name: '올리기' }));
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(writes()[0].body).toMatchObject({
    kind: '결정 요청',
    title: '언제 낼까',
    field_values: {
      'ji.reco': 2,
      jb_lines: [{ client_line_key: 'b1', 'jb.text': '써 봤다', 'jb.mark': '확인함' }],
    },
  });
});

test('일괄 응답 — 추천이 골라진 채 시작하고, 건너뛴 것은 보내지 않는다', async () => {
  show('/projects/p1/decision-requests/batch-answer');
  const recommended = await screen.findByRole('radio', { name: /두지 않는다/ });
  expect(recommended).toBeChecked();
  expect(screen.getByRole('table', { name: '물음 차례' })).toHaveTextContent(
    '가 · 추천대로 한 번에',
  );
  expect(screen.getByRole('list', { name: '근거' })).toHaveTextContent('확인함');
  fireEvent.click(screen.getByRole('checkbox', { name: '이번엔 답하지 않음' }));
  expect(screen.getByRole('button', { name: '보내기' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '이번엔 답하지 않음' }));
  fireEvent.click(screen.getByRole('radio', { name: /^둔다/ }));
  expect(screen.getByText('추천과 다름', { selector: 'span' })).toBeInTheDocument();
  expect(
    screen.getByText(/보낼 1 · 추천과 다름 1 · 답하지 않음 0 · 고르지 않음 0/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '보내기' }));
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(writes()[0].body).toEqual({
    answers: [{ item_id: 'q1', item_version: 1, choice: 1 }],
  });
  expect(await screen.findByRole('heading', { name: '보낸 결과' })).toBeInTheDocument();
});

test('선택지와 근거를 더하면 더한 줄의 첫 칸으로 초점이 간다', async () => {
  show('/projects/p1/decision-requests?new=1');
  const panel = await screen.findByRole('dialog', { name: '결정 요청 올리기' });
  fireEvent.click(within(panel).getByRole('button', { name: '선택지 더하기' }));
  expect(within(panel).getByLabelText('선택지 3 이름')).toHaveFocus();
  fireEvent.click(within(panel).getByRole('button', { name: '근거 더하기' }));
  expect(within(panel).getByLabelText('근거 2')).toHaveFocus();
});
