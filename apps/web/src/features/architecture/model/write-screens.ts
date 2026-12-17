import {
  BODY_KEY,
  type FieldScreen,
  type FieldValues,
  type KindScreen,
} from '../../foundation/records';

/** 기록 이름표 — ID → 「번호 이름」 */
export type RecordNames = ReadonlyMap<string, string>;

/** 요소 편집이 다루는 종류 — 컴포넌트 · 계층 · 규칙 틀은 코드 구조 편집의 몫이다 */
export const ELEMENT_KINDS = [
  '사람',
  '대상 시스템',
  '바깥 시스템',
  '컨테이너',
  '배포 노드',
] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];

export function isElementKind(value: unknown): value is ElementKind {
  return ELEMENT_KINDS.some((kind) => kind === value);
}

/** 컨테이너 종류 — 서버 종류 정의의 값 */
export const CONTAINER_KINDS = ['웹 앱', '서버 앱', 'DB', '큐', '파일 저장소'] as const;

/** 화면 설계 항목 ID — 요소 편집 */
export const ELEMENT_IDS = {
  title: 'PG-DSN-02-D1:title',
  desc: 'PG-DSN-02-D1:desc',
  name: 'PG-DSN-02-D1:name',
  kind: 'PG-DSN-02-D1:kind',
  phase: 'PG-DSN-02-D1:phase',
  vendor: 'PG-DSN-02-D1:vendor',
  ckind: 'PG-DSN-02-D1:ckind',
  resp: 'PG-DSN-02-D1:resp',
  root: 'PG-DSN-02-D1:root',
  ntype: 'PG-DSN-02-D1:ntype',
  env: 'PG-DSN-02-D1:env',
  parent: 'PG-DSN-02-D1:parent',
  tech: 'PG-DSN-02-D1:tech',
  spec: 'PG-DSN-02-D1:spec',
  runs: 'PG-DSN-02-D1:runs',
  save: 'PG-DSN-02-D1:b-save',
  cancel: 'PG-DSN-02-D1:b-cancel',
} as const;

/** 화면 설계 항목 ID — 관계 편집 */
export const RELATION_IDS = {
  title: 'PG-DSN-02-D2:title',
  from: 'PG-DSN-02-D2:frm',
  to: 'PG-DSN-02-D2:to',
  what: 'PG-DSN-02-D2:what',
  dir: 'PG-DSN-02-D2:dir',
  tech: 'PG-DSN-02-D2:tech',
  save: 'PG-DSN-02-D2:b-save',
  cancel: 'PG-DSN-02-D2:b-cancel',
} as const;

/** 화면 설계 항목 ID — 절 글 편집 */
export const SECTION_IDS = {
  title: 'PG-DSN-01-D1:title',
  text: 'PG-DSN-01-D1:text',
  sec: 'PG-DSN-01-D1:sec',
  na: 'PG-DSN-01-D1:na',
  why: 'PG-DSN-01-D1:why',
  save: 'PG-DSN-01-D1:b-save',
  cancel: 'PG-DSN-01-D1:b-cancel',
} as const;

/** 화면 설계 항목 ID — 시나리오 · 제약 편집 */
export const DRIVER_IDS = {
  no: 'PG-DSN-09-D1:no',
  desc: 'PG-DSN-09-D1:desc',
  title: 'PG-DSN-09-D1:title',
  kind: 'PG-DSN-09-D1:kind',
  qa: 'PG-DSN-09-D1:qa',
  subqa: 'PG-DSN-09-D1:subqa',
  src: 'PG-DSN-09-D1:src',
  stim: 'PG-DSN-09-D1:stim',
  env: 'PG-DSN-09-D1:env',
  tgt: 'PG-DSN-09-D1:tgt',
  resp: 'PG-DSN-09-D1:resp',
  meas: 'PG-DSN-09-D1:meas',
  unit: 'PG-DSN-09-D1:unit',
  basis: 'PG-DSN-09-D1:basis',
  base: 'PG-DSN-09-D1:base',
  imp: 'PG-DSN-09-D1:imp',
  dif: 'PG-DSN-09-D1:dif',
  vm: 'PG-DSN-09-D1:vm',
  ckind: 'PG-DSN-09-D1:ckind',
  origin: 'PG-DSN-09-D1:origin',
  drv: 'PG-DSN-09-D1:drv',
  save: 'PG-DSN-09-D1:b-save',
  cancel: 'PG-DSN-09-D1:b-cancel',
} as const;

