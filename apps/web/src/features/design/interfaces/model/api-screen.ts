import type { KindScreen } from '../../../foundation/records';
import { METHODS } from './interfaces';

/** 기록 이름표 — ID → 「번호 이름」 */
export type RecordNames = ReadonlyMap<string, string>;

/**
 * 종류 「API」의 화면 정의 — 편집 패널 · 저장 충돌 · 버전 비교가 이 정의 하나로 그린다.
 * 칸 키 · 형 · 글자 수는 서버의 종류 정의와 같다. 다른 기록을 가리키는 칸(소속 모듈 · 오류 코드)은 이름표로 글을 만든다.
 */
export function apiScreen(names: RecordNames = new Map()): KindScreen {
  const name = (value: unknown) => names.get(String(value)) ?? '이름을 모르는 기록';
  return {
    kind: 'API',
    noun: '인터페이스',
    fields: [
      {
        key: 'api.method',
        label: '메서드',
        type: 'code',
        options: METHODS,
        required: true,
        designId: 'PG-DSN-31-T1:f-method',
      },
      {
        key: 'api.path',
        label: '경로',
        type: 'text',
        required: true,
        max: 500,
        pattern: { regex: '^/', message: '경로는 「/」로 시작합니다(예: /projects/{id}/records)' },
        hint: '예: /projects/{project_id}/records',
        designId: 'PG-DSN-31-T1:f-path',
      },
      {
        key: 'api.summary',
        label: '요약',
        type: 'text',
        multiline: true,
        max: 20000,
        designId: 'PG-DSN-31-T1:f-sum',
      },
      {
        key: 'api.tag',
        label: '묶음(태그)',
        type: 'text',
        max: 200,
        designId: 'PG-DSN-31-T1:f-tag',
      },
      {
        key: 'api.module',
        label: '소속 모듈',
        type: 'id',
        format: name,
        designId: 'PG-DSN-31-T1:f-mod',
      },
      { key: 'api.container', label: '컨테이너', type: 'id', format: name, readOnly: true },
      {
        key: 'api.perm',
        label: '필요한 권한(행위)',
        type: 'text',
        max: 200,
        designId: 'PG-DSN-31-T1:f-act',
      },
      {
        key: 'api.paging',
        label: '쪽 넘김 · 정렬 · 찾기 방식',
        type: 'text',
        multiline: true,
        max: 20000,
        designId: 'PG-DSN-31-T1:f-page',
      },
      {
        key: 'api.idem',
        label: '같은 요청을 다시 보냈을 때',
        type: 'text',
        multiline: true,
        max: 20000,
        designId: 'PG-DSN-31-T1:f-again',
      },
    ],
    peekFields: ['api.method', 'api.path'],
    detailFields: ['api.method', 'api.path', 'api.summary', 'api.tag', 'api.module'],
    lineArrays: [
      {
        name: 'ape_lines',
        label: '오류 코드',
        columns: [{ key: 'ape.err', label: '오류 코드', format: name }],
        emptyText: '이 프로젝트에 오류 코드가 아직 없습니다 — 오류 코드 탭에서 먼저 만듭니다',
        pick: { field: 'ape.err' },
      },
    ],
  };
}
