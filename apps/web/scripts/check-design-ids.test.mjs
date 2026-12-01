import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { check, compareDesign, extractIds, implId, run } from './check-design-ids.mjs';

const list = () => ({
  version: 1,
  frames: { head: '공개 머리', foot: '공개 바닥' },
  screens: [
    {
      id: 'PG-AUTH-01',
      route: 'PG-AUTH-01',
      items: [
        { id: 'title', name: '로그인', type: '화면 제목', status: '구현' },
        { id: 'hd-logo', name: '서비스 로고', type: '링크', status: '구현', frame: 'head' },
        { id: 'l-recover', name: '복구 신청', type: '링크', status: '서버 없음', why: '연산 없음' },
        { id: 'ft-ask', name: '문의', type: '링크', status: '미룸', why: '칸 없음', frame: 'foot' },
      ],
    },
    {
      id: 'PG-AUTH-01-D1',
      route: 'PG-AUTH-01',
      items: [{ id: 'b-pk', name: '등록', type: '버튼', status: '구현' }],
    },
  ],
});
const front = () => ({
  routes: [{ id: 'PG-AUTH-01' }, { id: 'PG-AUTH-02' }, { id: 'PG-PUB-01' }],
});
const sources = () => [
  {
    file: 'a.tsx',
    text: `<h1 data-design-id="PG-AUTH-01:title" />
const STAGES = { 2: { titleId: 'PG-AUTH-01-D1:b-pk' } };
<a data-design-id="head:hd-logo" />`,
  },
];

test('맞는 입력이면 수를 세고 목록 없는 열린 화면은 실패가 아니다', () => {
  const result = check({ list: list(), front: front(), sources: sources() });
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.counts, {
    items: 5,
    구현: 3,
    '서버 없음': 1,
    미룸: 1,
    unclassified: 0,
  });
  assert.equal(result.implemented, 3);
  assert.deepEqual(result.unlisted, ['PG-AUTH-02', 'PG-PUB-01']);
});

test('「구현」인데 소스에 없는 항목을 잡는다', () => {
  const src = sources();
  src[0].text = src[0].text.replace('PG-AUTH-01:title', 'PG-AUTH-01:b-login');
  const { problems } = check({ list: list(), front: front(), sources: src });
  assert.ok(problems.includes('구현에 없는 「구현」 항목: PG-AUTH-01:title'));
  assert.ok(problems.includes('a.tsx: 목록에 없는 ID PG-AUTH-01:b-login'));
});

test('소스에 달렸지만 목록에 없는 ID와 꼴이 다른 속성 값을 잡는다', () => {
  const src = sources();
  src[0].text += `\n<p data-design-id="foot:ft-terms" />\n<p data-design-id="로그인 제목" />`;
  const { problems } = check({ list: list(), front: front(), sources: src });
  assert.ok(problems.includes('a.tsx: 목록에 없는 ID foot:ft-terms'));
  assert.ok(problems.includes('a.tsx: 꼴이 다른 data-design-id 로그인 제목'));
});

test('판정이 셋 밖이거나 빈 항목, 까닭 없는 「미룸」 · 「서버 없음」을 잡는다', () => {
  const l = list();
  l.screens[0].items[2].why = ' ';
  l.screens[0].items[3].why = undefined;
  l.screens[1].items[0].status = '';
  l.screens[0].items.push({ id: 'x-1', name: '', type: '', status: '나중에' });
  const { problems, counts } = check({ list: l, front: front(), sources: sources() });
  assert.equal(counts.unclassified, 2);
  assert.ok(problems.includes('PG-AUTH-01:l-recover: 「서버 없음」에 까닭이 없음'));
  assert.ok(problems.includes('PG-AUTH-01:ft-ask: 「미룸」에 까닭이 없음'));
  assert.ok(problems.some((p) => p.startsWith('PG-AUTH-01-D1:b-pk: 판정이 없거나')));
  assert.ok(problems.some((p) => p.startsWith('PG-AUTH-01:x-1: 판정이 없거나')));
});

