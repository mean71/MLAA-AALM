import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { build, generate, openWay, readFlows, render, whoOpens } from './gen-tour.mjs';

const front = () => ({
  routes: [
    { id: 'PG-AUTH-01', path: '/login', layout: 'auth', access: 'pre-auth' },
    {
      id: 'PG-REQ-01',
      path: '/projects/:projectId/requirements',
      layout: 'project',
      access: ['P-VIEW-CONTENT'],
    },
    { id: 'PG-PUB-01', path: '/about', layout: 'public', access: 'public' },
    { id: 'PG-COM-20', path: '*', layout: null, access: 'public' },
  ],
});
const plan = () => ({
  version: 1,
  screens: [
    { id: 'PG-AUTH-01', title: '로그인', group: '로그인 전' },
    { id: 'PG-REQ-01', title: '요구사항', group: '요구' },
    { id: 'PG-REQ-02', title: '요구사항 정의서', group: '요구' },
    { id: 'PG-PUB-01', title: '서비스 소개', group: '공개 페이지' },
    { id: 'PG-COM-10', title: '왼쪽 메뉴', group: '왼쪽 메뉴', kind: '틀' },
  ],
});
const tour = () => ({
  version: 1,
  excludeSpecs: [{ file: 'frame.spec.ts', why: '배치 검사' }],
  flowNames: {},
  planGroups: [
    { from: '로그인 전', name: '로그인 전' },
    { from: '요구', name: '요구' },
    { from: '공개 페이지', name: '공개 페이지' },
  ],
  features: [
    {
      key: 'account',
      name: '계정',
      headline: '패스키로 로그인',
      body: '패스키로 로그인',
      screens: ['PG-AUTH-01'],
    },
    {
      key: 'document',
      name: '문서',
      headline: '문서를 봅니다',
      body: '문서를 봅니다',
      screens: ['PG-REQ-02'],
    },
    {
      key: 'records',
      name: '기록',
      headline: '버전으로 남습니다',
      body: '버전으로 남습니다',
      screens: ['PG-REQ-01'],
    },
  ],
  screens: {
    'PG-AUTH-01': { feature: 'account', try: ['[패스키로 로그인]'] },
    'PG-REQ-01': { feature: 'records', try: ['[요구 만들기]'], notYet: ['묶기'] },
  },
});
const specs = () => [
  {
    file: 'flow.spec.ts',
    text: "test('요구를 만든다', async () => { await test.step('만든다', async () => {}); await test.step('고친다', async () => {}); });",
  },
  { file: 'frame.spec.ts', text: "test('폭 ' + 1, async () => {});" },
];
const input = () => ({ front: front(), plan: plan(), tour: tour(), specs: specs() });

test('정상 입력 — 열린 화면 · 흐름 · 묶음 · 설계만 된 화면을 계산한다', () => {
  const data = build(input());
  assert.deepEqual(
    data.screens.map((s) => [s.id, s.title, s.open, s.who, s.feature]),
    [
      ['PG-AUTH-01', '로그인', 'direct', 'pre-auth', 'account'],
      ['PG-REQ-01', '요구사항', 'in-project', 'project-role', 'records'],
    ],
  );
  assert.deepEqual(data.flows, [{ title: '요구를 만든다', steps: ['만든다', '고친다'] }]);
  assert.deepEqual(data.features, [
    {
      key: 'account',
      name: '계정',
      headline: '패스키로 로그인',
      body: '패스키로 로그인',
      open: true,
      anchor: 'account',
    },
    {
      key: 'document',
      name: '문서',
      headline: '문서를 봅니다',
      body: '문서를 봅니다',
      open: false,
      anchor: null,
    },
    {
      key: 'records',
      name: '기록',
      headline: '버전으로 남습니다',
      body: '버전으로 남습니다',
      open: true,
      anchor: 'records',
    },
  ]);
  // 공개 화면은 열린 화면 표에는 없지만 설계한 화면에서는 열린 것으로 센다
  assert.equal(data.planned.total, 4);
  assert.equal(data.planned.open, 3);
  assert.deepEqual(data.planned.groups[1], {
    name: '요구',
    total: 2,
    open: 1,
    titles: ['요구사항 정의서'],
  });
});

