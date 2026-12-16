import type { FeatureKey } from './tour';

// 메인 페이지(로그인 전 첫 주소)의 글. 담당이 본 목업의 소개 글투를 이어 받되, 지금 사실에 맞게 다듬었다.
// feature: 그 칸 · 줄이 기대는 기능 묶음 — 그 묶음이 아직 열리지 않았으면 「준비 중」 표지를 단다(생성 자료로 계산)

export interface Line {
  text: string;
  feature?: FeatureKey;
}

export const HERO = {
  badge: 'AALM',
  eyebrow: '기획 · 설계 · 개발을 에이전트와 함께 — 혼자여도, 팀이어도',
  title: '사람은 목표를, AI는 구현을.',
  titleLead: '그 사이의 모든 기록',
  titleTail: '은 MLAA가.',
  body: '요구부터 승인 · 변경까지, 프로젝트의 기록을 버전으로 잇고 누가 언제 정했는지 남깁니다.',
  /** 에이전트 묶음에 기대는 문장 — 그 묶음이 열리지 않았으면 뒤에 「준비 중」 */
  bodyAgent: '쓰던 에이전트를 연결하면 같은 기록을 내 권한 안에서 읽고 씁니다.',
  start: '무료로 시작하기',
  tour: '화면 둘러보기',
  sub: '패스키로 로그인 · 비밀번호 없음',
} as const;

/** 서비스 한 줄 소개 — 메인 페이지 머리글을 한 줄로. 로그인 전 화면의 옆 판도 이 글을 읽는다 */
export const SERVICE_LINE = HERO.title + ' ' + HERO.titleLead + HERO.titleTail;

export const PAIN = {
  title: '빨라진 만큼, 설명하기 어려워졌습니다',
  lead: '만드는 속도는 빨라졌는데, 그 결과를 책임지는 방법은 그대로입니다.',
  quotes: [
    ['이 화면, 왜 이렇게 됐죠?', '결정이 채팅과 회의록에 흩어져 있을 때'],
    ['AI가 고친 이 부분, 누가 승인했죠?', '만든 주체와 책임지는 사람이 기록에 없을 때'],
    ['요구가 바뀌었는데, 어디를 다시 봐야 하죠?', '문서끼리 서로를 가리키지 않을 때'],
  ],
} as const;

export type ShotKey = 'records' | 'approval' | 'trace' | 'document' | 'audit';

export const SHOTS = {
  title: '지금 열리는 화면을 둘러보세요',
  lead: '가입하면 바로 이 화면들로 일합니다.',
  label: '둘러볼 화면',
  items: [
    {
      key: 'records',
      tab: '요구와 버전',
      title: '고치면 덮어쓰지 않고 새 버전이 됩니다',
      body: '요구에 번호가 저절로 붙고, 지난 버전을 그대로 읽고 서로 비교합니다.',
    },
    {
      key: 'approval',
      tab: '승인과 변경 비교',
      title: '정하는 것은 사람입니다',
      body: '승인은 패스키로 본인을 다시 확인합니다. 승인본은 이유를 적은 변경 요청으로만 바뀌고, 다른 사람이 비교하고 반영합니다.',
    },
    {
      key: 'trace',
      tab: '추적과 재확인',
      title: '하나를 고치면, 다시 볼 곳이 따라 나옵니다',
      body: '기록 사이 연결은 버전까지 기억합니다. 상위 요구가 바뀌면 하위 요구에 「재확인」이 열립니다.',
    },
    {
      key: 'document',
      tab: '문서 보기',
      title: '기록이 곧 문서입니다',
      body: '요구사항 정의서를 기록에서 바로 계산해 문서 모양으로 봅니다. 따로 옮겨 적지 않습니다.',
    },
    {
      key: 'audit',
      tab: '이력과 감사',
      title: '누가 언제 무엇을 했는지 남습니다',
      body: '바꾼 것과 거부된 것이 감사 기록에 남고, 역할을 받은 사람만 봅니다.',
    },
  ] satisfies readonly { key: ShotKey; tab: string; title: string; body: string }[],
  more: '기능 설명 전체 보기',
  demo: '시연 안내',
} as const;

export const HOW = {
  title: '이렇게 일합니다',
  lead: '사람이 정하고, 승인한 것만 기준이 됩니다. 그 사이에 일어난 일은 전부 남습니다.',
  steps: [
    {
      title: '사람이 요구를 정합니다',
      body: '무엇을 만들지와 어디까지가 완성인지를 수용 기준으로 적습니다.',
    },
    {
      title: '에이전트가 초안을 냅니다',
      body: '요구와 설계의 초안을 쓰고, 이미 승인된 것은 변경 요청으로 올립니다.',
      feature: 'agent' as FeatureKey,
    },
    {
      title: '사람이 승인하면 기준이 됩니다',
      body: '승인된 것만 기준이 되고, 나중에 바뀌면 영향받는 곳을 다시 확인하게 합니다.',
    },
  ],
} as const;

