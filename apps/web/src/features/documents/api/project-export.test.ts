import { AxiosError, AxiosHeaders, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { client } from '../../../shared/api/client';
import { downloadProjectExport, projectExportFileName, projectExportPath } from './project-export';

const originalAdapter = client.defaults.adapter;
let saved: Array<{ name: string }> = [];
let calls: string[] = [];

function use(adapter: AxiosAdapter) {
  client.defaults.adapter = adapter;
}

beforeEach(() => {
  saved = [];
  calls = [];
  Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download });
  });
});

afterEach(() => {
  client.defaults.adapter = originalAdapter;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('주소는 프로젝트 하나의 내보내기이고 쓰지 못하는 글자는 파일 이름에서 빠진다', () => {
  expect(projectExportPath('p/1')).toBe('/api/v1/projects/p%2F1/export');
  expect(projectExportFileName('예약: 서비스?', new Date(2026, 11, 9))).toBe(
    '예약 서비스 전체 2026-12-09.json',
  );
  expect(projectExportFileName('   ', new Date(2026, 11, 9))).toBe('프로젝트 전체 2026-12-09.json');
});

test('성공하면 받은 글 그대로 파일로 저장한다', async () => {
  use((config) => {
    calls.push(`${config.method} ${config.url} ${config.responseType}`);
    return Promise.resolve({
      config,
      status: 200,
      statusText: '',
      headers: {},
      data: '{"format_version":1}',
    });
  });
  await downloadProjectExport('p1', '파일.json');
  expect(calls).toEqual(['get /api/v1/projects/p1/export text']);
  expect(saved).toEqual([{ name: '파일.json' }]);
});

test('상한 거절은 서버의 까닭을 담은 HttpError로 던지고 파일은 저장하지 않는다', async () => {
  use((config) => {
    const data = config.transformResponse as unknown as Array<
      (data: unknown, headers: unknown, status?: number) => unknown
    >;
    const body = [data].flat().reduce<unknown>(
      (value, transform) => transform(value, {}, 422),
      JSON.stringify({
        type: 'https://mlaa.dev/problems/value_check_failed',
        title: '입력 값이 조건에 맞지 않습니다',
        detail: '한 번에 내려받을 수 있는 20000건을 넘습니다',
      }),
    );
    return Promise.reject(
      new AxiosError('거절', 'ERR_BAD_REQUEST', config, null, {
        config,
        status: 422,
        statusText: '',
        headers: new AxiosHeaders(),
        data: body,
      }),
    );
  });
  await expect(downloadProjectExport('p1', '파일.json')).rejects.toMatchObject({
    status: 422,
    code: 'value_check_failed',
    detail: expect.stringContaining('20000건') as string,
  });
  expect(saved).toHaveLength(0);
});

test('연결이 끊기면 연결 실패로 던진다', async () => {
  use(() => Promise.reject(new Error('network')));
  await expect(downloadProjectExport('p1', '파일.json')).rejects.toMatchObject({ status: 0 });
});
