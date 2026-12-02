// 시연 자료 싣기의 계산 부분 — 브라우저 · 서버 없이 시험한다(demo-seed.test.mjs).
// 자료 파일의 모양은 docs/로컬-시연.md 「시연 자료 싣기」와 scripts/demo-seed.example.json.
import { createHash } from 'node:crypto';
import path from 'node:path';

export const FORMAT = 'mlaa-demo-seed/1';
const ROLES = ['소유자', '프로젝트 관리자', '편집자', '승인자', '조회자', '조직 관리자'];
const LINE_KINDS = ['수용 기준', '업무 규칙', '설계 결정', '추적 연결', '메모'];
const RELEASES = ['R1', 'R2', '나중', '제외'];
const MOSCOW = ['필수', '권장', '선택', '제외'];
const VERIFY = ['시험', '검토(인스펙션)', '시연', '분석'];
const OUTCOMES = ['apply', 'reject', 'open'];
const CLEANUP = ['정리됨', '정리 전'];

/** 명령 줄 → 설정. 모르는 인자 · 빠진 값이면 던진다 */
export function parseArgs(argv) {
  const out = { mail: null, headed: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = () => {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(`${flag} 다음에 값이 없다`);
      i += 1;
      return next;
    };
    if (flag === '--base') out.base = value();
    else if (flag === '--data') out.data = value();
    else if (flag === '--state') out.state = value();
    else if (flag === '--mail') out.mail = value();
    else if (flag === '--headed') out.headed = true;
    else throw new Error(`모르는 인자: ${flag}`);
  }
  if (!out.base || !out.data) throw new Error('--base(화면 주소)와 --data(자료 파일)는 꼭 준다');
  const base = new URL(out.base);
  if (base.hostname === '127.0.0.1') {
    throw new Error('패스키는 주소 이름에 묶인다 — 127.0.0.1이 아니라 localhost로 준다');
  }
  out.base = base.origin;
  const local = base.hostname === 'localhost';
  out.mail ??= local ? 'dev' : 'prompt';
  if (!['dev', 'prompt'].includes(out.mail)) throw new Error('--mail은 dev 또는 prompt');
  out.state ??= defaultStatePath(out.data, out.base);
  return out;
}

/** 상태 파일(계정의 패스키 · 만든 기록 ID) — 자료 파일 옆, 주소마다 따로 */
export function defaultStatePath(dataPath, base) {
  const { host } = new URL(base);
  return path.join(
    path.dirname(path.resolve(dataPath)),
    `seed-state-${host.replace(/[^\w.-]/g, '_')}.json`,
  );
}

