import { DESCRIPTION_FIELD, type KindScreen } from '../../foundation/records';
import { APPLICABLE_FIELDS, orderText, PRIORITY_EMPTY, PRIORITY_ORDER } from './requirements';

/** 줄 번호 · 내용 · 검증 방법 — 요구의 줄 표가 함께 쓰는 열 */
const LINE_NO = { key: 'aci.line_no', label: '번호' } as const;
const LINE_TEXT = { key: 'aci.text', label: '내용' } as const;
/** 줄의 우선순위(구현 차례) — 비운 줄은 「미정」 */
const LINE_RELEASE = {
  key: 'aci.release',
  label: '우선순위',
  empty: '미정',
  format: (value: unknown) => orderText(String(value)),
  help: '지을 차례입니다 — 1 먼저 · 2 다음 · 3 그 뒤. 중요도와 따로 정합니다',
};
const LINE_IMPORTANCE = {
  key: 'aci.moscow',
  label: '중요도',
  help: '필수 > 권장 > 선택 > 제외. 요구의 중요도는 수용 기준 줄 가운데 가장 높은 값입니다',
};
const LINE_VERIFY = { key: 'verify_methods', label: '검증 방법', empty: '미정' } as const;

/**
 * 요구의 종류 화면 정의 — 일반 화면 틀에 끼우는 요구의 칸 이름 · 빈 값의 뜻 · 줄 열.
 * 요구에만 있는 것(분류 목차 · 빠진 것 수 · 수용 기준 탭 · 요구 편집 패널)은 화면이 끼운다.
 */
export const REQUIREMENT_SCREEN: KindScreen = {
  kind: '요구',
  noun: '요구',
  fields: [
    {
      key: 'req.class',
      label: '분류',
      type: 'code',
      options: ['기능', '비기능'],
      required: true,
      designId: 'PG-REQ-03:kind',
    },
    {
      key: 'req.status',
      label: '요구 상태',
      type: 'code',
      options: ['후보', '보류', '폐기'],
      required: true,
    },
    {
      key: 'req.group',
      label: '기능 영역',
      type: 'id',
      required: true,
      designId: 'PG-REQ-03:area',
    },
    {
      key: 'req.order',
      label: '순서',
      type: 'integer',
      required: true,
      empty: '',
      designId: 'PG-REQ-03:order',
    },
    {
      // 계산 값 — 저장하지 않는다. 상세는 그 버전의 수용 기준 줄에서 센다(목록의 우선순위 열과 같은 계산)
      key: 'req.moscow',
      label: '우선순위',
      type: 'code',
      options: PRIORITY_ORDER,
      empty: PRIORITY_EMPTY,
      designId: 'PG-REQ-03:pri',
    },
    {
      key: 'rqa.area',
      label: '적용 분야',
      type: 'code-list',
      options: APPLICABLE_FIELDS,
      empty: '없음 — 고른 분야가 없다',
      designId: 'PG-REQ-03:rarea',
    },
    {
      key: 'req.driver',
      label: '아키텍처 대상',
      type: 'boolean',
      empty: '미확인 — 이 버전에는 지정 값이 없다',
      designId: 'PG-REQ-03:drv',
    },
    {
      key: 'req.solution',
      label: '해결 방안',
      type: 'text',
      multiline: true,
      empty: '해당 없음 — 적지 않은 요구는 실현으로 갈음한다',
      designId: 'PG-REQ-03:solve',
    },
    {
      key: 'req.memo',
      label: '비고',
      type: 'text',
      empty: '해당 없음 — 덧붙인 말이 없음',
      designId: 'PG-REQ-03:note',
    },
  ],
  // 상태는 요구 상태(후보 · 승인 · 보류 · 폐기) — 기록의 초안 · 승인이 아니다
  peekFields: ['req.class', 'req.status', 'req.group', 'req.solution', 'req.memo'],
  detailFields: [
    'req.class',
    'req.group',
    'req.order',
    'req.moscow',
    'rqa.area',
    'req.driver',
    DESCRIPTION_FIELD,
    'req.solution',
    'req.memo',
  ],
  descriptionDesignId: 'PG-REQ-03:text',
  lineArrays: [
    {
      name: 'aci_lines',
      label: '수용 기준 · 업무 규칙',
      columns: [LINE_NO, { key: 'aci.line_kind', label: '구분' }, LINE_TEXT, LINE_VERIFY],
      emptyText: '수용 기준이 없습니다',
    },
  ],
  peekLines: {
    array: 'aci_lines',
    label: '고른 요구의 수용 기준',
    columns: [LINE_NO, LINE_TEXT, LINE_VERIFY],
  },
};

/** 수용 기준 탭의 줄 표 열 — 수용 기준에는 검증 방법, 업무 규칙에는 없음 */
export const CRITERIA_COLUMNS = [
  { ...LINE_NO, mono: true },
  LINE_TEXT,
  LINE_RELEASE,
  LINE_IMPORTANCE,
  LINE_VERIFY,
] as const;
export const RULE_COLUMNS = [{ ...LINE_NO, mono: true }, LINE_TEXT, LINE_RELEASE] as const;
