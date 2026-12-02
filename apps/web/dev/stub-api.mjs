// 개발 서버 전용 대역 응답 — 서버 없이 화면을 띄워 볼 때만 쓴다(MLAA_DEV_STUB=1 pnpm dev).
// 개발 서버의 미들웨어라 빌드한 묶음에는 들어가지 않는다. 자료는 메모리에만 있고 서버를 끄면 사라진다.
// 응답 모양은 API 계약을 따르지만 검사 · 권한 판정 · 저장은 하지 않는다 — 진짜 서버의 동작을 대신 증명하지 않는다.

const ORG = { id: 'org-demo', name: '시연 조직' };
const ACCOUNTS = {
  owner: { id: 'acc-owner', kind: '소유자', member_name: '정하람', email: 'owner@example.com' },
  writer: { id: 'acc-writer', kind: '작업', member_name: '김작성', email: 'writer@example.com' },
};
const AREA = 'area-common';
const line = (id, text) => ({
  line_id: id,
  'aci.text': text,
  'aci.line_no': String(id),
  'aci.line_kind': '수용 기준',
  'aci.release': 'R1',
  'aci.moscow': '필수',
  'aci.cleanup': '정리됨',
});

function freshState() {
  return {
    who: 'writer',
    projects: [{ id: 'prj-1', name: 'MLAA' }],
    accounts: [
      {
        id: 'acc-owner',
        kind: '소유자',
        display: '정하람',
        linked: true,
        member_name: '정하람',
        email_state: '인증됨',
        roles: [{ role_id: 'role-owner', role_name: '소유자', scope_kind: '조직' }],
      },
      {
        id: 'acc-writer',
        kind: '작업',
        display: '김작성',
        linked: true,
        member_name: '김작성',
        email_state: '인증됨',
        roles: [{ role_id: 'role-editor', role_name: '편집자', scope_kind: '프로젝트' }],
      },
    ],
    records: [
      {
        id: 'req-1',
        no: 'REQ-0001',
        title: '초대로만 가입한다',
        shown: '승인',
        versions: 2,
        approvedVersion: 2,
        field_values: {
          'req.class': '기능',
          'req.status': '후보',
          'req.group': AREA,
          'req.order': 1,
          'req.solution': '가입 문이 초대만이면 초대 코드를 함께 받는다',
          aci_lines: [
            line(1, '초대 코드 없이 가입하면 거부한다'),
            line(2, '쓴 초대 코드는 다시 쓰지 못한다'),
          ],
        },
      },
      {
        id: 'req-2',
        no: 'REQ-0002',
        title: '패스키로만 로그인한다',
        shown: '초안',
        versions: 1,
        approvedVersion: null,
        field_values: {
          'req.class': '비기능',
          'req.status': '후보',
          'req.group': AREA,
          'req.order': 2,
          aci_lines: [line(1, '비밀번호 칸이 없다')],
        },
      },
    ],
    challenges: new Map(),
  };
}

let state = freshState();
const b64 = (n) =>
  Buffer.from(Array.from({ length: n }, () => Math.floor(Math.random() * 256))).toString(
    'base64url',
  );
const later = (minutes = 0) => new Date(Date.now() + minutes * 60000).toISOString();
const page = (items) => ({ items, total: items.length, page: 1, size: 25 });

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function requirementRow(record) {
  return {
    id: record.id,
    kind: '요구',
    record_version_at: later(),
    acc_id: 'acc-writer',
    no: record.no,
    title: record.title,
    version: record.versions,
    state: record.shown,
    approved_version: record.approvedVersion ?? undefined,
    field_values: Object.fromEntries(
      Object.entries(record.field_values).filter(([, value]) => !Array.isArray(value)),
    ),
    line_counts: { aci_lines: (record.field_values.aci_lines ?? []).length },
  };
}