/** 자료 파일을 검사한다 — 문제 목록(빈 배열이면 통과) */
export function validateSeed(data) {
  const errors = [];
  const fail = (text) => errors.push(text);
  if (data?.format !== FORMAT) fail(`format이 ${FORMAT}이 아니다`);
  if (!data?.organization?.name) fail('organization.name이 없다');
  if (!data?.project?.name) fail('project.name이 없다');
  const accounts = new Map((data?.accounts ?? []).map((a) => [a.key, a]));
  const owners = (data?.accounts ?? []).filter((a) => a.role === '소유자');
  if (owners.length !== 1) fail('소유자 계정은 하나여야 한다');
  for (const a of data?.accounts ?? []) {
    if (!a.key || !a.name || !a.email)
      fail(`계정 ${a.key ?? '?'}: key · name · email이 있어야 한다`);
    if (String(a.email).includes('@')) fail(`계정 ${a.key}: email은 @ 앞부분만 적는다`);
    if (!ROLES.includes(a.role)) fail(`계정 ${a.key}: 모르는 역할 ${a.role}`);
    if (a.team && !(data.teams ?? []).includes(a.team)) fail(`계정 ${a.key}: 없는 팀 ${a.team}`);
  }
  const areas = new Set((data?.areas ?? []).map((a) => a.key));
  for (const a of data?.areas ?? []) {
    if (!a.name) fail(`기능 영역 ${a.key}: 이름이 없다`);
    if (!accounts.has(a.author)) fail(`기능 영역 ${a.key}: 없는 계정 ${a.author}`);
  }
  const reqs = new Map();
  for (const r of data?.requirements ?? []) {
    if (reqs.has(r.key)) fail(`요구 ${r.key}: 열쇠가 겹친다`);
    reqs.set(r.key, r);
    if (!areas.has(r.area)) fail(`요구 ${r.key}: 없는 기능 영역 ${r.area}`);
    if (!accounts.has(r.author)) fail(`요구 ${r.key}: 없는 계정 ${r.author}`);
    if (!['기능', '비기능'].includes(r.class)) fail(`요구 ${r.key}: 분류는 기능 · 비기능`);
    if (!['후보', '보류'].includes(r.status)) fail(`요구 ${r.key}: 상태는 후보 · 보류`);
    if (!['approve', 'request', 'none'].includes(r.approval)) fail(`요구 ${r.key}: approval 값`);
    const lines = new Map((r.lines ?? []).map((l) => [l.no, l]));
    for (const l of r.lines ?? []) {
      if (!l.text || !LINE_KINDS.includes(l.kind) || !RELEASES.includes(l.release))
        fail(`요구 ${r.key} 줄 ${l.no}: 글 · 구분 · 릴리스`);
      if (!MOSCOW.includes(l.moscow)) fail(`요구 ${r.key} 줄 ${l.no}: 우선순위`);
      if ((l.verify ?? []).some((v) => !VERIFY.includes(v)))
        fail(`요구 ${r.key} 줄 ${l.no}: 검증 방법`);
    }
    if (!r.versions?.length) fail(`요구 ${r.key}: 버전이 없다`);
    let title;
    for (const [i, v] of (r.versions ?? []).entries()) {
      if (!v.title || v.title.length > 200) fail(`요구 ${r.key} 버전 ${i + 1}: 제목(200자 안)`);
      if (title !== undefined && v.title !== title)
        fail(`요구 ${r.key}: 버전마다 제목이 같아야 한다(다시 실을 때 제목으로 찾는다)`);
      title = v.title;
      for (const no of v.lines ?? [])
        if (!lines.has(no)) fail(`요구 ${r.key} 버전 ${i + 1}: 없는 줄 ${no}`);
    }
  }
  for (const l of data?.trace_links ?? []) {
    if (!reqs.has(l.from) || !reqs.has(l.to)) fail(`추적 링크 ${l.from}→${l.to}: 없는 요구`);
  }
  const crKeys = new Set();
  for (const c of data?.change_requests ?? []) {
    if (crKeys.has(c.key)) fail(`변경 요청 ${c.key}: 열쇠가 겹친다`);
    crKeys.add(c.key);
    const r = reqs.get(c.target);
    if (!r) {
      fail(`변경 요청 ${c.key}: 없는 요구 ${c.target}`);
      continue;
    }
    if (r.approval !== 'approve') fail(`변경 요청 ${c.key}: 대상이 승인본이 아니다`);
    if (!accounts.has(c.by)) fail(`변경 요청 ${c.key}: 없는 계정 ${c.by}`);
    if (!OUTCOMES.includes(c.outcome)) fail(`변경 요청 ${c.key}: outcome 값`);
    if (c.outcome !== 'open' && (!accounts.has(c.decided_by) || c.decided_by === c.by))
      fail(`변경 요청 ${c.key}: 처리하는 계정은 올린 계정과 달라야 한다`);
    if (!c.reason) fail(`변경 요청 ${c.key}: 이유가 없다`);
    const final = new Set(r.versions.at(-1).lines);
    const set = c.set_line;
    if (!set) fail(`변경 요청 ${c.key}: set_line이 없다`);
    else {
      if (!final.has(set.line)) fail(`변경 요청 ${c.key}: 승인본에 없는 줄 ${set.line}`);
      const allowed = { 'aci.moscow': MOSCOW, 'aci.release': RELEASES, 'aci.cleanup': CLEANUP };
      if (!allowed[set.field]?.includes(set.value))
        fail(`변경 요청 ${c.key}: 바꿀 칸은 우선순위 · 릴리스 · 정리 상태(값 목록 안)`);
    }
  }
  // 요청자와 승인자는 달라야 한다 — 요구를 쓴 계정이 그 요구를 승인하지 않는다
  const approver = data?.approver ?? 'approver';
  if ((data?.requirements ?? []).some((r) => r.approval === 'approve') && !accounts.has(approver))
    fail(`승인하는 계정 ${approver}이 없다`);
  for (const r of data?.requirements ?? [])
    if (r.approval === 'approve' && r.author === approver)
      fail(`요구 ${r.key}: 쓴 계정과 승인하는 계정이 같다`);
  return errors;
}

