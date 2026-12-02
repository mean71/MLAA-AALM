import { describe, expect, it } from 'vitest';
import { shouldInvalidate } from './invalidation';
import { qOptions } from './queries.generated';

describe('생성 무효화 표와 범위', () => {
  it('기록 쓰기 뒤 같은 프로젝트의 목록·문서와 해당 상세를 다시 읽는다', () => {
    const writes = ['put_records_record_id'] as const;
    const scope = { project_id: 'p1', record_id: 'r1' };
    expect(
      shouldInvalidate(
        qOptions('Q-0023-01', 'get_projects_project_id_records', { path: { project_id: 'p1' } })
          .queryKey,
        writes,
        scope,
      ),
    ).toBe(true);
    expect(
      shouldInvalidate(
        qOptions('Q-0023-02', 'get_records_record_id', { path: { record_id: 'r1' } }).queryKey,
        writes,
        scope,
      ),
    ).toBe(true);
    expect(
      shouldInvalidate(
        qOptions('Q-0046-01', { path: { project_id: 'p1', form: '요구사항 정의서' } }).queryKey,
        writes,
        scope,
      ),
    ).toBe(true);
  });
  it('다른 프로젝트·다른 기록과 무관한 공용 조회는 제외한다', () => {
    const writes = ['put_records_record_id'] as const;
    const scope = { project_id: 'p1', record_id: 'r1' };
    expect(
      shouldInvalidate(
        qOptions('Q-0023-01', 'get_projects_project_id_records', { path: { project_id: 'p2' } })
          .queryKey,
        writes,
        scope,
      ),
    ).toBe(false);
    expect(
      shouldInvalidate(
        qOptions('Q-0023-02', 'get_records_record_id', { path: { record_id: 'r2' } }).queryKey,
        writes,
        scope,
      ),
    ).toBe(false);
    expect(shouldInvalidate(qOptions('Q-0040-09', undefined).queryKey, writes, scope)).toBe(false);
    expect(shouldInvalidate(['unrelated'], writes, scope)).toBe(false);
  });
  it('역할 할당·회수 뒤 사용자 상세와 목록을 다시 읽는다', () => {
    for (const write of ['post_org_role_grants', 'post_org_role_grants_grant_id_revoke'] as const) {
      expect(
        shouldInvalidate(qOptions('Q-0019-17', { path: { account_id: 'a1' } }).queryKey, [write], {
          account_id: 'a1',
        }),
      ).toBe(true);
      expect(
        shouldInvalidate(qOptions('Q-0019-03', undefined).queryKey, [write], { account_id: 'a1' }),
      ).toBe(true);
    }
  });
});
