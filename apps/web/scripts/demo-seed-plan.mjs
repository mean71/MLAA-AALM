// 시연 자료 싣기의 계산 부분 — 브라우저 · 서버 없이 시험한다(demo-seed.test.mjs).
// 자료 파일의 모양은 docs/로컬-시연.md 「시연 자료 싣기」와 scripts/demo-seed.example.json.
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';

export const FORMAT = 'mlaa-demo-seed/1';
const ROLES = ['소유자', '프로젝트 관리자', '편집자', '승인자', '조회자', '조직 관리자'];
const LINE_KINDS = ['수용 기준', '업무 규칙', '설계 결정', '추적 연결', '메모'];
/** 줄의 우선순위(구현 차례)는 1부터의 순번이고, 비우면(없음 · null) 미정이다 */
const isRelease = (value) => value == null || (Number.isInteger(value) && value >= 1);
const MOSCOW = ['필수', '권장', '선택', '제외'];
const VERIFY = ['시험', '검토(인스펙션)', '시연', '분석'];
const OUTCOMES = ['apply', 'reject', 'open'];
const CLEANUP = ['정리됨', '정리 전'];
const FIELDS = ['데이터', '보안', '성능'];
const CLOSES = ['갱신함', '영향 없음'];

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
    else if (flag === '--relink') out.relink = value();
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
  const approverKey = data?.approver ?? 'approver';
  for (const a of data?.areas ?? []) {
    if (!a.name) fail(`기능 영역 ${a.key}: 이름이 없다`);
    if (!accounts.has(a.author)) fail(`기능 영역 ${a.key}: 없는 계정 ${a.author}`);
    if (a.approve !== undefined && typeof a.approve !== 'boolean')
      fail(`기능 영역 ${a.key}: approve는 참 · 거짓`);
    if (a.approve && a.author === approverKey)
      fail(`기능 영역 ${a.key}: 쓴 계정과 승인하는 계정이 같다`);
  }
  const reqs = new Map();
  for (const r of data?.requirements ?? []) {
    if (reqs.has(r.key)) fail(`요구 ${r.key}: 열쇠가 겹친다`);
    reqs.set(r.key, r);
    if (!areas.has(r.area)) fail(`요구 ${r.key}: 없는 기능 영역 ${r.area}`);
    if (!accounts.has(r.author)) fail(`요구 ${r.key}: 없는 계정 ${r.author}`);
    if (r.class != null && !['기능', '비기능'].includes(r.class))
      fail(`요구 ${r.key}: 분류는 기능 · 비기능(비우면 미정)`);
    if (!['후보', '보류'].includes(r.status)) fail(`요구 ${r.key}: 상태는 후보 · 보류`);
    if (!['approve', 'request', 'none'].includes(r.approval)) fail(`요구 ${r.key}: approval 값`);
    if ((r.fields ?? []).some((f) => !FIELDS.includes(f)))
      fail(`요구 ${r.key}: 적용 분야는 데이터 · 보안 · 성능`);
    if (r.defer_last && (r.approval !== 'none' || (r.versions?.length ?? 0) < 2))
      fail(`요구 ${r.key}: 마지막 버전을 미루는 요구는 승인하지 않고 버전이 둘 이상`);
    const lines = new Map((r.lines ?? []).map((l) => [l.no, l]));
    for (const l of r.lines ?? []) {
      if (!l.text || !LINE_KINDS.includes(l.kind) || !isRelease(l.release))
        fail(`요구 ${r.key} 줄 ${l.no}: 글 · 구분 · 우선순위`);
      if (!MOSCOW.includes(l.moscow)) fail(`요구 ${r.key} 줄 ${l.no}: 중요도`);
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
    const kinds = [c.set_line, c.add_line, c.remove_line].filter((v) => v !== undefined).length;
    if (kinds !== 1) fail(`변경 요청 ${c.key}: set_line · add_line · remove_line 가운데 하나`);
    if (c.add_line !== undefined) {
      if (!(r.lines ?? []).some((l) => l.no === c.add_line))
        fail(`변경 요청 ${c.key}: 요구에 없는 줄 ${c.add_line}`);
      if (final.has(c.add_line)) fail(`변경 요청 ${c.key}: 승인본에 이미 있는 줄 ${c.add_line}`);
    } else if (c.remove_line !== undefined) {
      if (!final.has(c.remove_line)) fail(`변경 요청 ${c.key}: 승인본에 없는 줄 ${c.remove_line}`);
    } else if (set) {
      if (!final.has(set.line)) fail(`변경 요청 ${c.key}: 승인본에 없는 줄 ${set.line}`);
      const allowed = { 'aci.moscow': MOSCOW, 'aci.cleanup': CLEANUP };
      const ok =
        set.field === 'aci.release'
          ? isRelease(set.value)
          : allowed[set.field]?.includes(set.value);
      if (!ok) fail(`변경 요청 ${c.key}: 바꿀 칸은 중요도 · 우선순위 · 정리 상태(값 목록 안)`);
    }
  }
  for (const [i, c] of (data?.recheck_closes ?? []).entries()) {
    const target = reqs.get(c.target);
    if (!target || !reqs.has(c.cause)) fail(`재확인 닫기 ${i + 1}: 없는 요구`);
    if (!CLOSES.includes(c.close)) fail(`재확인 닫기 ${i + 1}: 해결 유형은 갱신함 · 영향 없음`);
    if (c.close === '영향 없음' && !c.reason)
      fail(`재확인 닫기 ${i + 1}: 영향 없음은 이유가 있어야 한다`);
    if (c.close === '갱신함' && !target?.defer_last)
      fail(`재확인 닫기 ${i + 1}: 갱신함은 마지막 버전을 미룬 요구에만`);
    if (!accounts.has(c.by)) fail(`재확인 닫기 ${i + 1}: 없는 계정 ${c.by}`);
    const linked = (data?.trace_links ?? []).some((l) => l.from === c.target && l.to === c.cause);
    if (!linked) fail(`재확인 닫기 ${i + 1}: ${c.target}가 ${c.cause}를 가리키는 링크가 없다`);
  }
  // 요청자와 승인자는 달라야 한다 — 요구를 쓴 계정이 그 요구를 승인하지 않는다
  const approver = data?.approver ?? 'approver';
  if ((data?.requirements ?? []).some((r) => r.approval === 'approve') && !accounts.has(approver))
    fail(`승인하는 계정 ${approver}이 없다`);
  for (const r of data?.requirements ?? [])
    if (r.approval === 'approve' && r.author === approver)
      fail(`요구 ${r.key}: 쓴 계정과 승인하는 계정이 같다`);
  if (data?.design_records !== undefined)
    errors.push(...validateDesignRecords(data.design_records, [...accounts.keys()]));
  return errors;
}