export interface Seat {
  role: string;
  title: string;
  now: string;
  here: string;
  /** 「MLAA에서」 본문이 기대는 묶음 — 아직 열리지 않았으면 판 제목 옆에 「준비 중」 */
  feature?: FeatureKey;
  lines: readonly Line[];
}

export const WHO = {
  title: '누가 쓰든, 덜 하게 되는 일이 있습니다',
  lead: '자리를 고르면, 그 자리에서 달라지는 것을 보여 드립니다.',
  label: '자리',
  now: '지금',
  here: 'MLAA에서',
  seats: [
    {
      role: '개발자',
      title: '요구가 바뀐 걸, 배포 전에 압니다',
      now: '요구는 말로 오고, 바뀐 건 회의에서 듣습니다.',
      here: '수용 기준이 붙은 요구를 받고, 기준이 바뀌면 그 요구에 "재확인"이 뜹니다.',
      lines: [
        { text: '수용 기준이 곧 완료 기준입니다', feature: 'test' },
        { text: '화면이 부르는 조회 정의가 화면 설계에 이어져 있습니다', feature: 'design' },
        {
          text: '결정의 이유가 기록에 있어 "왜 이렇게 했더라"를 찾지 않습니다',
          feature: 'decision',
        },
      ],
    },
    {
      role: '설계 담당',
      title: '설계만 하세요. 문서는 따라 나옵니다',
      now: '화면 설계서, ERD, 테이블 정의서를 따로 그리고 따로 맞춥니다.',
      here: '같은 기록을 표·그림·문서로 보고, 실제 DB 정의와도 대조합니다.',
      feature: 'design',
      lines: [
        { text: '문서끼리 맞는지 사람이 대조하지 않습니다', feature: 'design' },
        { text: '빠진 곳이 숫자로 나옵니다', feature: 'design' },
        { text: '프로젝트 전체를 JSON 파일 하나로 내려받습니다' },
      ],
    },
    {
      role: 'AI로 개발',
      title: '에이전트가 설계를 읽고 시작합니다',
      now: '에이전트에게 매번 맥락을 다시 붙여 넣습니다.',
      here: '주소 한 줄이면 요구·설계·결정을 직접 읽습니다. 쓰던 도구 그대로.',
      feature: 'agent',
      lines: [
        { text: '내 권한 안에서만 읽고 씁니다', feature: 'agent' },
        { text: '초안은 바로 쓰고, 승인된 것은 변경 요청으로 올립니다', feature: 'agent' },
        { text: '에이전트가 쓴 것은 버전 기록에 출처가 남습니다', feature: 'agent' },
      ],
    },
    {
      role: '1인 개발 · 창업',
      title: '혼자여도, 설계 순서와 거들 손이 있습니다',
      now: '설계 없이 만들다가 뒤엎습니다. 봐 줄 사람이 없습니다.',
      here: '무엇을 정해야 하는지 양식이 알려 주고, 연결한 에이전트가 같은 기록을 읽고 초안을 냅니다.',
      feature: 'agent',
      lines: [
        { text: '칸을 채우면 요구사항 정의서와 의사결정 기록이 문서로 나옵니다', feature: 'forms' },
        { text: '데이터 설계에서는 빠진 것이 「다음 할 일」로 보입니다', feature: 'design' },
        { text: '나중에 팀이 생겨도 기록은 그대로 이어집니다' },
      ],
    },
    {
      role: '맡기는 사람',
      title: '뭘 만들고 있는지, 요구마다 보입니다',
      now: '"다 됐다"는 말만 듣습니다.',
      here: '요구마다 승인됐는지 보이고, 내가 승인한 것만 기준이 됩니다.',
      lines: [
        { text: '내가 정할 것이 "결재할 일"에 모입니다' },
        { text: '승인과 반려 기록은 지워지지 않습니다' },
        { text: '기준이 바뀌면 다시 볼 곳이 먼저 보입니다' },
      ],
    },
    {
      role: '조직 관리자',
      title: '누가 무엇을 할 수 있는지, 한 곳에서 정합니다',
      now: '누가 어디까지 볼 수 있는지 사람마다 따로 기억합니다.',
      here: '구성원 · 팀 · 역할을 한 화면에서 주고, 누가 언제 무엇을 했는지 감사 기록으로 봅니다.',
      lines: [
        { text: '구성원 · 팀 · 역할 · 권한을 한 곳에서 관리합니다' },
        { text: '역할을 주고 바꿀 때는 패스키로 다시 확인합니다' },
        {
          text: 'AI가 한 일은 남고, 프롬프트 본문은 조직도 운영자도 보지 못합니다',
          feature: 'agent',
        },
      ],
    },
  ] satisfies readonly Seat[],
} as const;

