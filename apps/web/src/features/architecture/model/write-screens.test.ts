import { expect, test } from 'vitest';

import {
  carryValues,
  CONTAINER_KINDS,
  elementDefaults,
  elementFields,
  ELEMENT_KINDS,
  isElementKind,
  scenarioScreen,
} from './write-screens';

const keys = (kind: (typeof ELEMENT_KINDS)[number]) => elementFields(kind).map((f) => f.key);

test('요소는 종류를 고르면 그 종류의 칸만 남는다', () => {
  expect(keys('컨테이너')).toEqual(
    expect.arrayContaining(['ael.ckind', 'ael.resp', 'ael.code_root', 'ael.tech']),
  );
  expect(keys('컨테이너')).not.toContain('ael.node_kind');
  expect(keys('배포 노드')).toEqual(
    expect.arrayContaining(['ael.node_kind', 'ael.env', 'ael.parent', 'ael.spec']),
  );
  expect(keys('배포 노드')).not.toContain('ael.ckind');
  expect(keys('바깥 시스템')).toContain('ael.provider');
  expect(keys('사람')).toEqual(['ael.kind', 'ael.phase']);
});

test('대상 시스템의 현행 · 목표는 현행으로 두고 묻지 않는다', () => {
  expect(elementDefaults('대상 시스템')['ael.phase']).toBe('현행');
  const phase = elementFields('대상 시스템').find((f) => f.key === 'ael.phase');
  expect(phase?.readOnly).toBe(true);
});

test('종류를 바꾸면 새 종류에 없는 칸의 값은 버려진다', () => {
  const next = carryValues('사람', {
    'ael.kind': '컨테이너',
    'ael.phase': '목표',
    'ael.ckind': '서버 앱',
    'ael.resp': '요청 처리',
  });
  expect(next).toEqual({ 'ael.kind': '사람', 'ael.phase': '목표' });
});

test('종류 이름 검사와 컨테이너 종류 값', () => {
  expect(isElementKind('컨테이너')).toBe(true);
  expect(isElementKind('컴포넌트')).toBe(false);
  expect(CONTAINER_KINDS).toContain('DB');
});

test('늘 값이 있어야 하는 시나리오 칸에는 「선택」이 붙지 않는다', () => {
  const required = scenarioScreen()
    .fields.filter((field) => field.required)
    .map((field) => field.label);
  expect(required).toEqual(['품질 속성', '자극', '응답', '목표치 근거', '중요도', '난이도']);
});