// ── 설계 산출물 기록(화면 · 화면 설계서 · 테이블 · API …) ───────────────
// 종류에 묶이지 않는다 — 종류 이름 · 칸 키 · 줄 배열은 자료 파일이 서버의 종류 정의대로 적고, 서버가 검증한다.
// 다른 설계 기록을 가리키는 칸은 값을 { "ref": "<key>" }로 적는다 — 싣기 전에 그 기록의 ID로 바꾼다.

/** 한 일괄 쓰기 요청의 건수 — 서버 상한(500)보다 작게: 요청 크기와 거부 때 다시 보낼 양 */
export const DESIGN_BATCH = 50;

/** 공유 자료에 들어가면 안 되는 글 — 개인 작업 경로 · 내부 관리 번호 · 도구 자기 표기 · 메일 주소 */
const FORBIDDEN = [
  [new RegExp('[A-Za-z]:[\\\\/](Users|dev|mlaa' + '-work)\\b', 'i'), '개인 작업 경로'],
  [
    new RegExp(['\\.personal' + '-ai', 'gate' + '-candidate', 'mvp' + '-run-\\d'].join('|'), 'i'),
    '개인 작업 경로',
  ],
  [
    new RegExp(
      '\\b(' +
        ['A' + 'R', 'RE' + 'V', 'D' + 'I', 'L' + 'E', 'RE' + 'L', 'CM' + 'D'].join('|') +
        ')-\\d+',
    ),
    '내부 관리 번호',
  ],
  [new RegExp('\\b' + 'Q' + '-\\d{4}-\\d+'), '내부 관리 번호'],
  [
    new RegExp(
      [
        'co' + '-authored-by',
        'generated ' + 'with',
        '\\b(' + ['cla' + 'ude', 'co' + 'dex', 'chat' + 'gpt', 'g' + 'pt-\\d'].join('|') + ')\\b',
      ].join('|'),
      'i',
    ),
    '도구 자기 표기',
  ],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, '메일 주소'],
];

