import { beforeEach, expect, test, vi } from 'vitest';
import {
  getProjectsProjectIdRequirementAreas,
  postProjectsProjectIdRecords,
} from '../../../shared/api/generated/sdk.gen';
import { HttpError } from '../../../shared/api/http-error';
import { areaFields, readAreaValues, type AreaItem } from './areas';
import { createArea, listAreas } from '../api/areas';
vi.mock('../../../shared/api/generated/sdk.gen', () => ({
  getProjectsProjectIdRequirementAreas: vi.fn(),
  postProjectsProjectIdRecords: vi.fn(),
}));
const get = vi.mocked(getProjectsProjectIdRequirementAreas);
const post = vi.mocked(postProjectsProjectIdRecords);
const area = (no: string) => ({ id: no, no, version: 1, state: '초안' }) as AreaItem;
const response = (items: AreaItem[], total = items.length) => ({ data: { items, total } }) as never;
beforeEach(() => {
  vi.resetAllMocks();
});

test('기능 영역은 영역 목록 연산에서 모든 쪽을 읽고 폐기한 것도 함께 받는다', async () => {
  get
    .mockResolvedValueOnce(response([area('RG-0001')], 2))
    .mockResolvedValueOnce(response([area('RG-0002')], 2));
  expect((await listAreas('p1')).map((item) => item.no)).toEqual(['RG-0001', 'RG-0002']);
  expect(get.mock.calls.map(([options]) => options?.query)).toEqual([
    { include_discarded: true, page: 1, size: 100 },
    { include_discarded: true, page: 2, size: 100 },
  ]);
});
test('쓰임을 주면 그 쓰임의 영역만 읽는다', async () => {
  get.mockResolvedValueOnce(response([area('RG-0001')]));
  await listAreas('p1', 'select');
  expect(get.mock.calls[0][0]?.query).toEqual({ use: 'select', page: 1, size: 100 });
});
test('만들 때 번호를 보내지 않고 고른 상태를 싣는다 — 번호는 서버가 매긴다', async () => {
  post.mockResolvedValueOnce({ data: { id: 'created' } } as never);
  expect(await createArea('p1', { name: ' 회원 ', status: '후보' }, 'k1')).toBe('created');
  expect(post.mock.calls[0][0]?.body).toEqual({
    kind: '요구사항 문서',
    title: '회원',
    field_values: { 'rg.status': '후보', 'rg.abbr': undefined, 'rg.order': undefined },
  });
  expect(post.mock.calls[0][0]?.headers?.['Idempotency-Key']).toBe('k1');
});
test('충돌은 다시 보내지 않고 오류 그대로 돌려준다', async () => {
  const conflict = new HttpError({
    status: 409,
    code: 'request_in_progress',
    title: '이미 처리 중입니다',
    detail: null,
    requestId: null,
  });
  post.mockRejectedValue(conflict);
  await expect(createArea('p1', { name: '회원', status: '후보' }, 'k1')).rejects.toBe(conflict);
  expect(post).toHaveBeenCalledTimes(1);
});
test('칸 묶음에 남은 옛 번호는 고치기에 다시 싣지 않고 있던 상위 값은 남긴다', () => {
  expect(
    readAreaValues({
      field_values: { 'rg.no': 'RG-0001', 'rg.status': '보류', 'rg.parent': 'a0' },
    }),
  ).toEqual({ 'rg.status': '보류', 'rg.parent': 'a0' });
  expect(areaFields({ name: '회원', status: '폐기', abbr: ' MB ', order: 2 })).toEqual({
    'rg.status': '폐기',
    'rg.abbr': 'MB',
    'rg.order': 2,
  });
});
