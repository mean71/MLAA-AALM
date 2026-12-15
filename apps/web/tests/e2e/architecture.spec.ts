import { expect, test, type Page } from '@playwright/test';
import {
  addVirtualAuthenticator,
  collectFailures,
  shot,
  signupOwnerAndLogin,
  enterRequirements,
} from './helpers';

// 진짜 서버로 도는 줄 — 아키텍처 설계 자료를 실은 뒤(로그인한 계정의 여러 기록 한 처리 — 설계 자료 싣기와 같은 길)
// 아키텍처 정의서를 열고 → 절의 원천인 뷰로 가서 → 상자를 눌러 이웃을 보고 → 드라이버에서 결정 · 요구로 건너가고 →
// 문서 보기로 본다. 키보드만으로 같은 일을 한 번 더 한다. 화면에 쓰기 단추는 없다(읽기만).

/** 새 기록 ID — 서버가 받는 꼴(시각 순 UUID 7판) */
const ID = () => {
  const hex = Date.now().toString(16).padStart(12, '0');
  const random = crypto.randomUUID().replace(/-/g, '');
  const variant = ((parseInt(random.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7${random.slice(13, 16)}-${variant}${random.slice(17, 20)}-${random.slice(20, 32)}`;
};

/** 화면이 쓰는 것과 같은 쓰기 머리(위조 방지 값 · 요청 번호) */
async function writeHeaders(page: Page) {
  const cookies = await page.context().cookies();
  const xsrf = cookies.find((c) => c.name === 'XSRF-TOKEN')?.value ?? '';
  return {
    'Idempotency-Key': ID(),
    'X-XSRF-TOKEN': decodeURIComponent(xsrf),
    'Content-Type': 'application/json',
  };
}

async function post(page: Page, path: string, body: unknown) {
  const response = await page.request.post(path, {
    headers: await writeHeaders(page),
    data: JSON.stringify(body),
  });
  expect(response.status(), path + ' ' + (await response.text())).toBeLessThan(300);
  return response.json();
}

interface Loaded {
  projectId: string;
  decisionId: string;
  requirementId: string;
}

/** 프로젝트를 만들고 아키텍처 자료(요소 · 관계 · 시나리오)와 결정 · 요구를 싣는다 */
async function setup(page: Page, tag: string): Promise<Loaded> {
  await page.getByRole('button', { name: '프로젝트 만들기' }).click();
  await page.getByLabel('프로젝트 이름').fill(`설계 프로젝트 ${tag.slice(-6)}`);
  await page.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(page);
  const projectId = new URL(page.url()).pathname.split('/')[2]!;
  const base = `/api/v1/projects/${projectId}`;
  const e = (id: string, title: string, kind: string, extra: object = {}) => ({
    op: '만들기',
    client_key: id,
    record_id: id,
    kind: '아키텍처 요소',
    title,
    field_values: { 'ael.kind': kind, 'ael.phase': '현행', ...extra },
  });
  const [user, system, mail, web, api, cdn, host, db] = [
    ID(),
    ID(),
    ID(),
    ID(),
    ID(),
    ID(),
    ID(),
    ID(),
  ];
  await post(page, base + '/records:batch', {
    mode: '전부 아니면 없음',
    items: [
      e(user, '사용자 브라우저', '사람'),
      e(system, '업무 시스템', '대상 시스템'),
      e(mail, '메일 발송 서비스', '바깥 시스템'),
      e(web, '화면 앱', '컨테이너', {
        'ael.parent': system,
        'ael.ckind': '웹 앱',
        'ael.tech': 'React',
      }),
      e(api, '서버 앱', '컨테이너', { 'ael.parent': system, 'ael.ckind': '서버 앱' }),
      e(cdn, '화면 배포 앞단', '배포 노드', { 'ael.env': '운영', 'ael.provider': '클라우드' }),
      e(host, '서버', '배포 노드', { 'ael.env': '운영', 'ael.node_kind': '서버' }),
      e(db, '주 DB', '배포 노드', { 'ael.env': '운영', 'ael.node_kind': '관리형 DB' }),
    ],
  });
  const r = (from: string, to: string, what: string, tech: string) => {
    const id = ID();
    return {
      op: '만들기',
      client_key: id,
      record_id: id,
      kind: '아키텍처 관계',
      title: what,
      field_values: {
        'arl.from': from,
        'arl.to': to,
        'arl.kind': '통신',
        'arl.what': what,
        'arl.tech': tech,
      },
    };
  };
  const scenario = ID();
  await post(page, base + '/records:batch', {
    mode: '전부 아니면 없음',
    items: [
      r(user, cdn, '화면 파일', 'HTTPS'),
      r(cdn, host, 'API 요청', 'HTTPS'),
      r(host, db, '기록 읽기 · 쓰기', 'JDBC'),
      r(host, mail, '인증번호 메일', 'SMTP'),
      {
        op: '만들기',
        client_key: scenario,
        record_id: scenario,
        kind: '품질 속성 시나리오',
        title: '목록이 빨리 뜬다',
        field_values: {
          'qas.attr': '성능',
          'qas.sub': '응답 시간',
          'qas.stimulus': '구성원이 요구 목록을 연다',
          'qas.response': '첫 쪽이 보인다',
          'qas.target': '2',
          'qas.unit': '초 안',
          'qas.basis': '실측 전 가설',
          'qas.importance': '상',
          'qas.difficulty': '중',
          'qas.verify': ['시험'],
          'qas.driver': true,
        },
      },
    ],
  });
  const members = await (await page.request.get(base + '/members')).json();
  const member = members.items[0].mem_id;
  const decision = await post(page, base + '/records', {
    kind: '결정',
    title: '서버 하나로 시작한다',
    field_values: { 'dec.date': '2026-12-08', 'dec.owner': member },
  });
  const area = await post(page, base + '/records', {
    kind: '요구사항 문서',
    title: '성능',
    field_values: { 'rg.status': '후보' },
  });
  const requirement = await post(page, base + '/records', {
    kind: '요구',
    title: '목록은 빨리 열린다',
    field_values: {
      'req.class': '비기능',
      'req.status': '후보',
      'req.group': area.id,
      'req.order': 1,
    },
  });
  for (const [from, to] of [
    [decision.id, scenario],
    [requirement.id, scenario],
  ]) {
    await post(page, '/api/v1/trace-links', { from_id: from, to_id: to, to_ver: 1, kind: '관련' });
  }
  return { projectId, decisionId: decision.id, requirementId: requirement.id };
}

/** 이름 없는 단추 · 링크 · 입력 칸과 대체 글 없는 그림의 수 — 짓는 화면마다 0이어야 한다 */
async function unnamed(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const named = (el: Element) => {
      const label = el.getAttribute('aria-label') ?? '';
      const by = el.getAttribute('aria-labelledby');
      const text = (el.textContent ?? '').trim();
      const id = el.getAttribute('id');
      const forLabel = id ? document.querySelector(`label[for="${id}"]`) : null;
      return Boolean(
        label.trim() || by || text || el.closest('label') || forLabel || el.getAttribute('title'),
      );
    };
    document
      .querySelectorAll('main button, main a[href], main input, main select')
      .forEach((el) => {
        if (!named(el)) out.push(el.outerHTML.slice(0, 120));
      });
    document.querySelectorAll('main img').forEach((el) => {
      if (!el.hasAttribute('alt')) out.push(el.outerHTML.slice(0, 120));
    });
    document.querySelectorAll('main figure').forEach((el) => {
      if (!el.querySelector('figcaption')) out.push('대체 글 없는 그림');
    });
    return out;
  });
}

test('아키텍처 정의서를 열어 뷰를 보고, 상자를 눌러 이웃을 찾고, 드라이버에서 결정 · 요구로 건너가고, 문서로 본다', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  // 가입 · 입구의 401 · 404는 이 화면의 실패가 아니다 — 로그인 뒤부터 모은다
  const failures = collectFailures(page);
  const loaded = await setup(page, tag);
  const checked: Record<string, string[]> = {};

  await test.step('메뉴에서 아키텍처 설계를 열면 정의서의 절 열둘이 보인다', async () => {
    await page.getByRole('link', { name: '아키텍처 설계' }).click();
    await expect(page).toHaveURL(/\/architecture$/);
    const toc = page.getByRole('navigation', { name: '정의서 목차 — 절 12개' });
    await expect(toc.getByRole('button')).toHaveCount(13);
    // 본문의 표만 — 넓은 화면은 에이전트 패널(차례 표)이 함께 열려 있다
    await expect(page.locator('#main').getByRole('table')).toContainText('그림 — 맥락 뷰');
    await shot(page, '아키텍처-정의서-개요');
    checked['정의서'] = await unnamed(page);
    await toc.getByRole('button', { name: /3 맥락과 범위/ }).click();
    await expect(page.getByRole('heading', { name: '3 맥락과 범위' })).toBeVisible();
    await expect(page.getByRole('group', { name: /맥락 뷰 그림 — 상자 3 · 선 2/ })).toBeVisible();
    await page.getByRole('link', { name: '원천 기록으로 ›' }).click();
  });

  await test.step('뷰에서 상자를 눌러 이어진 것을 보고, 배포 뷰와 표로 바꿔 본다', async () => {
    await expect(page).toHaveURL(/\/architecture\/views\/context$/);
    await page.getByRole('button', { name: /^업무 시스템 — 대상 시스템/ }).click();
    const side = page.getByRole('complementary', { name: '고른 요소의 이웃' });
    await expect(side).toContainText('사용자 브라우저');
    await expect(side).toContainText('메일 발송 서비스');
    checked['뷰'] = await unnamed(page);
    await page.getByRole('group', { name: '뷰' }).getByRole('button', { name: '배포' }).click();
    await expect(page).toHaveURL(/\/views\/deployment$/);
    await expect(page.getByRole('button', { name: /^서버 — 배포 노드: 서버/ })).toBeVisible();
    await expect(page.locator('#main').getByRole('table').last()).toContainText('JDBC');
    await shot(page, '아키텍처-뷰-배포');
    await page.getByRole('group', { name: '보기' }).getByRole('button', { name: '표' }).click();
    await expect(page.getByRole('heading', { name: /요소 표/ })).toBeVisible();
  });

  await test.step('드라이버에서 시나리오를 골라 다루는 결정 · 이은 요구로 간다', async () => {
    await page.getByRole('link', { name: '드라이버 · 결정 · 위험' }).click();
    await page.getByText('목록이 빨리 뜬다').click();
    const side = page.getByRole('complementary', { name: /목록이 빨리 뜬다/ });
    await expect(side).toContainText('실측 전 가설');
    checked['드라이버'] = await unnamed(page);
    await shot(page, '아키텍처-드라이버');
    await side.getByRole('link', { name: /서버 하나로 시작한다/ }).click();
    await expect(page).toHaveURL(new RegExp('/decisions/' + loaded.decisionId));
    await page.goBack();
    await page.getByText('목록이 빨리 뜬다').click();
    await page
      .getByRole('complementary', { name: /목록이 빨리 뜬다/ })
      .getByRole('link', { name: /목록은 빨리 열린다/ })
      .click();
    await expect(page).toHaveURL(new RegExp('/requirements/' + loaded.requirementId));
  });

  await test.step('문서 탭에서 종이 모양의 아키텍처 정의서를 본다', async () => {
    await page.goto(`/projects/${loaded.projectId}/architecture?tab=document`);
    const paper = page.getByRole('article', { name: '아키텍처 정의서' });
    await expect(paper.getByRole('heading', { name: '7 배포 뷰' })).toBeVisible();
    await expect(paper).toContainText('관리형 DB');
    await expect(paper.getByRole('group', { name: /배포 뷰 그림/ })).toBeVisible();
    checked['문서'] = await unnamed(page);
    await shot(page, '아키텍처-정의서-문서');
  });

  expect(checked).toEqual({ 정의서: [], 뷰: [], 드라이버: [], 문서: [] });
  expect(failures).toEqual([]);
});

test('키보드만으로 정의서의 절을 고르고, 그림의 상자를 옮겨 다니며 고르고 풀고, 드라이버 탭을 바꾼다', async ({
  page,
  context,
}) => {
  test.setTimeout(150_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const { projectId } = await setup(page, tag);

  await page.goto(`/projects/${projectId}/architecture`);
  const toc = page.getByRole('navigation', { name: '정의서 목차 — 절 12개' });
  await toc.getByRole('button', { name: '개요' }).focus();
  for (let i = 0; i < 7; i += 1) await page.keyboard.press('Tab');
  await expect(toc.getByRole('button', { name: /7 배포 뷰/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '7 배포 뷰' })).toBeVisible();

  await page.goto(`/projects/${projectId}/architecture/views/context`);
  const first = page.getByRole('button', { name: /^사용자 브라우저 — 사람/ });
  await first.focus();
  await page.keyboard.press('ArrowDown');
  const system = page.getByRole('button', { name: /^업무 시스템 — 대상 시스템/ });
  await expect(system).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(system).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('status').filter({ hasText: '업무 시스템 고름 — 이웃 2' }),
  ).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(system).toHaveAttribute('aria-pressed', 'false');

  await page.goto(`/projects/${projectId}/architecture/drivers`);
  await page.getByRole('tab', { name: '품질 시나리오' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '유틸리티 트리' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByLabel(/유틸리티 트리 — 품질 속성 1/)).toBeVisible();

  // 그림은 처음 열 때 화면에 맞춤으로 연다 — 좁은 창에서도 모든 상자가 그림 틀 안
  await page.setViewportSize({ width: 1024, height: 800 });
  for (const view of ['context', 'deployment'] as const) {
    await page.goto(`/projects/${projectId}/architecture/views/${view}`);
    const group = page.getByRole('group', { name: /뷰 그림 — 상자/ });
    await expect(group).toBeVisible();
    await expect(page.getByRole('button', { name: '화면에 맞춤' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const frame = (await group.locator('xpath=../..').boundingBox())!;
    for (const box of await page.locator('[data-graph-node]').all()) {
      const b = (await box.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
      expect(b.x).toBeGreaterThanOrEqual(frame.x - 1);
    }
  }
});
