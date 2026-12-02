import { describe, expect, it } from 'vitest';
import { isImpactChanged, problemShape } from './problem-display';

describe('실패를 보이는 모양 고르기', () => {
  it('볼 수 없음은 없음 화면이다 — 권한 없음과 가르지 않는다', () => {
    expect(problemShape({ status: 404, code: 'not_visible' })).toBe('not-found');
    expect(problemShape({ status: 404, code: null })).toBe('not-found');
  });

  it('로그인이 끝났으면 세션 끝남 덮개다', () => {
    expect(problemShape({ status: 401, code: null })).toBe('session-ended');
  });

  it('이유 코드가 상태 코드보다 앞선다', () => {
    expect(problemShape({ status: 403, code: 'strong_confirmation_required' })).toBe('reconfirm');
    expect(problemShape({ status: 409, code: 'version_conflict' })).toBe('stale-version');
    expect(problemShape({ status: 409, code: 'request_in_progress' })).toBe('resend');
    expect(problemShape({ status: 409, code: 'limit_exceeded' })).toBe('limit');
  });

  it('행위 권한이 없으면 그 단추 자리에서 막는다', () => {
    expect(problemShape({ status: 403, code: 'action_not_permitted' })).toBe('action-blocked');
  });

  it('그 밖의 409는 상태 충돌이다', () => {
    expect(problemShape({ status: 409, code: 'already_consumed' })).toBe('state-conflict');
  });

  it('형식 · 값 검사 실패는 양식 오류다', () => {
    expect(problemShape({ status: 422, code: 'schema_violation' })).toBe('form-error');
    expect(problemShape({ status: 422, code: 'value_check_failed' })).toBe('form-error');
    expect(problemShape({ status: 400, code: null })).toBe('form-error');
  });

  it('속도 제한은 다시 시도할 시각을 보인다', () => {
    expect(problemShape({ status: 429, code: null })).toBe('rate-limited');
  });

  it('응답이 없거나 서버 오류면 끊김이다', () => {
    expect(problemShape({ status: 0, code: null })).toBe('disconnected');
    expect(problemShape({ status: 503, code: null })).toBe('disconnected');
  });
});

describe('영향 범위가 바뀜 판정', () => {
  const field = (name: string) => [{ field: name, code: null, message: null }];

  it('409 version_conflict에 영향 지문 칸이 붙으면 참이다', () => {
    expect(
      isImpactChanged({
        status: 409,
        code: 'version_conflict',
        errors: field('/impact_fingerprint'),
      }),
    ).toBe(true);
  });

  it('칸이 다르거나 없거나 409가 아니면 거짓이다 — 지금의 낡음 처리로 간다', () => {
    expect(
      isImpactChanged({ status: 409, code: 'version_conflict', errors: field('/seen_ver') }),
    ).toBe(false);
    expect(isImpactChanged({ status: 409, code: 'version_conflict', errors: [] })).toBe(false);
    expect(
      isImpactChanged({
        status: 422,
        code: 'schema_violation',
        errors: field('/impact_fingerprint'),
      }),
    ).toBe(false);
  });
});
