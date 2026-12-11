import { expect, test, type Page } from '@playwright/test';
import {
  addVirtualAuthenticator,
  collectFailures,
  shot,
  signupOwnerAndLogin,
  enterRequirements,
} from './helpers';

// 진짜 서버로 도는 줄 — 화면과 화면 설계서를 일괄 쓰기(로그인한 계정의 쓰기 길)로 싣고 →
// 메뉴 「설계 › 화면 설계」의 화면 목록에서 찾아 화면 상세 설계를 열고 → 자료에서 그린 화면 그림을 보고 →
// 테마를 바꾸고 → 구성요소 표의 줄로 그림의 번호를 찾고 → 그릴 수 없는 구성요소의 까닭을 보고 →
// 그림 아래 동작 · 검증과 문구 · 상태 · 권한별 차이 표를 읽고 동작의 구성요소로 그림의 번호를 찾는다.
// 같은 일을 마우스 없이 키보드로 끝까지 한 번 더 한다.

async function api(page: Page, method: string, url: string, body?: unknown) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const xsrf = document.cookie
        .split(';')
        .map((part) => part.trim().split('='))
        .find(([name]) => name === 'XSRF-TOKEN');
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        headers['Idempotency-Key'] = crypto.randomUUID();
        headers['X-XSRF-TOKEN'] = xsrf ? decodeURIComponent(xsrf.slice(1).join('=')) : '';
      }
      const response = await fetch('/api/v1' + url, {
        method,
        headers,
        credentials: 'include',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, json: await response.json().catch(() => null) };
    },
    { method, url, body },
  );
}

