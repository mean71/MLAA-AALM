import { describe, expect, test } from 'vitest';
import {
  changesOf,
  checkMachine,
  checkProgram,
  elementOf,
  layersOf,
  machineDraft,
  machineValues,
  packagePath,
  programDraft,
  programValues,
  usedBy,
} from './detailed-write';

const STORED = {
  'stm.table': 'tbl-1',
  sts_lines: [
    { line_id: 1, 'sts.name': '접수', 'sts.start': true, 'sts.end': false },
    { line_id: 2, 'sts.name': '완료', 'sts.start': false, 'sts.end': true },
  ],
  stt_lines: [
    { line_id: 3, 'stt.no': 'T-1', 'stt.from': '(없음)', 'stt.event': '주문', 'stt.to': '접수' },
    { line_id: 4, 'stt.no': 'T-2', 'stt.from': '접수', 'stt.event': '수령', 'stt.to': '완료' },
  ],
};

describe('상태 전이 편집', () => {
  test('고치지 않으면 저장 값이 그대로다', () => {
    expect(changesOf(STORED, machineValues(machineDraft('주문', STORED), STORED))).toEqual([]);
  });

  test('상태 이름을 바꾸면 그 상태를 가리키던 전이가 따라온다', () => {
    const draft = machineDraft('주문', STORED);
    draft.states[0]!.name = '주문 접수';
    expect(checkMachine(draft)).toEqual({});
    const changes = changesOf(STORED, machineValues(draft, STORED));
    expect(changes.map((c) => `${c.path.array}:${c.path.line_id}`)).toEqual([
      'sts_lines:1',
      'stt_lines:3',
      'stt_lines:4',
    ]);
    expect(changes[2]!.new_value).toMatchObject({ 'stt.from': '주문 접수', 'stt.no': 'T-2' });
  });

  test('새 줄은 임시 열쇠로 내고 전이 번호는 비워 둔다', () => {
    const draft = machineDraft('주문', STORED);
    draft.transitions.push({
      key: 'new1',
      from: draft.states[0]!.key,
      to: draft.states[1]!.key,
      event: '취소',
      cond: '',
      perm: '',
    });
    expect(changesOf(STORED, machineValues(draft, STORED))).toEqual([
      {
        path: { array: 'stt_lines', client_line_key: 'new1' },
        new_value: { 'stt.from': '접수', 'stt.event': '취소', 'stt.to': '완료' },
      },
    ]);
  });

  test('시작이 둘이거나 이름이 겹치거나 전이가 비면 걸린다', () => {
    const draft = machineDraft('', STORED);
    draft.states[1]!.start = true;
    draft.states[1]!.name = '접수';
    draft.transitions[1]!.to = '';
    draft.transitions[1]!.event = ' ';
    const found = checkMachine(draft);
    expect(Object.keys(found).sort()).toEqual(
      ['event:t4', 'state:s2', 'states', 'title', 'to:t4', 'transitions'].sort(),
    );
  });

  test('전이가 가리키는 상태의 수를 센다', () => {
    const draft = machineDraft('주문', STORED);
    expect(usedBy(draft, draft.states[0]!.key)).toBe(2);
    expect(usedBy(draft, draft.states[1]!.key)).toBe(1);
  });
});

const element = (id: string, values: Record<string, string>) =>
  [id, elementOf({ id, title: id, field_values: values })] as const;

const ELEMENTS = new Map([
  element('api', {
    'ael.kind': '컨테이너',
    'ael.code_root': 'apps/api/src/',
    'ael.layout': '기능 먼저',
    'ael.frame': 'frame',
  }),
  element('base', {
    'ael.kind': '컴포넌트',
    'ael.comp_kind': '묶음 폴더',
    'ael.parent': 'api',
    'ael.folder': 'foundation',
  }),
  element('records', {
    'ael.kind': '컴포넌트',
    'ael.comp_kind': '모듈',
    'ael.parent': 'base',
    'ael.folder': 'records',
  }),
  element('adapter', {
    'ael.kind': '컴포넌트',
    'ael.comp_kind': '예외 폴더',
    'ael.parent': 'records',
    'ael.folder': 'adapter',
  }),
  element('service', { 'ael.kind': '계층', 'ael.parent': 'frame', 'ael.folder': 'service' }),
  element('other', { 'ael.kind': '계층', 'ael.parent': 'frame2', 'ael.folder': 'ui' }),
]);

describe('프로그램의 패키지 경로', () => {
  test('코드 뿌리 · 묶음 · 모듈 · 계층을 잇는다', () => {
    expect(packagePath(ELEMENTS, 'records', 'service', '')).toEqual({
      path: 'apps/api/src/foundation/records/service',
    });
  });

  test('예외 폴더를 고르면 계층 대신 그 폴더를 쓴다', () => {
    expect(packagePath(ELEMENTS, 'records', 'service', 'adapter')).toEqual({
      path: 'apps/api/src/foundation/records/adapter',
    });
  });

  test('비면 까닭을 낸다', () => {
    expect(packagePath(ELEMENTS, '', '', '')).toEqual({ path: null, why: '모듈이 비어 있습니다' });
    expect(packagePath(ELEMENTS, 'records', '', '')).toEqual({
      path: null,
      why: '계층이 비어 있습니다',
    });
  });

  test('계층은 그 컨테이너가 따르는 규칙 틀의 것만 고른다', () => {
    expect(layersOf(ELEMENTS, 'records').map((e) => e.id)).toEqual(['service']);
    const draft = programDraft('A', '', { 'pgm.module': 'records', 'pgm.layer': 'other' });
    expect(checkProgram(draft, ELEMENTS, [])['pgm.layer']).toContain('그 계층이 없습니다');
  });

  test('같은 모듈 · 종류에 같은 이름이면 걸리고, 빈 칸은 저장 값에서 뺀다', () => {
    const draft = programDraft('A', '', { 'pgm.module': 'records' });
    expect(checkProgram(draft, ELEMENTS, [{ title: 'A', module: 'records', kind: '' }])).toEqual({
      title: '같은 프로그램이 이미 있습니다',
    });
    expect(programValues(draft, { 'pgm.input': '옛 글' })).toEqual({ 'pgm.module': 'records' });
  });
});
