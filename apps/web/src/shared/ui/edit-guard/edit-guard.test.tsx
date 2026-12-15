import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Link, Outlet, RouterProvider, createMemoryRouter, useNavigate } from 'react-router';
import { expect, test } from 'vitest';
import { EditGuardProvider, useEditGuard } from './edit-guard';

function Editor() {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(true);
  const guard = useEditGuard(text !== '');
  const navigate = useNavigate();
  return (
    <div>
      {open ? (
        <>
          <label>
            이름
            <input value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          <button onClick={() => guard.leave(() => setOpen(false))}>취소</button>
        </>
      ) : (
        <p>닫힘</p>
      )}
      <Link to="/other">다른 화면</Link>
      <button
        onClick={() => {
          guard.release();
          void navigate('/other');
        }}
      >
        올리기
      </button>
    </div>
  );
}

function show() {
  const router = createMemoryRouter(
    [
      {
        element: (
          <EditGuardProvider>
            <Outlet />
          </EditGuardProvider>
        ),
        children: [
          { path: '/', element: <Editor /> },
          { path: '/other', element: <p>다른 화면에 옴</p> },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
}

test('바뀐 것이 없으면 묻지 않고 떠난다', async () => {
  show();
  fireEvent.click(await screen.findByRole('link', { name: '다른 화면' }));
  expect(await screen.findByText('다른 화면에 옴')).toBeTruthy();
});

test('바뀐 것이 있으면 다른 화면으로 가기 전에 한 번 묻는다 — 계속 편집이면 남고 적은 값도 남는다', async () => {
  show();
  fireEvent.change(await screen.findByLabelText('이름'), { target: { value: '새 이름' } });
  fireEvent.click(screen.getByRole('link', { name: '다른 화면' }));
  expect(await screen.findByText('저장하지 않은 내용이 있습니다')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '계속 편집' }));
  expect(screen.queryByText('다른 화면에 옴')).toBeNull();
  expect((screen.getByLabelText('이름') as HTMLInputElement).value).toBe('새 이름');
});

test('버리고 나가기를 고르면 가려던 화면으로 간다', async () => {
  show();
  fireEvent.change(await screen.findByLabelText('이름'), { target: { value: '새 이름' } });
  fireEvent.click(screen.getByRole('link', { name: '다른 화면' }));
  fireEvent.click(await screen.findByRole('button', { name: '버리고 나가기' }));
  expect(await screen.findByText('다른 화면에 옴')).toBeTruthy();
});

test('취소도 같은 물음을 거친다', async () => {
  show();
  fireEvent.change(await screen.findByLabelText('이름'), { target: { value: '새 이름' } });
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.queryByText('닫힘')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: '버리고 나가기' }));
  expect(await screen.findByText('닫힘')).toBeTruthy();
});

test('쓰기가 성공해 틀을 푼 뒤 화면이 스스로 옮기는 이동은 묻지 않는다', async () => {
  show();
  fireEvent.change(screen.getByLabelText('이름'), { target: { value: '올릴 값' } });
  fireEvent.click(screen.getByRole('button', { name: '올리기' }));
  expect(await screen.findByText('다른 화면에 옴')).toBeInTheDocument();
  expect(screen.queryByText('저장하지 않은 내용이 있습니다')).toBeNull();
});