test('눌러 볼 것이 빠지면 멈춘다', () => {
  const i = input();
  i.tour.screens['PG-REQ-01'].try = [];
  assert.throws(() => build(i), /눌러 볼 것은 1~3줄: PG-REQ-01/);
});

test('열린 화면의 손 칸이 없으면 멈추고, 열린 화면에 없는 손 칸은 낡음으로 멈춘다', () => {
  const i = input();
  delete i.tour.screens['PG-AUTH-01'];
  i.tour.screens['PG-OLD-01'] = { feature: 'account', try: ['옛 화면'] };
  assert.throws(
    () => build(i),
    (error) => {
      assert.match(error.message, /손 칸 없음.*PG-AUTH-01/);
      assert.match(error.message, /낡은 손 칸.*PG-OLD-01/);
      return true;
    },
  );
});

test('틀 부품의 입구 주소는 열린 화면으로 세지 않는다 — 손 칸 · 여는 사람 대응 없이 지나간다', () => {
  const i = input();
  const before = build(input());
  i.front.routes.push({ id: 'PG-COM-10', path: '/menu', layout: 'app', access: ['P-OTHER'] });
  const data = build(i);
  assert.deepEqual(
    data.screens.map((s) => s.id),
    before.screens.map((s) => s.id),
  );
  assert.deepEqual(data.planned, before.planned);
});

test('모르는 접근 값이면 멈춘다', () => {
  assert.equal(whoOpens(['P-OP-INVITE', 'P-OP-SERVICE-CONTROL']), 'service-admin');
  assert.throws(() => whoOpens(['P-OTHER']), /여는 사람을 정할 수 없는/);
  const i = input();
  i.front.routes[1].access = ['P-OTHER'];
  assert.throws(() => build(i), /여는 사람을 정할 수 없는/);
});

test('화면 글에 화면 번호 · 메일 주소 · 여섯 자리 수가 있으면 멈춘다', () => {
  for (const bad of ['PG-REQ-01로 간다', 'a@example.com으로 보낸다', '123456을 넣는다']) {
    const i = input();
    i.tour.screens['PG-AUTH-01'].try = [bad];
    assert.throws(() => build(i), /화면 글 금지 표기/);
  }
});

test('흐름 이름 · 단계 이름이 글자 그대로가 아니면 멈춘다 — 뺄 시험 파일은 읽지 않는다', () => {
  assert.match(readFlows('a.spec.ts', "test('x' + y, () => {});").problems[0], /흐름 이름/);
  assert.match(
    readFlows('a.spec.ts', "test('x', async () => { await test.step(name, () => {}); });")
      .problems[0],
    /단계 이름/,
  );
  const i = input();
  i.tour.excludeSpecs = [];
  assert.throws(() => build(i), /frame\.spec\.ts:1 흐름 이름이 글자 그대로가 아님/);
});

test('기능 묶음은 짧은 이름 · 제목 · 본문이 있어야 하고, 그 글도 금지 표기를 본다', () => {
  const i = input();
  i.tour.features[1].body = '';
  assert.throws(() => build(i), /기능 묶음 body 없음: document/);
  const j = input();
  j.tour.features[1].body = 'PG-REQ-02 화면에서 봅니다';
  assert.throws(() => build(j), /화면 글 금지 표기/);
});

