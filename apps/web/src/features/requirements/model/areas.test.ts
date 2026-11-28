import { beforeEach, expect, test, vi } from 'vitest';
import {
  getProjectsProjectIdRecords,
  postProjectsProjectIdRecords,
} from '../../../shared/api/generated/sdk.gen';
import type { RecordView } from '../../../shared/api/generated/types.gen';
import { HttpError } from '../../../shared/api/http-error';
import { nextAreaNumber } from './areas';
import { createArea, listAreas } from '../api/areas';
vi.mock('../../../shared/api/generated/sdk.gen', () => ({
  getProjectsProjectIdRecords: vi.fn(),
  postProjectsProjectIdRecords: vi.fn(),
}));
const get = vi.mocked(getProjectsProjectIdRecords);
const post = vi.mocked(postProjectsProjectIdRecords);
const area = (no: string, fieldNo?: string) =>
  ({ id: no, no, field_values: { 'rg.no': fieldNo ?? no } }) as unknown as RecordView;
const response = (items: RecordView[], total = items.length) =>
  ({ data: { items, total } }) as never;
const conflict = new HttpError({
  status: 409,
  code: 'version_conflict',
  title: '번호가 겹칩니다',
  detail: null,
  requestId: null,
});
beforeEach(() => {
  vi.resetAllMocks();
});

test('영역 번호는 빈 목록에서 시작하고 정렬·쪽 크기와 관계없이 최댓값 다음을 쓴다', () => {
  expect(nextAreaNumber([])).toBe('RG-0001');
  expect(nextAreaNumber([area('RG-0002'), area('RG-0011'), area('RG-0004', 'RG-0020')])).toBe(
    'RG-0021',
  );
});
test('기능 영역을 모든 쪽에서 읽고 다음 번호를 계산한다', async () => {
  get
    .mockResolvedValueOnce(response([area('RG-0001')], 2))
    .mockResolvedValueOnce(response([area('RG-0101')], 2));
  expect(nextAreaNumber(await listAreas('p1'))).toBe('RG-0102');
  expect(get.mock.calls.map(([options]) => options?.query?.page)).toEqual([1, 2]);
  expect(
    get.mock.calls.every(
      ([options]) => options?.path.project_id === 'p1' && options.query?.kind === '요구사항 문서',
    ),
  ).toBe(true);
});
test('충돌하면 목록을 새로 읽고 다음 번호와 새 요청 열쇠로 한 번 더 보낸다', async () => {
  get.mockResolvedValueOnce(response([])).mockResolvedValueOnce(response([area('RG-0001')]));
  post.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ data: { id: 'created' } } as never);
  expect(await createArea('p1', ' 회원 ')).toBe('created');
  expect(post.mock.calls.map(([options]) => options?.body)).toEqual([
    {
      kind: '요구사항 문서',
      title: '회원',
      field_values: { 'rg.no': 'RG-0001', 'rg.status': '후보' },
    },
    {
      kind: '요구사항 문서',
      title: '회원',
      field_values: { 'rg.no': 'RG-0002', 'rg.status': '후보' },
    },
  ]);
  expect(post.mock.calls[0][0]?.headers?.['Idempotency-Key']).not.toBe(
    post.mock.calls[1][0]?.headers?.['Idempotency-Key'],
  );
});
test('두 번째 충돌은 오류 그대로 돌려주고 세 번째로 보내지 않는다', async () => {
  get.mockResolvedValue(response([]));
  post.mockRejectedValue(conflict);
  await expect(createArea('p1', '회원')).rejects.toBe(conflict);
  expect(post).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenCalledTimes(2);
});
test('권한 거부는 재시도하지 않는다', async () => {
  const error = new HttpError({
    status: 403,
    code: 'action_not_permitted',
    title: '쓸 권한이 없습니다',
    detail: null,
    requestId: null,
  });
  get.mockResolvedValue(response([]));
  post.mockRejectedValue(error);
  await expect(createArea('p1', '회원')).rejects.toBe(error);
  expect(post).toHaveBeenCalledTimes(1);
});

test('처리 중인 요청은 번호 충돌로 보고 다시 보내지 않는다', async () => {
  const error = new HttpError({
    status: 409,
    code: 'request_in_progress',
    title: '이미 처리 중입니다',
    detail: null,
    requestId: null,
  });
  get.mockResolvedValue(response([]));
  post.mockRejectedValue(error);
  await expect(createArea('p1', '회원')).rejects.toBe(error);
  expect(post).toHaveBeenCalledTimes(1);
});
