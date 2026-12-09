import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { HttpError } from '../../../shared/api/http-error';
import { ProjectExportItem } from './project-export-item';

function mount(download: () => Promise<void>) {
  return render(
    <ProjectExportItem
      projectId="p1"
      projectName="예약 서비스"
      designId="PG-REQ-12:b-exp"
      download={download as never}
    />,
  );
}

test('단추 하나가 문서 도구 칸에 있고 누르면 받은 뒤 파일 이름을 알린다', async () => {
  const download = vi.fn(async () => undefined);
  mount(download);
  const button = screen.getByRole('button', { name: '이 프로젝트 전체(JSON)' });
  expect(button.getAttribute('data-design-id')).toBe('PG-REQ-12:b-exp');
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('내려받았습니다'));
  expect(download).toHaveBeenCalledTimes(1);
  expect(download.mock.calls[0]).toEqual(['p1', expect.stringContaining('예약 서비스 전체')]);
});

test('서버가 상한으로 거절하면 까닭을 알림으로 보인다', async () => {
  mount(async () => {
    throw new HttpError({
      status: 422,
      code: 'value_check_failed',
      title: '입력 값이 조건에 맞지 않습니다',
      detail: '한 번에 내려받을 수 있는 20000건을 넘습니다',
      requestId: null,
    });
  });
  fireEvent.click(screen.getByRole('button', { name: '이 프로젝트 전체(JSON)' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('내려받지 못했습니다');
  expect(alert.textContent).toContain('20000건');
});

test('받는 동안은 다시 눌리지 않는다', async () => {
  let release: () => void = () => undefined;
  const download = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  mount(download);
  fireEvent.click(screen.getByRole('button', { name: '이 프로젝트 전체(JSON)' }));
  const busy = await screen.findByRole('button', { name: '파일을 만드는 중…' });
  fireEvent.click(busy);
  expect(download).toHaveBeenCalledTimes(1);
  release();
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('내려받았습니다'));
});