test('열린 화면에 없는 주소 · 겹친 항목 · 없는 틀 · 금지 표기를 잡는다', () => {
  const l = list();
  l.screens[1].route = 'PG-AUTH-09';
  l.screens[0].items.push({ ...l.screens[0].items[0] });
  l.screens[0].items[1].frame = 'side';
  // 금지 표기 본보기 — 저장소 글 검사에 걸리지 않게 이어 붙인다
  l.screens[0].items[2].why = 'A' + 'R-12 참고';
  const { problems } = check({ list: l, front: front(), sources: sources() });
  assert.ok(problems.includes('PG-AUTH-01-D1: 열린 화면에 없는 주소 PG-AUTH-09'));
  assert.ok(problems.includes('겹친 항목: PG-AUTH-01:title'));
  assert.ok(problems.includes('PG-AUTH-01:hd-logo: 없는 틀 side'));
  assert.ok(problems.includes('목록에 금지 표기'));
});

test('ID 뽑기 — 틀 이름은 목록의 틀만, 다른 글자는 무시한다', () => {
  const { ids } = extractIds(
    `'side:sd-line' "head:hd-login" 'PG-AUTH-02-D1:e-code' 'a:b' "PG-AUTH-01:"`,
    ['head'],
  );
  assert.deepEqual([...ids].sort(), ['PG-AUTH-02-D1:e-code', 'head:hd-login']);
  assert.equal(implId({ id: 'PG-X-01' }, { id: 'ft-a', frame: 'foot' }), 'foot:ft-a');
});

test('설계 정본 대조 — 새 항목 · 없어진 항목 · 이름 바뀜을 보이고, 판정은 남긴다', () => {
  const design = {
    항목: [
      { id: 'title', 이름: '로그인하기', 유형: '화면 제목' },
      { id: 'hd-logo', 이름: '서비스 로고', 유형: '링크' },
      { id: 'l-recover', 이름: '복구 신청', 유형: '링크' },
      { id: 'b-new', 이름: '새 단추', 유형: '버튼' },
    ],
  };
  const l = list();
  l.screens = [l.screens[0]];
  const { diffs, next } = compareDesign(l, new Map([['PG-AUTH-01', design]]));
  assert.deepEqual(diffs, [
    'PG-AUTH-01:title: name 「로그인」 → 「로그인하기」',
    'PG-AUTH-01:b-new: 설계에 새로 있음 — 새 단추',
    'PG-AUTH-01:ft-ask: 설계에서 없어짐',
  ]);
  const items = next.screens[0].items;
  assert.equal(items.find((i) => i.id === 'hd-logo').frame, 'head');
  assert.equal(items.find((i) => i.id === 'l-recover').why, '연산 없음');
  assert.equal(items.find((i) => i.id === 'b-new').status, '');
});

test('실행 — 저장소의 목록 · 열린 화면 · 소스가 서로 맞는다', async () => {
  const result = await run();
  assert.equal(result.counts.unclassified, 0);
  assert.ok(result.counts.items > 0);
});

test('실행 — 어긋난 목록이면 멈추고 걸린 것을 보인다', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'design-ids-'));
  try {
    await fs.mkdir(path.join(root, 'design'));
    await fs.mkdir(path.join(root, 'src'));
    await fs.writeFile(path.join(root, 'design/screen-items.json'), JSON.stringify(list()));
    await fs.writeFile(path.join(root, 'design/front.json'), JSON.stringify(front()));
    await fs.writeFile(path.join(root, 'src/a.tsx'), sources()[0].text);
    await fs.writeFile(path.join(root, 'src/a.test.tsx'), `'PG-AUTH-01:zz'`);
    const ok = await run({ root });
    assert.deepEqual(ok.problems, []);
    await fs.writeFile(path.join(root, 'src/b.tsx'), `<i data-design-id="PG-AUTH-01:zz" />`);
    await assert.rejects(run({ root }), /목록에 없는 ID PG-AUTH-01:zz/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