/** 요구 줄 하나 → 서버의 줄 값 */
export function lineValue(line) {
  return {
    'aci.text': line.text,
    'aci.line_no': line.no,
    'aci.line_kind': line.kind,
    'aci.release': line.release,
    'aci.moscow': line.moscow,
    'aci.cleanup': line.cleanup ?? '정리 전',
    ...(line.verify?.length ? { verify_methods: line.verify } : {}),
  };
}

/**
 * 요구 버전 하나의 값 묶음. 지금 서버에 있는 줄(existing — 줄 번호가 같으면 line_id를 그대로)을 이어 받는다.
 * 새 줄은 line_id 없이 보낸다(화면의 줄 더하기와 같다).
 */
export function requirementFields(req, versionIndex, areaId, existing = []) {
  const byNo = new Map(req.lines.map((l) => [l.no, l]));
  const ids = new Map(existing.map((l) => [l['aci.line_no'], l.line_id]));
  const lines = req.versions[versionIndex].lines.map((no) => {
    const value = lineValue(byNo.get(no));
    const id = ids.get(no);
    return id === undefined ? value : { ...value, line_id: id };
  });
  return {
    'req.class': req.class,
    'req.status': req.status,
    'req.group': areaId,
    'req.order': req.order,
    'rqa.area': [],
    aci_lines: lines,
  };
}

/**
 * 변경 요청의 바뀌는 칸 — 승인본의 줄 하나의 값(우선순위 · 릴리스 · 정리 상태)을 바꾼다.
 * 서버는 있는 칸의 값만 바꾼다(줄 더하기 · 빼기 경로는 받지 않음) — 줄은 줄 번호로 서버의 줄 ID를 찾는다.
 */
export function changeOf(cr, existing) {
  const { line, field, value } = cr.set_line;
  const found = existing.find((l) => l['aci.line_no'] === line);
  if (!found || found.line_id === undefined) {
    throw new Error(`변경 요청 ${cr.key}: 서버의 요구에 줄 ${line}이 없다`);
  }
  return [{ path: { field, array: 'aci_lines', line_id: found.line_id }, new_value: value }];
}

/** 이 요구가 이미 끝난 상태인가 — 다시 실을 때 건너뛸지 */
export function requirementDone(req, row) {
  if (!row) return false;
  const want = req.versions.length;
  const approved = row.approved_version !== undefined && row.approved_version !== null;
  if (req.approval === 'approve') return approved && row.version >= want;
  return row.version >= want;
}

/** 실은 뒤 수를 세어 한 줄로 */
export function summaryLine(counts) {
  return Object.entries(counts)
    .map(([name, n]) => `${name} ${n}`)
    .join(' · ');
}

/** 관리 입력의 지문 — 키 순서를 맞춘 압축 JSON의 SHA-256(화면의 역할 주기와 같은 셈) */
export function managementDigest(input) {
  const canonical = JSON.stringify(
    Object.fromEntries(
      Object.keys(input)
        .sort()
        .map((key) => [key, input[key]]),
    ),
  );
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