const TEXT_MAX = 20000;
const SHORT_MAX = 200;

function emptyScreen(kind: string, noun: string, fields: FieldScreen[]): KindScreen {
  return {
    kind,
    noun,
    fields,
    peekFields: [],
    detailFields: [BODY_KEY],
    lineArrays: [],
  };
}

/** 요소 한 종류의 칸 — 종류를 고르면 그 종류의 칸만 남는다 */
export function elementFields(kind: ElementKind, names: RecordNames = new Map()): FieldScreen[] {
  const name = (value: unknown) => names.get(String(value)) ?? '이름을 모르는 기록';
  const fields: FieldScreen[] = [
    // 종류는 위의 고르기 칸이 정한다 — 값 묶음에는 늘 실린다
    { key: 'ael.kind', label: '종류', type: 'code', options: [...ELEMENT_KINDS], readOnly: true },
  ];
  // 대상 시스템은 지금 있는 것이라 현행 · 목표를 묻지 않는다(값은 「현행」으로 둔다)
  if (kind === '대상 시스템') {
    fields.push({
      key: 'ael.phase',
      label: '현행 · 목표',
      type: 'code',
      options: ['현행', '목표'],
      required: true,
      readOnly: true,
    });
  } else {
    fields.push({
      key: 'ael.phase',
      label: '현행 · 목표',
      type: 'code',
      options: ['현행', '목표'],
      required: true,
      hint: '지금 있는 것인지, 앞으로 만들 것인지',
      designId: ELEMENT_IDS.phase,
    });
  }
  if (kind === '바깥 시스템') {
    fields.push({
      key: 'ael.provider',
      label: '제공자',
      type: 'text',
      max: SHORT_MAX,
      hint: '누가 운영하는 시스템인지',
      designId: ELEMENT_IDS.vendor,
    });
  }
  if (kind === '컨테이너') {
    fields.push(
      {
        key: 'ael.ckind',
        label: '컨테이너 종류',
        type: 'code',
        options: CONTAINER_KINDS,
        required: true,
        designId: ELEMENT_IDS.ckind,
      },
      {
        key: 'ael.resp',
        label: '책임',
        type: 'text',
        multiline: true,
        max: TEXT_MAX,
        hint: '맡는 일',
        designId: ELEMENT_IDS.resp,
      },
      {
        key: 'ael.code_root',
        label: '코드 루트',
        type: 'text',
        max: SHORT_MAX,
        hint: '저장소 안의 폴더(예: apps/api)',
        designId: ELEMENT_IDS.root,
      },
    );
  }
  if (kind === '배포 노드') {
    fields.push(
      {
        key: 'ael.node_kind',
        label: '노드 종류',
        type: 'text',
        required: true,
        max: SHORT_MAX,
        hint: '이 프로젝트가 쓰는 노드 종류(예: 서버 · 저장소 · 배포 단위)',
        designId: ELEMENT_IDS.ntype,
      },
      {
        key: 'ael.env',
        label: '환경',
        type: 'text',
        required: true,
        max: SHORT_MAX,
        hint: '어느 환경의 것인지(예: 운영 · 시험)',
        designId: ELEMENT_IDS.env,
      },
      {
        key: 'ael.parent',
        label: '놓인 곳',
        type: 'id',
        format: name,
        hint: '이 노드가 들어 있는 배포 노드',
        designId: ELEMENT_IDS.parent,
      },
      {
        key: 'ael.spec',
        label: '사양',
        type: 'text',
        max: SHORT_MAX,
        hint: '크기와 수',
        designId: ELEMENT_IDS.spec,
      },
    );
  }
  if (kind === '컨테이너' || kind === '배포 노드') {
    fields.push({
      key: 'ael.tech',
      label: '글로 적어 둔 기술',
      type: 'text',
      max: SHORT_MAX,
      // 새로 적지 않는다 — 적혀 있던 값만 실어 나른다
      readOnly: true,
    });
  }
  return fields;
}

/** 고르는 줄 배열 — 값 묶음이 아니라 추적 링크로 저장한다 */
export const TECH_LINES = 'ui.tech';
export const RUN_LINES = 'ui.runs';

