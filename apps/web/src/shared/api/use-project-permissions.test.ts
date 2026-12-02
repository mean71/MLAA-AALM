import { describe, expect, it } from 'vitest';
import { canDoIn, canWriteKind, readOnlyWhenArchived } from './use-project-permissions';

const permissions = {
  scope_kind: '프로젝트' as const,
  authz_version: 3,
  actions: [
    'P-VIEW-CONTENT',
    'P-VIEW-META',
    'P-REQ',
    'P-CHANGE-PROPOSE',
    'P-BASELINE-CHANGE',
    'P-PROJECT',
  ],
  record_kind_actions: { 요구: 'P-REQ' },
};

describe('보관한 프로젝트의 화면 권한', () => {
  it('보관하지 않은 프로젝트는 행위를 그대로 둔다', () => {
    const data = readOnlyWhenArchived({ ...permissions, project_archived: false });
    expect(canWriteKind(data, '요구')).toBe(true);
    expect(canDoIn(data, 'P-CHANGE-PROPOSE')).toBe(true);
  });

  it('보관한 프로젝트는 쓰기 행위를 빼고 읽기와 프로젝트 설정(보관 풀기)만 남긴다', () => {
    const data = readOnlyWhenArchived({ ...permissions, project_archived: true });
    expect(canWriteKind(data, '요구')).toBe(false);
    expect(canDoIn(data, 'P-CHANGE-PROPOSE')).toBe(false);
    expect(canDoIn(data, 'P-BASELINE-CHANGE')).toBe(false);
    expect(canDoIn(data, 'P-VIEW-CONTENT')).toBe(true);
    expect(canDoIn(data, 'P-PROJECT')).toBe(true);
  });
});
