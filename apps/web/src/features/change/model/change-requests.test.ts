import { expect, test } from 'vitest';
import { recordPath, resubmitValues, type ChangeRequest } from './change-requests';

test('변경 요청의 대상 기록은 종류에 맞는 화면으로 연다', () => {
  expect(recordPath('p1', '요구', 'r1')).toBe('/projects/p1/requirements/r1');
  // 기능 영역은 상세 화면이 따로 없고 요구사항 목록의 목차에서 편집한다
  expect(recordPath('p1', '요구사항 문서', 'a1')).toBe('/projects/p1/requirements');
  // 여는 화면이 없는 종류는 링크를 두지 않는다
  expect(recordPath('p1', '테이블', 't1')).toBeNull();
});

test('다시 올리기 — 그 기록에서 바꾸려던 칸 값만 옮기고 줄 · 배열 칸은 수로 센다', () => {
  const request: ChangeRequest = {
    id: 'cr-1',
    status: '낡음',
    acc_id: 'a1',
    change_request_at: '2026-12-01T00:00:00Z',
    targets: [
      {
        target_id: 'r1',
        seen_ver: 2,
        changes: [
          { path: { field: 'title' }, old: '앞', new_value: '바꾸려던 이름' },
          { path: { field: 'req.status' }, old: '후보', new_value: '보류' },
          { path: { array: 'aci_lines', line_id: 3 }, new_value: { 'aci.text': '줄' } },
          { path: { field: 'rqa.area' }, new_value: ['보안'] },
        ],
      },
    ],
  };
  expect(resubmitValues(request, 'r1')).toEqual({
    values: { title: '바꾸려던 이름', 'req.status': '보류' },
    skipped: 2,
  });
  expect(resubmitValues(request, 'r2')).toBeNull();
});