/** 글 하나에 걸리는 금지 무늬(없으면 빈 목록) */
export function forbiddenIn(text) {
  return [...new Set(FORBIDDEN.filter(([pattern]) => pattern.test(text)).map(([, why]) => why))];
}

function refsOf(value, found = []) {
  if (Array.isArray(value)) value.forEach((v) => refsOf(v, found));
  else if (value && typeof value === 'object') {
    if (typeof value.ref === 'string' && Object.keys(value).length === 1) found.push(value.ref);
    else Object.values(value).forEach((v) => refsOf(v, found));
  }
  return found;
}

/** 설계 기록 묶음의 검사 — 문제 글 목록(없으면 빈 목록) */
export function validateDesignRecords(records, accountKeys) {
  const errors = [];
  if (!Array.isArray(records)) return ['design_records는 목록이어야 한다'];
  const keys = new Map();
  for (const [i, r] of records.entries()) {
    const at = `설계 기록 ${r?.key ?? i + 1}`;
    if (!r?.key || !r?.kind || !r?.title) errors.push(`${at}: key · kind · title이 있어야 한다`);
    if (keys.has(r?.key)) errors.push(`${at}: key가 겹친다`);
    keys.set(r?.key, r);
    if (!accountKeys.includes(r?.author)) errors.push(`${at}: 없는 계정 ${r?.author}`);
    if (r?.fields !== undefined && (typeof r.fields !== 'object' || Array.isArray(r.fields)))
      errors.push(`${at}: fields는 값 묶음이어야 한다`);
    const hits = new Set(forbiddenIn(JSON.stringify([r?.title, r?.fields ?? {}])));
    for (const why of hits) errors.push(`${at}: ${why}가 들어 있다 — 싣지 않는다`);
  }
  for (const r of records)
    for (const ref of refsOf(r?.fields ?? {}))
      if (!keys.has(ref)) errors.push(`설계 기록 ${r.key}: 없는 기록 ${ref}를 가리킨다`);
  try {
    designOrder(records);
  } catch (error) {
    errors.push(error.message);
  }
  return errors;
}

/**
 * 설계 기록 ID — 앞에 실은 적이 있으면(상태 파일) 그 ID, 없으면 새 시각 꼴 ID(7판).
 * 서버는 화면이 정한 새 ID를 지금에서 하루 안의 7판만 받으므로 이름으로 정한 고정 ID는 쓸 수 없다 — 다시 돌려도 같은 기록이 되는 것은 상태 파일이 맡는다
 */
