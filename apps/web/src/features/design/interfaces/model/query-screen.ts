import type { KindScreen } from '../../../foundation/records';

/**
 * 종류 「조회 정의」의 화면 정의 — 편집 패널 · 저장 충돌 · 버전 비교가 이 정의 하나로 그린다.
 * 칸 키 · 글자 수는 서버의 종류 정의와 같다. 기록의 이름이 「하는 일」이다.
 */
export const QUERY_SCREEN: KindScreen = {
  kind: '조회 정의',
  noun: '조회 정의',
  fields: [
    {
      key: 'qry.purpose',
      label: '조회 목적',
      type: 'text',
      multiline: true,
      required: true,
      max: 20000,
      hint: '누가 무엇을 하려고 이 자료를 읽는지',
    },
    {
      key: 'qry.scope',
      label: '권한 범위',
      type: 'text',
      multiline: true,
      required: true,
      max: 20000,
      hint: '누가 어디까지 볼 수 있는지(예: 프로젝트 구성원 — 자기 프로젝트의 것만)',
    },
    {
      key: 'qry.paging',
      label: '쪽 넘김',
      type: 'text',
      max: 500,
      hint: '예: 쪽 번호 · 한 쪽 50줄. 한 건만 읽으면 비워 둡니다',
    },
  ],
  peekFields: ['qry.purpose'],
  detailFields: ['qry.purpose', 'qry.scope', 'qry.paging'],
  lineArrays: [],
};
