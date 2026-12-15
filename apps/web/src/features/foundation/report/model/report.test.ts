import { expect, test } from 'vitest';
import { HttpError } from '../../../../shared/api/http-error';
import {
  BODY_MAX,
  PAGE_LINE,
  checkDraft,
  failureOf,
  finalCopy,
  pageAddress,
  readContext,
  submitBody,
  type ReportDraft,
} from './report';

const draft = (over: Partial<ReportDraft> = {}): ReportDraft => ({
  kind: '일반 문의',
  title: '저장이 안 됩니다',
  body: '요구를 저장하면 멈춥니다',
  ...over,
});

const texts = {
  daily: '하루 한도',
  field: '칸을 고쳐 주세요',
  fallback: () => '공통 안내',
};

test('보던 화면의 주소는 경로와 물음표 뒤만 싣고, 받지 않는 꼴이면 싣지 않는다', () => {
  expect(pageAddress('/projects/p1/requirements', '?tab=list')).toBe(
    '/projects/p1/requirements?tab=list',
  );
  expect(pageAddress('/', '')).toBe('/');
  expect(pageAddress('projects', '')).toBeUndefined();
  expect(pageAddress('/a', '?x=#y')).toBeUndefined();
  expect(pageAddress('/' + 'a'.repeat(500), '')).toBeUndefined();
});

test('최종 전송본은 내용 뒤에 빈 줄과 보던 화면 줄 — 서버가 저장하는 글과 같다. 주소가 없으면 그 줄이 없다', () => {
  expect(finalCopy('  첫 줄\n둘째 줄  ', '/ops?x=1')).toBe('첫 줄\n둘째 줄\n\n보던 화면: /ops?x=1');
  expect(PAGE_LINE).toBe('보던 화면: ');
  expect(finalCopy(' 내용만 ', undefined)).toBe('내용만');
});

test('제목과 내용이 비면 걸리고, 주소를 더한 길이가 상한을 넘어도 걸린다', () => {
  expect(checkDraft(draft(), '/a')).toEqual({});
  expect(checkDraft(draft({ title: '  ', body: '\n' }), '/a')).toEqual({
    title: 'report.title.required',
    body: 'report.body.required',
  });
  expect(checkDraft(draft({ body: 'a'.repeat(BODY_MAX) }), undefined)).toEqual({});
  expect(checkDraft(draft({ body: 'a'.repeat(BODY_MAX) }), '/a')).toEqual({
    body: 'report.body.tooLong',
  });
});

test('보내는 본문은 계약 꼴 — 앞뒤 빈칸을 떼고, 없는 값의 칸은 싣지 않는다', () => {
  const context = readContext({ pathname: '/projects/p1', search: '?tab=a' }, 'abc1234', {
    userAgent: 'Browser/1.0',
    language: 'ko-KR',
  });
  expect(submitBody('id-1', draft({ kind: '개선 의견', title: ' 제목 ' }), context)).toEqual({
    request_id: 'id-1',
    kind: '개선 의견',
    title: '제목',
    body: '요구를 저장하면 멈춥니다',
    page: '/projects/p1?tab=a',
    web_version: 'abc1234',
    region: 'ko-KR',
  });
  expect(submitBody('id-2', draft(), {})).toEqual({
    request_id: 'id-2',
    kind: '일반 문의',
    title: '저장이 안 됩니다',
    body: '요구를 저장하면 멈춥니다',
  });
});

test('보내지 못한 까닭 — 하루 한도 · 칸 오류 · 서버가 준 글 · 공통 안내', () => {
  const error = (status: number, more: Partial<ConstructorParameters<typeof HttpError>[0]> = {}) =>
    new HttpError({ status, code: null, title: '실패', detail: null, requestId: null, ...more });
  expect(failureOf(error(429, { code: 'rate_limited', retryAfterSeconds: 3600 }), texts)).toEqual({
    form: '하루 한도',
    fields: {},
  });
  expect(
    failureOf(
      error(422, {
        code: 'value_check_failed',
        errors: [
          { field: '/body', code: null, message: '비밀값처럼 보이는 글이 있어 보낼 수 없습니다' },
          { field: '/request_id', code: null, message: '요청 번호' },
        ],
      }),
      texts,
    ),
  ).toEqual({
    form: '칸을 고쳐 주세요',
    fields: { body: '비밀값처럼 보이는 글이 있어 보낼 수 없습니다' },
  });
  expect(failureOf(error(403, { detail: '사람이 직접 합니다' }), texts).form).toBe(
    '사람이 직접 합니다',
  );
  expect(failureOf(error(0), texts).form).toBe('공통 안내');
  expect(failureOf(error(503), texts).form).toBe('공통 안내');
  expect(failureOf(new Error('x'), texts).form).toBe('공통 안내');
});