export function designRecordId(known, key, now = Date.now(), rand = randomBytes(10)) {
  if (known && known[key]) return known[key];
  const b = Buffer.alloc(16);
  b.writeUIntBE(now, 0, 6);
  rand.copy(b, 6, 0, 10);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = b.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 싣는 차례 — 가리키는 기록이 먼저(부모 종류 · 부모 화면). 서로 가리키는 고리는 싣지 않는다 */
export function designOrder(records) {
  const byKey = new Map(records.map((r) => [r.key, r]));
  const done = new Set();
  const visiting = new Set();
  const order = [];
  const visit = (r) => {
    if (done.has(r.key)) return;
    if (visiting.has(r.key)) throw new Error(`설계 기록 ${r.key}: 서로 가리키는 고리가 있다`);
    visiting.add(r.key);
    for (const ref of refsOf(r.fields ?? {})) if (byKey.has(ref)) visit(byKey.get(ref));
    visiting.delete(r.key);
    done.add(r.key);
    order.push(r);
  };
  records.forEach(visit);
  // 종류끼리 모은다 — 다른 종류를 가리키는 종류가 뒤(부모 종류 먼저). 종류 사이에 고리가 있으면 위의 차례 그대로
  const kinds = [...new Set(order.map((r) => r.kind))];
  const needs = new Map(kinds.map((k) => [k, new Set()]));
  for (const r of order)
    for (const ref of refsOf(r.fields ?? {})) {
      const target = byKey.get(ref)?.kind;
      if (target && target !== r.kind) needs.get(r.kind).add(target);
    }
  const kindOrder = [];
  const placed = new Set();
  while (kindOrder.length < kinds.length) {
    const next = kinds.find((k) => !placed.has(k) && [...needs.get(k)].every((n) => placed.has(n)));
    if (!next) return order;
    placed.add(next);
    kindOrder.push(next);
  }
  return kindOrder.flatMap((k) => order.filter((r) => r.kind === k));
}

/** 가리킴을 기록 ID로 바꾼 값 묶음 */
export function resolveRefs(value, idOf) {
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, idOf));
  if (value && typeof value === 'object') {
    if (typeof value.ref === 'string' && Object.keys(value).length === 1) return idOf(value.ref);
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, idOf)]));
  }
  return value;
}

/** 서버의 기록에서 비교할 값 — 줄의 line_id · 빈 값 · 빈 배열을 빼고, 칸 차례에 묶이지 않게 열쇠를 줄 세운다 */
function comparable(value) {
  if (Array.isArray(value)) return value.map(comparable);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([k, v]) =>
            k !== 'line_id' &&
            v !== null &&
            v !== undefined &&
            v !== '' &&
            !(Array.isArray(v) && v.length === 0),
        )
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, comparable(v)]),
    );
  return value;
}

/**
 * 기록 하나의 건 — 서버에 없으면 만들기, 값이 다르면 고치기(본 버전 = 지금 버전), 같으면 null(건너뜀).
 * 고치기는 줄 열쇠(lineKeys: 배열 → 칸)가 같은 줄의 line_id를 이어 받는다 — 번호를 서버가 매기는 줄은 열쇠가 있어야 다시 실을 수 있다.
 */
export function designItem(record, id, fields, existing, lineKeys = {}) {
  if (!existing)
    return {
      op: '만들기',
      client_key: record.key,
      record_id: id,
      kind: record.kind,
      title: record.title,
      field_values: fields,
    };
  const same =
    existing.title === record.title &&
    JSON.stringify(comparable(existing.field_values)) === JSON.stringify(comparable(fields));
  if (same) return null;
  const kept = { ...fields };
  for (const [array, key] of Object.entries(lineKeys)) {
    const old = new Map(
      (existing.field_values?.[array] ?? []).map((line) => [String(line[key]), line.line_id]),
    );
    if (Array.isArray(kept[array]))
      kept[array] = kept[array].map((line) =>
        old.has(String(line[key])) ? { line_id: old.get(String(line[key])), ...line } : line,
      );
  }
  return {
    op: '고치기',
    client_key: record.key,
    record_id: id,
    base_version: existing.version,
    title: record.title,
    field_values: kept,
  };
}