/** 요소 편집 화면 정의 */
export function elementScreen(kind: ElementKind, names: RecordNames = new Map()): KindScreen {
  const pick = (name: string, label: string, emptyText: string, designId: string) => ({
    name,
    label,
    columns: [],
    emptyText,
    pick: { field: 'rec', designId },
  });
  const lineArrays = [];
  if (kind === '배포 노드')
    lineArrays.push(pick(RUN_LINES, '올라가는 것', '컨테이너가 아직 없습니다', ELEMENT_IDS.runs));
  if (kind === '컨테이너' || kind === '배포 노드')
    lineArrays.push(
      pick(
        TECH_LINES,
        '기술',
        '정한 기술이 아직 없습니다 — 기술 스택에서 먼저 적어 주세요',
        ELEMENT_IDS.tech,
      ),
    );
  return { ...emptyScreen('아키텍처 요소', '요소', elementFields(kind, names)), lineArrays };
}

/** 새 요소의 처음 값 */
export function elementDefaults(kind: ElementKind): FieldValues {
  return {
    'ael.kind': kind,
    'ael.phase': kind === '대상 시스템' ? '현행' : '목표',
  };
}

/** 고치는 중 종류를 바꿀 때 — 새 종류에 있는 칸의 값만 남기고 나머지는 버린다 */
export function carryValues(kind: ElementKind, from: FieldValues): FieldValues {
  const keep = new Set(elementFields(kind).map((field) => field.key));
  const next: FieldValues = {};
  for (const [key, value] of Object.entries(from)) if (keep.has(key)) next[key] = value;
  next['ael.kind'] = kind;
  if (next['ael.phase'] === undefined) next['ael.phase'] = kind === '대상 시스템' ? '현행' : '목표';
  return next;
}

/** 통신 관계 편집 화면 정의 — 끝은 요소 기록만 고른다 */
export function relationScreen(names: RecordNames = new Map()): KindScreen {
  const name = (value: unknown) => names.get(String(value)) ?? '이름을 모르는 기록';
  // 화면 설계의 관계 편집에는 이름 · 설명 칸이 없다(있던 설명은 그대로 둔다)
  const fields: FieldScreen[] = [
    {
      key: 'arl.kind',
      label: '종류',
      type: 'code',
      options: ['통신'],
      required: true,
      readOnly: true,
    },
    {
      key: 'arl.from',
      label: '출발',
      type: 'id',
      required: true,
      format: name,
      hint: '요청을 보내는 요소',
      designId: RELATION_IDS.from,
    },
    {
      key: 'arl.to',
      label: '도착',
      type: 'id',
      required: true,
      format: name,
      hint: '요청을 받는 요소',
      designId: RELATION_IDS.to,
    },
    {
      key: 'arl.what',
      label: '주고받는 것',
      type: 'text',
      required: true,
      max: TEXT_MAX,
      hint: '무엇이 오가는지(예: 요구 조회 요청)',
      designId: RELATION_IDS.what,
    },
    {
      key: 'arl.dir',
      label: '방향',
      type: 'code',
      options: ['한쪽', '양쪽'],
      designId: RELATION_IDS.dir,
    },
    {
      key: 'arl.tech',
      label: '통신 방식',
      type: 'text',
      max: SHORT_MAX,
      hint: '프로토콜과 포트를 글로 적는다(예: HTTPS 443)',
      designId: RELATION_IDS.tech,
    },
  ];
  return { ...emptyScreen('아키텍처 관계', '관계', fields), detailFields: [] };
}

/** 절 글 편집 화면 정의 — 글 본문은 기록의 설명 칸이다 */
/** 「해당 없음」을 켰는지 — 화면에만 있는 값 */
export const NA_KEY = 'ui.na';

export function sectionScreen(): KindScreen {
  return emptyScreen('정의서 절 글', '절 글', [
    { key: 'asc.no', label: '절 번호', type: 'integer', required: true, readOnly: true },
    // 저장하지 않는 칸 — 까닭이 있으면 해당 없음이다
    { key: NA_KEY, label: '해당 없음(검토함)', type: 'boolean', designId: SECTION_IDS.na },
    {
      key: 'asc.na_reason',
      label: '해당 없음의 까닭',
      type: 'text',
      required: true,
      multiline: true,
      max: TEXT_MAX,
      hint: '이 프로젝트에 이 절이 왜 필요 없는지 적습니다',
      designId: SECTION_IDS.why,
    },
  ]);
}