/** 서버는 화면이 정한 새 기록 ID를 지금 시각의 7판 꼴만 받는다 */
function idV7(seq: number) {
  const time = Date.now().toString(16).padStart(12, '0');
  const tail = crypto.randomUUID().replace(/-/g, '').slice(0, 15);
  const hex = `${time}7${seq.toString(16).padStart(3, '0')}${'89ab'[seq % 4]}${tail}`;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** 사진에 읽기 표 넷이 함께 들어오도록 동작 표의 머리를 화면 위로 올린다 */
async function tablesToTop(page: Page) {
  await page
    .getByRole('heading', { level: 2, name: /^동작 / })
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
}

function batch() {
  const parent = idV7(1);
  const screen = idV7(2);
  const design = idV7(3);
  return {
    ids: { parent, screen, design },
    request: {
      mode: '전부 아니면 없음',
      items: [
        {
          op: '만들기',
          client_key: 'parent',
          record_id: parent,
          kind: '화면',
          title: '설계',
          field_values: { 'scr.ext_no': 'PG-DSN-00', 'scr.page_kind': '틀' },
        },
        {
          op: '만들기',
          client_key: 'screen',
          record_id: screen,
          kind: '화면',
          title: '요구 목록',
          field_values: {
            'scr.ext_no': 'PG-REQ-01',
            'scr.page_kind': '목록',
            'scr.parent': parent,
            'scr.purpose': '요구를 찾아 고른다',
            'scr.done': '찾던 요구가 열려 있다',
          },
        },
        {
          op: '만들기',
          client_key: 'design',
          record_id: design,
          kind: '화면 설계서',
          title: '요구 목록 화면 설계',
          field_values: {
            'sds.screen': screen,
            sci_lines: [
              { 'sci.no': '1', 'sci.name': '머리', 'sci.kind': '영역' },
              {
                'sci.no': '2',
                'sci.name': '요구사항',
                'sci.kind': '표시',
                'sci.parent': '1',
                'sci.ui_type': '화면 제목',
              },
              {
                'sci.no': '3',
                'sci.name': '요구 만들기',
                'sci.kind': '버튼',
                'sci.parent': '1',
                'sci.ui_type': '버튼',
              },
              { 'sci.no': '4', 'sci.name': '목록', 'sci.kind': '영역' },
              {
                'sci.no': '5',
                'sci.name': '요구 표',
                'sci.kind': '표',
                'sci.parent': '4',
                'sci.ui_type': '표(그리드)',
                'sci.columns': '번호\n이름\n상태',
              },
              {
                'sci.no': '6',
                'sci.name': '분류 목차',
                'sci.kind': '입력',
                'sci.parent': '4',
                'sci.ui_type': '체크박스',
                'sci.expr': '아이콘과 글자',
              },
            ],
            scl_lines: [
              { 'scl.area': '1', 'scl.place': '위' },
              { 'scl.area': '4', 'scl.place': '본문', 'scl.width': 12 },
            ],
            sca_lines: [
              {
                'sca.no': '1',
                'sca.item': '3',
                'sca.trigger': '누름',
                'sca.cond': '쓰기 권한이 있을 때',
                'sca.process': '요구 쓰기 화면을 연다',
                'sca.message': '저장했습니다',
                'sca.on_fail': '적던 값을 남긴다',
              },
              { 'sca.no': '2', 'sca.trigger': '열림', 'sca.process': '첫 쪽을 읽는다' },
            ],
            scv_lines: [{ 'scv.no': '1', 'scv.item': '5', 'scv.rule': '한 쪽에 100줄까지' }],
            scs_lines: [
              { 'scs.state': '빈', 'scs.text': '요구가 아직 없습니다', 'scs.next': '요구 만들기' },
              { 'scs.state': '오류', 'scs.text': '불러오지 못했습니다 — 다시 시도' },
            ],
            scp_lines: [
              { 'scp.role': '보기 권한만', 'scp.target': '전부 / 읽기' },
              { 'scp.role': '쓰기 권한', 'scp.target': '요구 만들기', 'scp.allowed': true },
            ],
          },
        },
      ],
    },
  };
}

test('화면 설계를 열어 자료에서 그린 그림을 보고, 번호로 구성요소를 찾고, 그릴 수 없는 까닭을 본다 — 키보드로도', async ({
  page,
  context,
}) => {
  test.setTimeout(150_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  const failures = collectFailures(page);
  await signupOwnerAndLogin(page, tag);
  await page.getByRole('button', { name: '프로젝트 만들기' }).click();
  await page.getByLabel('프로젝트 이름').fill(`화면 설계 ${tag.slice(-6)}`);
  await page.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(page);
  const projectId = new URL(page.url()).pathname.split('/')[2]!;

  const { request, ids } = batch();
  const loaded = await api(page, 'POST', `/projects/${projectId}/records:batch`, request);
  expect(loaded.status, JSON.stringify(loaded.json)).toBeLessThan(300);

  // 메뉴 → 화면 목록 → 화면 상세 설계
  await page.getByRole('link', { name: '화면 설계' }).click();
  await expect(page.getByRole('heading', { name: /^화면 설계/ })).toBeVisible();
  await expect(page.getByText('PG-REQ-01')).toBeVisible();
  await shot(page, 'm12-PG-DSN-11');
  // 종류로 거르면 서버가 그 종류만 돌려준다 — 「틀」은 부모 화면 하나, 설계서 없는 화면만도 그 하나
  await page.getByLabel('종류').selectOption('틀');
  await expect(page.getByRole('link', { name: '요구 목록' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '설계', exact: true })).toBeVisible();
  await page.getByLabel('종류').selectOption('');
  const noDesign = page.getByLabel('화면 설계서 없는 화면만');
  await noDesign.click();
  await expect(noDesign).toBeChecked();
  await expect(page.getByRole('link', { name: '요구 목록' })).toHaveCount(0);
  await noDesign.click();
  await expect(noDesign).not.toBeChecked();
  await page.getByRole('link', { name: '요구 목록' }).click();
  await expect(page).toHaveURL(new RegExp(`/design/screens/${ids.screen}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'PG-REQ-01 요구 목록' })).toBeVisible();

  // 그림 — 대체 글 · 머리의 폭과 줄인 비율 · 그릴 수 없음 수
  const picture = page.getByRole('img', {
    name: /^화면 그림 — PG-REQ-01 요구 목록 · PC \d+px를 \d+%로 줄여 봄/,
  });
  await expect(picture).toBeVisible();
  await expect(picture).toHaveAccessibleName(/그릴 수 없음 1\)$/);
  await expect(page.getByText(/PC \d+px · \d+%로 줄여 봄/)).toBeVisible();
  // 고른 적이 없으면 어두운 테마다 — 밝게 바꿔 밝은 그림부터 본다
  await expect(
    page.getByText(/화면 설계 v1 · 대응표 판 1 · 토큰 판 3 · 어두운 테마/),
  ).toBeVisible();
  await page.getByRole('button', { name: '밝게 바꾸기' }).click();
  await expect(page.getByText(/화면 설계 v1 · 대응표 판 1 · 토큰 판 3 · 밝은 테마/)).toBeVisible();
  // 실제 크기로 보면 대체 글도 실제 크기 — 다시 폭에 맞춤
  await page.getByRole('button', { name: '실제 크기' }).click();
  await expect(page.getByRole('img', { name: /PC \d+px 실제 크기 · / })).toBeVisible();
  await page.getByRole('button', { name: '폭에 맞춤' }).click();
  await expect(picture).toBeVisible();
  await shot(page, 'm12-PG-DSN-12-밝음');

  // 테마를 바꾸면 그림도 같은 토큰으로 다시 칠해지고 근거에 테마가 바뀐다
  await page.getByRole('button', { name: '어둡게 바꾸기' }).click();
  await expect(page.getByText(/토큰 판 3 · 어두운 테마/)).toBeVisible();
  await shot(page, 'm12-PG-DSN-12-어두움');

  // 구성요소 표의 줄 → 그림의 번호
  const row = page.locator('tr[data-row-no="3"]');
  await row.click();
  await expect(row).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-drawing-no="3"]')).toHaveClass(/ring-2/);

  // 그릴 수 없는 까닭 띠 → 표의 그 줄
  await expect(page.getByText(/대응표에 없는 짝: 체크박스 · 아이콘과 글자/)).toBeVisible();
  await page.getByRole('button', { name: '6 분류 목차' }).click();
  await expect(page.locator('tr[data-row-no="6"]')).toBeFocused();

  // 그림 아래 읽기 표 넷 — 동작 · 검증과 문구 · 상태 · 권한별 차이(설계서의 줄, 적지 않은 칸은 그 뜻의 글)
  const actions = page.getByRole('table', { name: '동작 표' });
  await expect(actions.getByRole('row')).toHaveCount(3);
  await expect(actions.getByRole('row').nth(1)).toContainText(
    /3 요구 만들기.*누름.*쓰기 권한이 있을 때.*요구 쓰기 화면을 연다 「저장했습니다」.*적던 값을 남긴다/,
  );
  await expect(actions.getByRole('row').nth(2)).toContainText(
    /화면.*열림.*늘.*첫 쪽을 읽는다.*미정/,
  );
  const validations = page.getByRole('table', { name: '검증과 문구 표' });
  await expect(validations.getByRole('row').nth(1)).toContainText(
    /5 요구 표.*한 쪽에 100줄까지.*적지 않음/,
  );
  const states = page.getByRole('table', { name: '상태 표' });
  await expect(states.getByRole('row')).toHaveCount(5);
  await expect(states.getByRole('row').nth(1)).toContainText(
    /빈.*요구가 아직 없습니다.*요구 만들기/,
  );
  await expect(states.getByRole('row').nth(2)).toContainText(/불러오는 중.*적지 않음/);
  await expect(states.getByRole('row').nth(3)).toContainText(/오류.*다시 시도.*문구에 들어 있음/);
  const roles = page.getByRole('table', { name: '권한별 차이 표' });
  await expect(roles.getByRole('row').nth(1)).toContainText(
    /보기 권한만.*전부 \/ 읽기.*대상에 풀어 적음/,
  );
  await expect(roles.getByRole('row').nth(2)).toContainText(/쓰기 권한.*요구 만들기.*예/);
  // 동작의 구성요소 → 그림의 번호 · 구성요소 표의 그 줄
  await actions.getByRole('button', { name: '3 요구 만들기' }).click();
  await expect(page.locator('tr[data-row-no="3"]')).toBeFocused();
  await expect(page.locator('[data-drawing-no="3"]')).toHaveClass(/ring-2/);
  await tablesToTop(page);
  await shot(page, 'm12-PG-DSN-12-T1-읽기-표-어두움');

  // 키보드만으로 — 목록에서 Tab으로 이름 링크에 가 Enter, 표의 줄에서 Enter · Esc
  await page.getByRole('button', { name: '밝게 바꾸기' }).click();
  await page.goto(`/projects/${projectId}/design/screens`);
  const link = page.getByRole('link', { name: '요구 목록' });
  await expect(link).toBeVisible();
  for (let i = 0; i < 80 && !(await link.evaluate((el) => el === document.activeElement)); i += 1)
    await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'PG-REQ-01 요구 목록' })).toBeVisible();
  const first = page.locator('tr[data-row-no="1"]');
  for (let i = 0; i < 80 && !(await first.evaluate((el) => el === document.activeElement)); i += 1)
    await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('tr[data-row-no="3"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-drawing-no="3"]')).toHaveClass(/ring-2/);
  await expect(page.getByRole('status').filter({ hasText: '구성요소 3' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('tr[data-row-no="3"]')).toHaveAttribute('aria-selected', 'false');
  // 검증 줄의 구성요소 단추까지 Tab으로 가 Enter — 구성요소 표의 그 줄로 돌아간다
  const ruleItem = page
    .getByRole('table', { name: '검증과 문구 표' })
    .getByRole('button', { name: '5 요구 표' });
  for (
    let i = 0;
    i < 80 && !(await ruleItem.evaluate((el) => el === document.activeElement));
    i += 1
  )
    await page.keyboard.press('Tab');
  await expect(ruleItem).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('tr[data-row-no="5"]')).toBeFocused();
  await expect(page.locator('[data-drawing-no="5"]')).toHaveClass(/ring-2/);
  await tablesToTop(page);
  await shot(page, 'm12-PG-DSN-12-T1-읽기-표-밝음');

  // 로그인 전 내 계정 401 · 아직 게시하지 않은 고지 문서 404는 가입 · 로그인 화면이 늘 받는 응답이라 뺀다
  expect(
    failures.filter(
      (line) =>
        !/^401 GET \/api\/v1\/me /.test(line) &&
        !/^404 GET \/api\/v1\/public\/legal-documents /.test(line),
    ),
  ).toEqual([]);
});

/** 옆 패널 하나 — 제목으로 찾는다 */
const panel = (page: Page, name: string) => page.getByRole('complementary', { name });

test('화면을 만들고 구성요소 · 동작 · 검증을 적으면 그림에 보이고, 충돌 · 번호 · 휴지통까지 끝까지 된다', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  const failures = collectFailures(page);
  await signupOwnerAndLogin(page, tag);
  await page.getByRole('button', { name: '프로젝트 만들기' }).click();
  await page.getByLabel('프로젝트 이름').fill(`화면 쓰기 ${tag.slice(-6)}`);
  await page.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(page);
  const projectId = new URL(page.url()).pathname.split('/')[2]!;

  // 화면 만들기 — 빈 채로 누르면 칸마다 까닭
  await page.getByRole('link', { name: '화면 설계' }).click();
  await page.getByRole('button', { name: '화면 만들기' }).click();
  const make = panel(page, '화면 만들기');
  await make.getByRole('button', { name: '만들기' }).click();
  await expect(make.getByText('화면 종류를 골라 주세요')).toBeVisible();
  await make.getByLabel('화면 종류').selectOption('목록');
  await make.getByLabel('화면 번호').fill('PG-ORD-01');
  await make.getByLabel('화면 이름').fill('주문 목록');
  await make.getByLabel('누가').fill('주문 담당');
  await make.getByLabel('하러 오는 일').fill('주문을 찾는다');
  await make.getByLabel('끝나면').fill('찾던 주문이 열려 있다');
  await shot(page, 'm12-쓰기-화면-만들기');
  await make.getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'PG-ORD-01 주문 목록' })).toBeVisible();
  await expect(page.getByText('화면을 만들었습니다')).toBeVisible();
  await expect(page.getByText(/구성요소가 아직 없습니다/).first()).toBeVisible();

  // 구성요소 둘 — 설계서는 첫 저장 때 생긴다
  const addItem = async (name: string, type: string, area?: string) => {
    await page.getByRole('button', { name: '구성요소 더하기' }).click();
    const form = panel(page, '구성요소 더하기');
    await form.getByLabel('이름', { exact: true }).fill(name);
    await form.getByLabel('UI 유형').fill(type);
    await form.getByLabel('영역').selectOption({ label: area ?? '본문' });
    await form.getByRole('button', { name: /^(저장|만들기)$/ }).click();
    await expect(form).toHaveCount(0);
  };
  await addItem('주문 번호', '입력 필드');
  await addItem('찾기', '버튼');
  const items = page.locator('tr[data-row-no]');
  await expect(items).toHaveCount(3);
  await expect(page.locator('tr[data-row-no="3"]')).toContainText('찾기');
  await expect(page.locator('[data-drawing-no="2"]')).toBeVisible();
  await expect(page.locator('[data-drawing-no="3"]')).toBeVisible();

  // 동작 하나
  await page.getByRole('button', { name: '동작 더하기' }).click();
  const act = panel(page, '동작 더하기');
  await act.getByLabel('구성요소').selectOption({ label: '3 찾기' });
  await expect(act.getByLabel('누름')).toBeChecked();
  await act.getByLabel('처리').fill('조건에 맞는 주문을 읽는다');
  await act.getByLabel('실패했을 때').fill('적던 값을 남기고 까닭을 보인다');
  await shot(page, 'm12-쓰기-동작-편집');
  await act.getByRole('button', { name: '저장' }).click();
  await expect(page.getByRole('table', { name: '동작 표' })).toContainText('조건에 맞는 주문');

  // 검증 하나
  await page.getByRole('button', { name: '검증 더하기' }).click();
  const rule = panel(page, '검증 더하기');
  await rule.getByLabel('구성요소').selectOption({ label: '2 주문 번호' });
  await rule.getByLabel('규칙').fill('숫자 10자리');
  await rule.getByLabel('걸렸을 때 문구').fill('주문 번호 10자리를 적어 주세요');
  await shot(page, 'm12-쓰기-검증-편집');
  await rule.getByRole('button', { name: '저장' }).click();
  await expect(page.getByRole('table', { name: '검증과 문구 표' })).toContainText('숫자 10자리');

  // 상태 문구는 표 안에서
  const states = page.getByRole('table', { name: '상태 표' });
  await states.getByRole('button', { name: '상태 빈 편집' }).click();
  await states.getByLabel('빈 — 보일 문구').fill('주문이 아직 없습니다');
  await states.getByRole('button', { name: '저장' }).click();
  await expect(states).toContainText('주문이 아직 없습니다');

  // 저장 충돌 — 패널을 연 사이 다른 저장
  await page.getByRole('button', { name: '구성요소 2 편집' }).click();
  const edit = panel(page, '구성요소 편집');
  await expect(edit.getByLabel('이름', { exact: true })).toHaveValue('주문 번호');
  await shot(page, 'm12-쓰기-구성요소-편집');
  const list = await api(
    page,
    'GET',
    `/projects/${projectId}/records?kind=${encodeURIComponent('화면 설계서')}`,
  );
  const designId = list.json.items[0].id as string;
  const now = (await api(page, 'GET', `/records/${designId}`)).json;
  const values = now.field_values;
  values.sci_lines = values.sci_lines.map((line: Record<string, unknown>) =>
    line['sci.no'] === '2' ? { ...line, 'sci.meaning': '다른 사람이 적은 뜻' } : line,
  );
  const other = await api(page, 'PUT', `/records/${designId}`, {
    base_version: now.version,
    title: now.title,
    field_values: values,
  });
  expect(other.status, JSON.stringify(other.json)).toBeLessThan(300);
  await edit.getByLabel('이름', { exact: true }).fill('주문 번호 찾기');
  await edit.getByRole('button', { name: '저장' }).click();
  await expect(edit.getByRole('table', { name: '달라진 칸' })).toContainText('다른 사람이 적은 뜻');
  await shot(page, 'm12-쓰기-저장-충돌');
  await edit.getByRole('button', { name: /^내 것 다시 적용/ }).click();
  await edit.getByRole('button', { name: '저장' }).click();
  await expect(edit).toHaveCount(0);
  await expect(page.locator('tr[data-row-no="2"]')).toContainText('주문 번호 찾기');

  // 구성요소를 지우면 번호는 다시 쓰지 않는다
  await page.getByRole('button', { name: '구성요소 3 삭제' }).click();
  const confirm = page.getByRole('group', { name: '삭제 확인' });
  await expect(confirm).toContainText('동작 1 · 검증 0');
  await confirm.getByRole('button', { name: '삭제' }).click();
  await expect(page.locator('tr[data-row-no="3"]')).toHaveCount(0);
  await addItem('내보내기', '버튼');
  await expect(page.locator('tr[data-row-no="4"]')).toContainText('내보내기');
  await shot(page, 'm12-쓰기-화면-상세');

  // 화면을 휴지통으로 · 복원
  await page.getByRole('button', { name: '휴지통으로' }).click();
  await page
    .getByRole('group', { name: /휴지통/ })
    .getByRole('button', { name: /휴지통/ })
    .click();
  await expect(page.getByText('휴지통으로 옮겼습니다')).toBeVisible();
  await expect(page.getByRole('link', { name: '주문 목록' })).toHaveCount(0);
  await page.getByRole('button', { name: '휴지통', exact: true }).click();
  await page.getByRole('table', { name: '휴지통의 화면' }).getByRole('button').click();
  await page.getByRole('button', { name: '화면 목록 보기' }).click();
  await expect(page.getByRole('link', { name: '주문 목록' })).toBeVisible();

  // 저장 충돌의 409, 설계서가 아직 없는 화면의 그림 자료 404, 로그인 전 응답 둘은 뺀다
  expect(
    failures.filter(
      (line) =>
        !/^401 GET \/api\/v1\/me /.test(line) &&
        !/^404 GET \/api\/v1\/public\/legal-documents /.test(line) &&
        !/^409 PUT \/api\/v1\/records\//.test(line) &&
        !/^404 GET \/api\/v1\/records\/[^/]+\/drawing-model /.test(line) &&
        !/Failed to load resource.*(401|404|409)/.test(line),
    ),
  ).toEqual([]);
});
