import { expect, test } from 'vitest';
import type { WorkItem } from '../../../shared/api/generated/types.gen';
import {
  EMPTY_DRAFT,
  FIELD_OF_PATH,
  dayIso,
  draftOf,
  hasChildren,
  isApproved,
  phaseLabel,
  proposalChanges,
  statusTone,
  toFieldValues,
  validateDraft,
} from './work';

const item = (patch: Partial<WorkItem>): WorkItem =>
  ({
    id: 'w1',
    no: 'WBS-0001',
    title: '로그인 화면',
    version: 1,
    state: '초안',
    status: '준비 안 됨',
    field_values: {},
    ...patch,
  }) as WorkItem;

test('빈 칸은 싣지 않고(미정), 적은 칸만 값 묶음에 싣는다', () => {
  const values = toFieldValues({
    ...EMPTY_DRAFT,
    name: ' 로그인 화면 ',
    done: ' 패스키로 들어간다 ',
    order: '2',
    due: '2026-12-10',
  });
  expect(values).toEqual({
    'wbs.name': '로그인 화면',
    'wbs.done': '패스키로 들어간다',
    'wbs.level': '작업 패키지',
    'wbs.order': 2,
    'wbs.due': '2026-12-10',
  });
});

test('상위 · 시작 예정 · 추정 크기 · 고른 상태는 적었을 때만 싣는다', () => {
  const values = toFieldValues({
    ...EMPTY_DRAFT,
    name: '화면',
    done: '끝',
    parentId: 'p1',
    startPlan: '2026-12-04',
    size: ' 3일 ',
    status: '진행 중',
  });
  expect(values['wbs.parent']).toBe('p1');
  expect(values['wbs.start_plan']).toBe('2026-12-04');
  expect(values['wbs.size']).toBe('3일');
  expect(values['wbs.status']).toBe('진행 중');
});

test('이름 · 완료 기준이 비었거나 순서가 1보다 작으면 저장 전에 짚는다', () => {
  expect(validateDraft({ ...EMPTY_DRAFT, order: '0' })).toEqual({
    name: '작업 이름을 적어 주세요',
    done: '완료 기준을 적어 주세요 — 요약 작업만 비울 수 있습니다',
    order: '순서는 1 이상의 수로 적어 주세요',
  });
  expect(validateDraft({ ...EMPTY_DRAFT, name: '화면', done: '끝', order: '3' })).toEqual({});
});

test('마감이 시작 예정보다 앞이면 마감 칸을 짚는다', () => {
  expect(
    validateDraft({
      ...EMPTY_DRAFT,
      name: '화면',
      done: '끝',
      startPlan: '2026-12-10',
      due: '2026-12-09',
    }),
  ).toEqual({ due: '마감이 시작 예정보다 앞입니다' });
});

test('지금 값에서 입력을 만든다 — 없는 칸은 빈 칸', () => {
  const draft = draftOf(
    item({
      field_values: {
        'wbs.name': '로그인 화면',
        'wbs.level': '요약',
        'wbs.order': 3,
        'wbs.done': '끝',
        'wbs.due': '2026-12-10',
      } as never,
    }),
  );
  expect(draft).toEqual({
    name: '로그인 화면',
    level: '요약',
    parentId: '',
    order: '3',
    done: '끝',
    startPlan: '',
    due: '2026-12-10',
    size: '',
    status: '',
    phase: '',
    code: '',
    actualStartSrc: '',
    actualEndSrc: '',
  });
});

test('단계는 맨 위 작업만 싣고, 요약은 완료 기준을 비울 수 있으며, 가져온 실제 날짜는 그대로 잇는다', () => {
  const top = { ...EMPTY_DRAFT, name: '설계', level: '요약', phase: '설계', code: ' D-1 ' };
  expect(validateDraft(top)).toEqual({});
  expect(toFieldValues(top)).toEqual({
    'wbs.name': '설계',
    'wbs.level': '요약',
    'wbs.order': 1,
    'wbs.phase': '설계',
    'wbs.code': 'D-1',
  });
  const child = toFieldValues({
    ...top,
    level: '작업 패키지',
    done: '끝',
    parentId: 'p1',
    actualStartSrc: '2026-11-02',
    actualEndSrc: '2026-11-05',
  });
  expect(child['wbs.phase']).toBeUndefined();
  expect(child['wbs.actual_start_src']).toBe('2026-11-02');
  expect(child['wbs.actual_end_src']).toBe('2026-11-05');
  expect(phaseLabel('배포·운영')).toBe('배포 · 운영');
  expect(phaseLabel(undefined)).toBe('단계 없음');
});

test('서버가 짚은 칸 경로를 입력 칸으로 옮긴다', () => {
  expect(FIELD_OF_PATH['/field_values/wbs.parent']).toBe('parentId');
  expect(FIELD_OF_PATH['/field_values/wbs.due']).toBe('due');
  expect(FIELD_OF_PATH['/title']).toBe('name');
});

test('날짜 글은 그 날의 낮으로 읽는다 — 시간대에 따라 하루가 밀리지 않는다', () => {
  expect(dayIso('2026-12-10')).toBe('2026-12-10T12:00:00');
  expect(dayIso('2026-12-10T00:00:00Z')).toBeUndefined();
  expect(dayIso(undefined)).toBeUndefined();
});

test('문제 상태는 눈에 띄는 색, 끝난 것은 차분한 색', () => {
  expect(statusTone('차단')).toBe('danger');
  expect(statusTone('재확인 필요')).toBe('warning');
  expect(statusTone('완료')).toBe('success');
  expect(statusTone('진행 중')).toBe('progress');
  expect(statusTone('다음 예정')).toBe('info');
  expect(statusTone('준비 안 됨')).toBe('neutral');
});

test('하위 작업 수와 승인본 여부', () => {
  expect(hasChildren(item({}))).toBe(false);
  expect(hasChildren(item({ children_done: 1, children_left: 0 }))).toBe(true);
  expect(isApproved(item({ state: '승인' }))).toBe(true);
  expect(isApproved(item({}))).toBe(false);
});

test('변경 요청에는 바뀐 칸만 싣는다 — 비운 칸은 null, 이름이 바뀌면 제목도 함께', () => {
  const before = {
    ...EMPTY_DRAFT,
    name: '로그인 화면',
    done: '화면이 뜬다',
    due: '2026-12-10',
    size: '3일',
  };
  expect(proposalChanges(before, before)).toEqual([]);
  expect(
    proposalChanges(before, { ...before, due: '2026-12-15', size: '', status: '진행 중' }),
  ).toEqual([
    { path: { field: 'wbs.due' }, new_value: '2026-12-15' },
    { path: { field: 'wbs.size' }, new_value: null },
    { path: { field: 'wbs.status' }, new_value: '진행 중' },
  ]);
  expect(proposalChanges(before, { ...before, name: '들어가기 화면' })).toEqual([
    { path: { field: 'wbs.name' }, new_value: '들어가기 화면' },
    { path: { field: 'title' }, new_value: '들어가기 화면' },
  ]);
});