/** 주소와 메서드로 응답을 고른다 — [상태, 본문]. 모르는 주소는 null */
async function route(method, path, query, req) {
  const call = `${method} ${path}`;
  const signedIn = state.who !== null;
  // 시연용 스위치 — 누구로 볼지, 처음 상태로 되돌리기
  if (call === 'POST /__stub/as') {
    const who = query.get('who');
    state.who = who === 'none' ? null : who in ACCOUNTS ? who : state.who;
    return [204, null];
  }
  if (call === 'POST /__stub/reset') {
    state = freshState();
    return [204, null];
  }
  if (!path.startsWith('/api/v1/')) return null;
  const api = path.slice('/api/v1'.length);

  // 로그인 전에도 되는 것
  if (call === 'GET /api/v1/public/signup-gate') return [200, { gate: '초대만' }];
  if (api === '/public/legal-documents') {
    const kind = query.get('kind');
    return [
      200,
      {
        kind,
        version: kind === '이용약관' ? 3 : 2,
        effective_at: '2026-11-01T00:00:00Z',
        body: '',
      },
    ];
  }
  if (call === 'POST /api/v1/auth/email-codes')
    return [202, { flow_token: `flow-${b64(18)}`, expires_at: later(10), resend_after: later(1) }];
  if (call === 'POST /api/v1/auth/email-codes/verify')
    return [200, { email_code_ids: ['00000000-0000-7000-8000-00000000c0de'] }];
  if (call === 'POST /api/v1/auth/signup')
    return [
      201,
      {
        organization_id: ORG.id,
        account_id: 'acc-owner',
        member_id: 'mem-owner',
        registration_code: `reg-${b64(12)}`,
        registration_code_expires_at: later(30),
        recovery_code: 'RCV-DEMO-1111-2222',
      },
    ];
  if (call === 'POST /api/v1/auth/activation/check')
    return [200, { valid: true, account_display: '김작성 · 업무 계정', account_kind: '작업' }];
  if (call === 'POST /api/v1/auth/passkeys/options')
    return [
      200,
      {
        ceremony_id: `cer-${b64(6)}`,
        expires_at: later(5),
        public_key: {
          challenge: b64(32),
          rp: { id: 'localhost', name: 'MLAA' },
          user: { id: b64(16), name: 'demo', displayName: '시연 계정' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        },
      },
    ];
  if (call === 'POST /api/v1/auth/passkeys')
    return [201, { authenticator_id: 'auth-1', account_id: 'acc-owner' }];
  if (call === 'POST /api/v1/auth/sessions/options')
    return [
      200,
      {
        ceremony_id: `cer-${b64(6)}`,
        expires_at: later(5),
        public_key: { challenge: b64(32), rpId: 'localhost', userVerification: 'required' },
      },
    ];
  if (call === 'POST /api/v1/auth/sessions') {
    state.who = state.who ?? 'writer';
    return [
      201,
      {
        account_id: ACCOUNTS[state.who].id,
        account_kind: ACCOUNTS[state.who].kind,
        organization_id: ORG.id,
        expires_at: later(480),
      },
    ];
  }

  if (!signedIn)
    return [
      401,
      { type: 'about:blank', title: '로그인이 필요합니다', status: 401, code: 'unauthenticated' },
    ];
  const me = ACCOUNTS[state.who];

  if (call === 'DELETE /api/v1/auth/sessions/current') {
    state.who = null;
    return [204, null];
  }
  if (call === 'GET /api/v1/me') return [200, { ...me, org_id: ORG.id, org_name: ORG.name }];
  if (call === 'GET /api/v1/org/accounts')
    return me.kind === '소유자'
      ? [200, page(state.accounts)]
      : [
          403,
          { type: 'about:blank', title: '권한 없음', status: 403, code: 'action_not_permitted' },
        ];
  if (call === 'GET /api/v1/org/roles')
    return [
      200,
      page([
        {
          id: 'role-editor',
          version: 1,
          name: '편집자',
          scope: '프로젝트',
          role_class: '일반',
          product_role: true,
          grantable: true,
          actions: [{ action_id: 'P-REQ', scope: '프로젝트' }],
        },
        {
          id: 'role-approver',
          version: 1,
          name: '승인자',
          scope: '프로젝트',
          role_class: '승인 전용',
          product_role: true,
          grantable: true,
          actions: [{ action_id: 'P-BASELINE-CHANGE', scope: '프로젝트' }],
        },
        {
          id: 'role-org-admin',
          version: 1,
          name: '조직 관리자',
          scope: '조직',
          role_class: '일반',
          product_role: true,
          grantable: true,
          actions: [{ action_id: 'P-GRANT', scope: '조직' }],
        },
      ]),
    ];
  if (call === 'POST /api/v1/org/members')
    return [201, { id: `mem-${state.accounts.length + 1}`, _name: (await readBody(req)).name }];
  if (call === 'POST /api/v1/org/accounts') {
    const id = `acc-${state.accounts.length + 1}`;
    state.accounts.push({
      id,
      kind: '작업',
      display: `연결 없음 · 업무 계정 · ${id}`,
      linked: false,
      roles: [],
    });
    return [201, { id }];
  }
  const link = api.match(/^\/org\/accounts\/([^/]+)\/link$/);
  if (link && method === 'POST') {
    const account = state.accounts.find((item) => item.id === link[1]);
    if (account)
      Object.assign(account, {
        linked: true,
        member_name: '새 구성원',
        display: '새 구성원',
        email_state: '미인증',
      });
    return [
      201,
      {
        link_id: 'link-1',
        activation_code_id: 'code-1',
        activation_code: `act-${b64(12)}`,
        activation_code_expires_at: later(1440),
      },
    ];
  }
  if (call === 'GET /api/v1/projects') return [200, page(state.projects)];
  if (call === 'POST /api/v1/projects') {
    const project = { id: `prj-${state.projects.length + 1}`, name: (await readBody(req)).name };
    state.projects.push(project);
    return [201, { id: project.id, version: 1 }];
  }
  const inProject = api.match(/^\/projects\/([^/]+)\/(requirements|records)$/);
  if (inProject) {
    const [, projectId, what] = inProject;
    const records =
      projectId === 'prj-1'
        ? state.records
        : state.records.filter((item) => item.projectId === projectId);
    if (what === 'records' && method === 'GET') {
      if (query.get('kind') === '요구사항 문서')
        return [
          200,
          page([
            {
              id: AREA,
              kind: '요구사항 문서',
              no: 'RG-0001',
              title: '공통',
              version: 1,
              state: '초안',
              record_version_at: later(),
              acc_id: 'acc-writer',
              field_values: { 'rg.no': '공통', 'rg.status': '후보' },
            },
          ]),
        ];
      return [200, page(records.map(requirementRow))];
    }
    if (what === 'requirements') return [200, page(records.map(requirementRow))];
    if (what === 'records' && method === 'POST') {
      const body = await readBody(req);
      // 기능 영역(요구사항 문서)은 하나만 둔다 — 새로 만들어도 그 하나를 돌려준다
      if (body.kind === '요구사항 문서') return [201, { id: AREA, version: 1 }];
      const record = {
        id: `req-${state.records.length + 1}`,
        no: `REQ-${String(state.records.length + 1).padStart(4, '0')}`,
        title: body.title,
        shown: '초안',
        versions: 1,
        approvedVersion: null,
        field_values: body.field_values ?? {},
        projectId,
      };
      state.records.push(record);
      return [201, { id: record.id, version: 1 }];
    }
  }
  const recordPath = api.match(/^\/records\/([^/]+)(\/versions)?$/);
  if (recordPath) {
    const record = state.records.find((item) => item.id === recordPath[1]);
    if (!record)
      return [404, { type: 'about:blank', title: '없음', status: 404, code: 'not_visible' }];
    if (recordPath[2])
      return [
        200,
        page(
          Array.from({ length: record.versions }, (_, index) => ({
            ver: record.versions - index,
            record_version_at: later(-index * 20),
            origin: '웹',
            approved: record.approvedVersion === record.versions - index,
          })),
        ),
      ];
    if (method === 'GET')
      return [
        200,
        {
          id: record.id,
          no: record.no,
          title: record.title,
          kind: '요구',
          version: record.versions,
          state: record.shown,
          field_values: record.field_values,
          record_version_at: later(0),
        },
      ];
    if (method === 'PUT') {
      const body = await readBody(req);
      if (body.base_version !== record.versions)
        return [
          409,
          { type: 'about:blank', title: '버전 어긋남', status: 409, code: 'version_conflict' },
        ];
      const lines = (body.field_values?.aci_lines ?? []).map((item, index) => ({
        ...item,
        line_id: item.line_id ?? index + 1,
        // 번호 없이 온 새 줄은 서버가 매긴다
        'aci.line_no': item['aci.line_no'] ?? String(index + 1),
      }));
      Object.assign(record, {
        title: body.title ?? record.title,
        field_values: { ...body.field_values, aci_lines: lines },
        versions: record.versions + 1,
      });
      return [200, { id: record.id, version: record.versions }];
    }
  }
  if (call === 'POST /api/v1/approval-challenges') {
    const body = await readBody(req);
    const id = `ch-${b64(6)}`;
    state.challenges.set(id, body);
    return [
      201,
      {
        id,
        expires_at: later(5),
        public_key: { challenge: b64(32), rpId: 'localhost', userVerification: 'required' },
      },
    ];
  }
  if (call === 'POST /api/v1/approvals') {
    const target = state.challenges.get((await readBody(req)).challenge_id);
    const record = state.records.find((item) => item.id === target?.target_id);
    if (record) Object.assign(record, { shown: '승인', approvedVersion: record.versions });
    return [201, { id: 'ap-1', approved_at: later(0) }];
  }
  return [
    404,
    { type: 'about:blank', title: '대역 응답에 없는 주소', status: 404, code: 'not_visible' },
  ];
}

/** Vite 개발 서버 플러그인 — 개발 서버에만 걸린다(빌드에는 걸리지 않는다) */
export function stubApi() {
  return {
    name: 'mlaa-dev-stub-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const result = await route(req.method ?? 'GET', url.pathname, url.searchParams, req);
        if (!result) {
          next();
          return;
        }
        const [status, body] = result;
        res.statusCode = status;
        res.setHeader('X-Request-Id', `stub-${Date.now()}`);
        if (body === null) {
          res.end();
          return;
        }
        res.setHeader(
          'Content-Type',
          status >= 400 ? 'application/problem+json' : 'application/json',
        );
        res.end(JSON.stringify(body));
      });
    },
  };
}