/** 품질 속성 시나리오 편집 화면 정의 */
export function scenarioScreen(): KindScreen {
  return emptyScreen('품질 속성 시나리오', '시나리오', [
    {
      key: 'qas.attr',
      label: '품질 속성',
      type: 'text',
      required: true,
      max: SHORT_MAX,
      hint: '예: 성능 · 가용성 · 보안 · 변경 용이성 · 사용성',
      designId: DRIVER_IDS.qa,
    },
    {
      key: 'qas.sub',
      label: '세부 속성',
      type: 'text',
      max: SHORT_MAX,
      hint: '유틸리티 트리의 가운데 단(예: 응답 시간 · 처리량)',
      designId: DRIVER_IDS.subqa,
    },
    {
      key: 'qas.source',
      label: '자극원',
      type: 'text',
      multiline: true,
      max: TEXT_MAX,
      hint: '누가 또는 무엇이 일으키나',
      designId: DRIVER_IDS.src,
    },
    {
      key: 'qas.stimulus',
      label: '자극',
      type: 'text',
      required: true,
      multiline: true,
      max: TEXT_MAX,
      hint: '무슨 일이 일어나나',
      designId: DRIVER_IDS.stim,
    },
    {
      key: 'qas.env',
      label: '환경',
      type: 'text',
      multiline: true,
      max: TEXT_MAX,
      hint: '어떤 상황 · 부하에서',
      designId: DRIVER_IDS.env,
    },
    {
      key: 'qas.artifact',
      label: '대상',
      type: 'text',
      multiline: true,
      max: TEXT_MAX,
      hint: '시스템의 어느 부분이',
      designId: DRIVER_IDS.tgt,
    },
    {
      key: 'qas.response',
      label: '응답',
      type: 'text',
      required: true,
      multiline: true,
      max: TEXT_MAX,
      hint: '어떻게 되어야 하나',
      designId: DRIVER_IDS.resp,
    },
    {
      key: 'qas.target',
      label: '목표치',
      type: 'text',
      max: SHORT_MAX,
      hint: '응답 측정의 목표치',
      designId: DRIVER_IDS.meas,
    },
    {
      key: 'qas.unit',
      label: '단위',
      type: 'text',
      max: SHORT_MAX,
      hint: '목표치의 단위(초 · % · 건/분 …)',
      designId: DRIVER_IDS.unit,
    },
    {
      key: 'qas.basis',
      label: '목표치 근거',
      type: 'code',
      required: true,
      options: ['요구·결정에 있음', '실측 전 가설'],
      designId: DRIVER_IDS.basis,
    },
    {
      key: 'qas.baseline',
      label: '기준선 실측값',
      type: 'text',
      max: SHORT_MAX,
      hint: '지금 잰 값 — 적으면 목표치 옆에 함께 보입니다',
      designId: DRIVER_IDS.base,
    },
    {
      key: 'qas.importance',
      label: '중요도',
      type: 'code',
      options: ['상', '중', '하'],
      required: true,
      designId: DRIVER_IDS.imp,
    },
    {
      key: 'qas.difficulty',
      label: '난이도',
      type: 'code',
      options: ['상', '중', '하'],
      required: true,
      designId: DRIVER_IDS.dif,
    },
    {
      key: 'qas.verify',
      label: '검증 방법',
      type: 'code-list',
      options: ['시험', '검토(인스펙션)', '시연', '분석'],
      designId: DRIVER_IDS.vm,
    },
    {
      key: 'qas.driver',
      label: '드라이버로 표시',
      type: 'boolean',
      hint: '설계를 이끄는 것이면 켭니다',
      designId: DRIVER_IDS.drv,
    },
  ]);
}

/** 제약 편집 화면 정의 — 설명은 기록의 설명 칸이다 */
export function constraintScreen(): KindScreen {
  return emptyScreen('제약', '제약', [
    {
      key: 'cns.kind',
      label: '종류',
      type: 'code',
      options: ['기술', '조직', '규제', '일정'],
      required: true,
      designId: DRIVER_IDS.ckind,
    },
    {
      key: 'cns.source',
      label: '출처',
      type: 'text',
      max: TEXT_MAX,
      hint: '어디서 왔나 — 요구 · 결정 · 바깥 조건을 한 줄로',
      designId: DRIVER_IDS.origin,
    },
    {
      key: 'cns.driver',
      label: '드라이버로 표시',
      type: 'boolean',
      hint: '설계를 이끄는 것이면 켭니다',
      designId: DRIVER_IDS.drv,
    },
  ]);
}

/** 새 시나리오의 처음 값 */
export const SCENARIO_DEFAULTS: FieldValues = {
  'qas.importance': '중',
  'qas.difficulty': '중',
  'qas.basis': '실측 전 가설',
  'qas.driver': false,
};

/** 새 제약의 처음 값 */
export const CONSTRAINT_DEFAULTS: FieldValues = { 'cns.driver': false };
