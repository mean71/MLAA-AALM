// 자동 생성 — design/front.json · 현재 API 계약 → scripts/gen-front.mjs. 손으로 고치지 않음.
export const SCREEN_DATA = {
  'PG-PUB-02': {
    queries: ['Q-0010-01'],
    ownerQueries: [],
    actions: [],
  },
  'PG-PUB-03': {
    queries: ['Q-0010-01'],
    ownerQueries: [],
    actions: [],
  },
  'PG-PUB-05': {
    queries: [],
    ownerQueries: [],
    actions: [],
  },
  'PG-PUB-06': {
    queries: [],
    ownerQueries: [],
    actions: [],
  },
  'PG-CHG-01': {
    queries: ['Q-0023-07', 'Q-0023-02', 'Q-0023-08', 'Q-0019-19', 'Q-0047-02'],
    ownerQueries: ['Q-0023-07'],
    actions: ['P-CHANGE-PROPOSE'],
  },
  'PG-CHG-02': {
    queries: ['Q-0023-03', 'Q-0017-01', 'Q-0023-02', 'Q-0019-19', 'Q-0047-02'],
    ownerQueries: ['Q-0023-03'],
    actions: ['P-BASELINE-CHANGE', 'P-BASELINE-REJECT'],
  },
  'PG-CHG-04': {
    queries: ['Q-0047-02', 'Q-0023-14', 'Q-0019-19'],
    ownerQueries: ['Q-0047-02'],
    actions: ['P-IMPACT-CLOSE'],
  },
  'PG-REQ-12': {
    queries: ['Q-0046-01'],
    ownerQueries: ['Q-0046-01'],
    actions: [],
  },
  'PG-TRC-02': {
    queries: ['Q-0046-01'],
    ownerQueries: [],
    actions: [],
  },
  'PG-ADM-00': {
    queries: ['Q-0040-04'],
    ownerQueries: [],
    actions: [],
  },
  'PG-ADM-01': {
    queries: ['Q-0040-04', 'Q-0040-02', 'Q-0010-01'],
    ownerQueries: ['Q-0040-04', 'Q-0040-02'],
    actions: ['P-OP-SERVICE-CONTROL', 'P-OP-INVITE', 'P-OP-LEGAL-DOC'],
  },
  'PG-ADM-11': {
    queries: ['Q-0040-01'],
    ownerQueries: ['Q-0040-01'],
    actions: ['P-OP-REPORT-HANDLE'],
  },
  'PG-EXT-01': {
    queries: [],
    ownerQueries: [],
    actions: ['P-MCP-CONN'],
  },
  'PG-AUTH-01': {
    queries: [],
    ownerQueries: [],
    actions: ['P-PREAUTH-LOGIN'],
  },
  'PG-AUTH-02': {
    queries: ['Q-0040-09'],
    ownerQueries: ['Q-0040-09'],
    actions: ['P-PREAUTH-SIGNUP', 'P-ACCOUNT-ISSUE'],
  },
  'PG-AUTH-03': {
    queries: ['Q-0019-06'],
    ownerQueries: ['Q-0019-06'],
    actions: ['P-PREAUTH-ENROLL'],
  },
  'PG-ORG-01': {
    queries: ['Q-0019-03', 'Q-0019-16', 'Q-0019-08', 'Q-0019-13'],
    ownerQueries: ['Q-0019-03', 'Q-0019-16'],
    actions: ['P-ACCOUNT-ISSUE', 'P-TEAM-WRITE', 'P-GRANT', 'P-ROLE-WRITE'],
  },
  'PG-ORG-02': {
    queries: ['Q-0019-17', 'Q-0019-13', 'Q-0019-08', 'Q-0019-09', 'Q-0019-05', 'Q-0019-16'],
    ownerQueries: ['Q-0019-17', 'Q-0019-05'],
    actions: ['P-GRANT', 'P-ACCOUNT-ISSUE', 'P-ACCOUNT-LINK', 'P-MEMBER-WRITE', 'P-TEAM-WRITE'],
  },
  'PG-ORG-07': {
    queries: ['Q-0019-09', 'Q-0019-03'],
    ownerQueries: ['Q-0019-09'],
    actions: [],
  },
  'PG-ME-01': {
    queries: ['Q-0019-12', 'Q-0019-08'],
    ownerQueries: ['Q-0019-12'],
    actions: ['P-AUTH-METHOD'],
  },
  'PG-PRJ-02': {
    queries: ['Q-0019-09', 'Q-0019-01', 'Q-0019-19', 'Q-0023-01', 'Q-0023-07'],
    ownerQueries: [],
    actions: [],
  },
  'PG-SET-01': {
    queries: [],
    ownerQueries: [],
    actions: ['P-PROJECT', 'P-MCP-CONN'],
  },
  'PG-HOME-01': {
    queries: ['Q-0019-08', 'Q-0047-03'],
    ownerQueries: ['Q-0019-08'],
    actions: [],
  },
  'PG-PRJ-01': {
    queries: ['Q-0047-04', 'Q-0012-03'],
    ownerQueries: ['Q-0047-04'],
    actions: [],
  },
  'PG-REQ-01': {
    queries: ['Q-0023-08', 'Q-0023-10', 'Q-0019-01', 'Q-0019-19'],
    ownerQueries: ['Q-0023-08'],
    actions: ['P-REQ', 'P-ASSIGN'],
  },
  'PG-REQ-03': {
    queries: [
      'Q-0023-02',
      'Q-0023-09',
      'Q-0019-01',
      'Q-0023-14',
      'Q-0023-07',
      'Q-0019-09',
      'Q-0019-19',
      'Q-0047-02',
    ],
    ownerQueries: ['Q-0023-02', 'Q-0019-01'],
    actions: ['P-REQ', 'P-BASELINE-CHANGE', 'P-CHANGE-PROPOSE', 'P-JUDGMENT-DRAFT', 'P-ASSIGN'],
  },
  'PG-SCH-01': {
    queries: ['Q-0012-01', 'Q-0012-02', 'Q-0012-03', 'Q-0019-01', 'Q-0019-19'],
    ownerQueries: ['Q-0012-01'],
    actions: ['P-TASK'],
  },
  'PG-SCH-02': {
    queries: ['Q-0046-01'],
    ownerQueries: ['Q-0046-01'],
    actions: [],
  },
  'PG-SCH-04': {
    queries: [
      'Q-0023-02',
      'Q-0012-01',
      'Q-0012-02',
      'Q-0012-04',
      'Q-0023-05',
      'Q-0023-08',
      'Q-0019-01',
      'Q-0019-09',
      'Q-0019-19',
    ],
    ownerQueries: ['Q-0023-02', 'Q-0012-02'],
    actions: ['P-TASK', 'P-ASSIGN'],
  },
  'PG-DEC-02': {
    queries: ['Q-0046-01'],
    ownerQueries: [],
    actions: [],
  },
  'PG-DEC-01': {
    queries: ['Q-0023-01', 'Q-0019-01', 'Q-0019-19', 'Q-0026-03', 'Q-0026-02'],
    ownerQueries: ['Q-0023-01'],
    actions: ['P-DECISION-WRITE'],
  },
  'PG-DEC-04': {
    queries: ['Q-0019-01', 'Q-0019-19'],
    ownerQueries: [],
    actions: ['P-DECISION-WRITE'],
  },
  'PG-DEC-10': {
    queries: ['Q-0026-03', 'Q-0026-02', 'Q-0012-01', 'Q-0019-19'],
    ownerQueries: ['Q-0026-03'],
    actions: ['P-JUDGMENT-DRAFT'],
  },
  'PG-DEC-11': {
    queries: ['Q-0026-02'],
    ownerQueries: ['Q-0026-02'],
    actions: ['P-JUDGMENT-ANSWER'],
  },
  'PG-DEC-03': {
    queries: [
      'Q-0023-02',
      'Q-0023-01',
      'Q-0023-05',
      'Q-0019-01',
      'Q-0019-09',
      'Q-0019-19',
      'Q-0047-02',
    ],
    ownerQueries: ['Q-0023-02'],
    actions: ['P-DECISION-WRITE', 'P-BASELINE-CHANGE', 'P-CHANGE-PROPOSE'],
  },
  'PG-DSN-01': {
    queries: ['Q-0046-01', 'Q-0049-02'],
    ownerQueries: [],
    actions: [],
  },
  'PG-DSN-02': {
    queries: ['Q-0049-02'],
    ownerQueries: ['Q-0049-02'],
    actions: [],
  },
  'PG-REQ-08': {
    queries: ['Q-0049-03'],
    ownerQueries: ['Q-0049-03'],
    actions: [],
  },
  'PG-DSN-03': {
    queries: ['Q-0049-04', 'Q-0049-02'],
    ownerQueries: ['Q-0049-04'],
    actions: [],
  },
  'PG-DSN-05': {
    queries: ['Q-0049-05', 'Q-0049-02'],
    ownerQueries: ['Q-0049-05'],
    actions: [],
  },
  'PG-DSN-11': {
    queries: ['Q-0048-01'],
    ownerQueries: ['Q-0048-01'],
    actions: [],
  },
  'PG-DSN-12': {
    queries: ['Q-0048-22'],
    ownerQueries: ['Q-0048-22'],
    actions: [],
  },
  'PG-DSN-27': {
    queries: ['Q-0048-05', 'Q-0048-07', 'Q-0048-21', 'Q-0023-01', 'Q-0046-01'],
    ownerQueries: ['Q-0048-05', 'Q-0048-07', 'Q-0048-21'],
    actions: [],
  },
  'PG-DSN-22': {
    queries: ['Q-0048-06', 'Q-0048-07', 'Q-0023-02', 'Q-0023-05', 'Q-0019-09'],
    ownerQueries: ['Q-0048-06'],
    actions: [],
  },
  'PG-COM-20': {
    queries: [],
    ownerQueries: [],
    actions: [],
  },
  'PG-DSN-40': {
    queries: ['Q-0048-14', 'Q-0048-24', 'Q-0023-01', 'Q-0023-02'],
    ownerQueries: ['Q-0048-14', 'Q-0048-24'],
    actions: [],
  },
  'PG-DSN-41': {
    queries: ['Q-0048-23'],
    ownerQueries: ['Q-0048-23'],
    actions: [],
  },
  'PG-DSN-30': {
    queries: ['Q-0048-10', 'Q-0048-11', 'Q-0023-05'],
    ownerQueries: ['Q-0048-10'],
    actions: [],
  },
  'PG-DSN-06': {
    queries: [],
    ownerQueries: [],
    actions: ['P-ARCH-WRITE'],
  },
} as const;