test('틀 부품은 설계한 화면 셈에서 빼고, 묶음 이름 바꿈이 없는 묶음 · 낡은 바꿈은 멈춘다', () => {
  assert.equal(build(input()).planned.total, 4);
  const i = input();
  i.plan.screens.push({ id: 'PG-X-01', title: '찾기 결과', group: '찾기 결과', kind: '목록' });
  assert.throws(() => build(i), /모르는 설계 묶음.*찾기 결과/);
  const j = input();
  j.tour.planGroups.push({ from: '없는 묶음', name: '없음' });
  assert.throws(() => build(j), /낡은 설계 묶음 이름 바꿈.*없는 묶음/);
  const k = input();
  k.tour.planGroups[1].name = '왼쪽 메뉴(LNB — 프로젝트)';
  assert.throws(() => build(k), /화면 글 금지 표기/);
  const m = input();
  m.tour.planGroups[1].name = '로그인 전';
  assert.deepEqual(
    build(m).planned.groups.map((g) => [g.name, g.total]),
    [
      ['로그인 전', 3],
      ['공개 페이지', 1],
    ],
  );
});

test('흐름 보일 이름이 있으면 그것을 보이고, 없는 시험 제목을 가리키면 멈춘다', () => {
  const i = input();
  i.tour.flowNames = { '요구를 만든다': '요구 한 건을 만들고 고친다' };
  assert.equal(build(i).flows[0].title, '요구 한 건을 만들고 고친다');
  const j = input();
  j.tour.flowNames = { '없는 흐름': '이름' };
  assert.throws(() => build(j), /낡은 흐름 보일 이름/);
});

test('라우트 없이 그리는 화면은 열린 셈에 넣고, 주소를 맡은 라우트가 없거나 라우트 줄이 있으면 멈춘다', () => {
  const i = input();
  i.front.routes = i.front.routes.filter((r) => r.id !== 'PG-PUB-01');
  i.tour.withoutRoute = [{ id: 'PG-PUB-01', path: '/login', why: '같은 주소' }];
  assert.equal(build(i).planned.open, 3);
  const j = input();
  j.tour.withoutRoute = [{ id: 'PG-PUB-01', path: '/login', why: '같은 주소' }];
  assert.throws(() => build(j), /라우트 줄이 있는데/);
  const k = input();
  k.front.routes = k.front.routes.filter((r) => r.id !== 'PG-PUB-01');
  k.tour.withoutRoute = [{ id: 'PG-PUB-01', path: '/nowhere', why: '같은 주소' }];
  assert.throws(() => build(k), /주소를 맡은 라우트가 없음/);
});

test('여는 길 세 경우', () => {
  assert.equal(openWay('/org/users'), 'direct');
  assert.equal(openWay('/projects/:projectId/history'), 'in-project');
  assert.equal(openWay('/org/users/:accountId'), 'from-list');
  assert.equal(openWay('/projects/:projectId/requirements/:requirementId'), 'from-list');
});

test('같은 입력을 두 번 내면 같은 글이고, 대조 실행은 어긋나면 멈춘다', async () => {
  assert.equal(await render(build(input())), await render(build(input())));
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'gen-tour-'));
  await fs.mkdir(path.join(root, 'design'));
  await fs.mkdir(path.join(root, 'tests/e2e'), { recursive: true });
  await fs.mkdir(path.join(root, 'src/shared/config'), { recursive: true });
  await fs.writeFile(path.join(root, 'design/front.json'), JSON.stringify(front()));
  await fs.writeFile(path.join(root, 'design/screen-plan.json'), JSON.stringify(plan()));
  await fs.writeFile(path.join(root, 'design/tour.json'), JSON.stringify(tour()));
  for (const s of specs()) await fs.writeFile(path.join(root, 'tests/e2e', s.file), s.text);
  await generate({ root });
  await generate({ root, check: true });
  await fs.appendFile(path.join(root, 'src/shared/config/tour.generated.ts'), '// 손으로 고침\n');
  await assert.rejects(generate({ root, check: true }), /생성물 불일치/);
  await fs.rm(root, { recursive: true, force: true });
});

test('기능 묶음에 손으로 닫힘을 적으면 멈춘다 — 열림은 화면에서만 계산한다', () => {
  const value = input();
  value.tour.features[0].closed = true;
  assert.throws(() => build(value), /closed를 적지 않는다: account/);
});