export const NEXT = {
  title: '에이전트가 같은 기록을 읽고 씁니다',
  lead: '쓰던 에이전트를 연결하면, 사람이 화면에서 하는 일을 같은 권한으로 돕습니다.',
  feature: 'agent' as FeatureKey,
  connect: {
    title: '쓰던 에이전트 그대로, 연결만 합니다',
    lines: [
      '요구 · 설계 · 결정을 내 권한 안에서만 읽습니다',
      '초안은 바로 쓰고, 승인된 것은 변경 요청으로 올립니다 — 승인은 사람이 합니다',
      '모델 키를 받지 않습니다 — 실행도 요금도 내 환경에서',
      '누가 무엇을 읽었는지 접근 기록이 남습니다',
      '연결은 업무 계정으로, 프로젝트마다 따로 합니다',
    ],
    try: '시연 안내에서 연결하는 차례 보기',
    termTitle: '연결 한 줄',
    term: [
      ['$', '에이전트 설정에 주소 더하기'],
      ['', 'https://(서비스 주소)/api/mcp/p/(프로젝트)'],
      ['→', '읽는 것  요구 · 설계 · 결정'],
      ['←', '남기는 것  초안 · 변경 요청 · 결정 요청'],
      ['✕', '받지 않는 것  모델 키'],
    ],
  },
  flow: {
    title: '에이전트는 초안과 변경 요청까지, 정하는 것은 사람',
    lanes: [
      { name: '읽기', blocks: [{ kind: 'plan', from: 1, to: 5, text: '요구 · 결정' }] },
      {
        name: '초안',
        blocks: [
          { kind: 'write', from: 5, to: 11, text: '요구 초안' },
          { kind: 'write', from: 5, to: 9, text: '결정 초안' },
        ],
      },
      {
        name: '올림',
        blocks: [
          { kind: 'review', from: 11, to: 14, text: '결정 요청' },
          { kind: 'review', from: 9, to: 12, text: '변경 요청' },
        ],
      },
      {
        name: '사람',
        blocks: [
          { kind: 'human', from: 14, to: 17, text: '답함' },
          { kind: 'human', from: 12, to: 16, text: '승인 · 반영' },
        ],
      },
    ],
  },
  forms: {
    title: '실무 문서 양식을 더 늘려 갑니다',
    names: [
      '요구사항 정의서',
      '유스케이스',
      '수용 기준',
      '정보구조도',
      '화면 설계서',
      '화면 흐름도',
      'ERD',
      '테이블 정의서',
      '인터페이스 정의서',
      '권한 매트릭스',
      '시험 케이스',
      '결정 기록',
      'WBS',
      '변경 요청서',
      '감사 기록',
    ],
  },
} as const;

export const TRUST = {
  title: '맡겨도 되는 이유',
  lead: '지금 서비스에 들어 있는 것만 적었습니다.',
  items: [
    {
      icon: 'refresh',
      title: '덮어쓰이지 않습니다',
      body: '모든 기록이 버전으로 남고, 같은 것을 동시에 고치면 충돌로 알립니다.',
    },
    {
      icon: 'check',
      title: '승인은 사람이 패스키로 합니다',
      body: '승인과 역할 주기는 그 자리에서 패스키로 다시 확인합니다.',
    },
    {
      icon: 'key',
      title: '비밀번호가 없습니다',
      body: '기기의 지문 · 얼굴 · PIN, 패스키로 로그인합니다.',
    },
    {
      icon: 'lock',
      title: '조직끼리 섞이지 않습니다',
      body: '다른 조직의 기록은 데이터베이스 수준에서 막고, 있는지조차 드러나지 않습니다.',
    },
    {
      icon: 'document',
      title: '누가 무엇을 했는지 남습니다',
      body: '바꾼 것과 거부된 것이 감사 기록에 남습니다.',
    },
  ],
  first: {
    tag: '우리가 첫 사용자입니다',
    title: 'MLAA의 첫 프로젝트는 MLAA입니다',
    body: '이 서비스의 요구, 화면 설계, 데이터 설계, 결정을 같은 방식으로 적어 왔습니다. 쓰다가 불편한 것은 우리가 먼저 겪고, 먼저 고칩니다.',
  },
  honest: '백업 주기와 복구 목표는 정식 공개 전에 숫자로 밝히겠습니다. 지금은 약속하지 않습니다.',
} as const;

export const TRIAL = {
  title: '공개 시범 운영',
  lead: '지금은 시범 운영 단계입니다. 쓸 수 있는 범위와 제한을 먼저 밝힙니다.',
  can: {
    title: '쓸 수 있는 것',
    rows: [
      ['요금', '무료', ''],
      ['가입', '초대 없이 가입', '가입 문이 열려 있을 때'],
      ['로그인', '패스키', ''],
      ['한도', '하루 가입 수 · 하루 인증번호 수', '상한을 넘으면 그날은 막힘'],
    ],
  },
  know: {
    title: '알아 둘 것',
    rows: [
      ['기간', '시작 · 끝 예정일', '정해지면 표시 — 무기한 보장 아님'],
      ['개발 중', '일부 화면과 기능은 뒤에 열립니다', ''],
      ['문의', '운영 고지의 연락처', '로그인하지 않아도'],
    ],
  },
} as const;

export const END = {
  title: ['다음에 "왜 이렇게 됐죠?"라는 질문을 받으면,', '링크 하나로 답하세요.'],
  body: '데이터를 맞추던 시간에, 목표를 생각하세요. 조직을 만들고 프로젝트를 등록하면 바로 쓸 수 있습니다.',
} as const;