/** 건들을 요청으로 — 같은 계정 · 같은 종류끼리, 차례를 지키며 한 번에 size건. 멱등 열쇠는 요청 내용의 해시(같은 요청은 같은 결과) */
export function designBatches(items, size = DESIGN_BATCH) {
  const batches = [];
  let current = null;
  for (const item of items) {
    const group = `${item.author}\u0000${item.kind}`;
    if (!current || current.group !== group || current.items.length >= size) {
      current = { group, author: item.author, kind: item.kind, items: [] };
      batches.push(current);
    }
    current.items.push(item.body);
  }
  return batches.map(({ author, kind, items: body }) => {
    const request = { mode: '전부 아니면 없음', items: body };
    const key = createHash('sha256').update(JSON.stringify(request), 'utf8').digest('hex');
    return { author, kind, request, idempotencyKey: `design-${key.slice(0, 48)}` };
  });
}

/** 요구 줄 하나 → 서버의 줄 값 */
export function lineValue(line) {
  return {
    'aci.text': line.text,
    'aci.line_no': line.no,
    'aci.line_kind': line.kind,
    ...(line.release != null ? { 'aci.release': line.release } : {}),
    'aci.moscow': line.moscow,
    'aci.cleanup': line.cleanup ?? '정리됨',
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
    ...(req.class ? { 'req.class': req.class } : {}),
    'req.status': req.status,
    'req.group': areaId,
    'req.order': req.order,
    'rqa.area': req.fields ?? [],
    aci_lines: lines,
  };
}

/**
 * 변경 요청의 바뀌는 것 — 화면의 줄 더하기 · 고치기 · 빼기와 같은 꼴.
 * - set_line: 승인본의 줄 하나의 값(중요도 · 우선순위 · 정리 상태)을 바꾼다 — 줄은 줄 번호로 서버의 줄 ID를 찾는다
 * - add_line: 요구의 줄 하나를 새 줄로 더한다(새 줄 열쇠 + 줄 전체)
 * - remove_line: 승인본의 줄 하나를 뺀다(그 줄 ID + 빈 값)
 */
export function changeOf(cr, existing, req) {
  if (cr.add_line !== undefined) {
    const line = req?.lines.find((l) => l.no === cr.add_line);
    if (!line) throw new Error(`변경 요청 ${cr.key}: 자료에 줄 ${cr.add_line}이 없다`);
    return [{ path: { array: 'aci_lines', client_line_key: 'n1' }, new_value: lineValue(line) }];
  }
  const lineNo = cr.remove_line ?? cr.set_line.line;
  const at = existing.find((l) => l['aci.line_no'] === lineNo);
  if (!at || at.line_id === undefined) {
    throw new Error(`변경 요청 ${cr.key}: 서버의 요구에 줄 ${lineNo}이 없다`);
  }
  if (cr.remove_line !== undefined) {
    return [{ path: { array: 'aci_lines', line_id: at.line_id }, new_value: null }];
  }
  const { line, field, value } = cr.set_line;
  const found = existing.find((l) => l['aci.line_no'] === line);
  if (!found || found.line_id === undefined) {
    throw new Error(`변경 요청 ${cr.key}: 서버의 요구에 줄 ${line}이 없다`);
  }
  return [{ path: { field, array: 'aci_lines', line_id: found.line_id }, new_value: value }];
}

/** 처음 싣는 단계에서 만들 버전 수 — 마지막 버전을 미룬 요구는 하나 덜(재확인을 연 뒤 그 버전으로 갱신한다) */
export function versionsBeforeRecheck(req) {
  return req.defer_last ? req.versions.length - 1 : req.versions.length;
}

/** 이 요구가 이미 끝난 상태인가 — 다시 실을 때 건너뛸지 */
export function requirementDone(req, row) {
  if (!row) return false;
  const want = versionsBeforeRecheck(req);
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
