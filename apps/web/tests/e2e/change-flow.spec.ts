import { expect, test } from '@playwright/test';
import type { DocumentView, ImpactPreview } from '../../src/shared/api/generated/types.gen';
import {
  saveRoleWithPasskey,
  grantProjectRole,
  activateMember,
  addVirtualAuthenticator,
  issueMember,
  orgMenuLink,
  shot,
  signupOwnerAndLogin,
  enterRequirements,
} from './helpers';

// 한 조직과 두 업무 계정을 끝까지 재사용한다. 재시도와 응답 대역 없이 시연 순서로 돈다.
// 작성자는 프로젝트 만들기가 든 역할(조직 관리자)로 발급해 프로젝트를 만든다(조직 구성원만으로는 만들지 못한다).
// 승인은 소유자 계정(조직의 루트)이 한다 — 승인자 역할은 발급에 붙이지 않고, 있는 계정에 주는 길은 아직 없다.
// 프로젝트 역할만 받은 계정은 그 프로젝트를 열지만 프로젝트 만들기 단추가 없다.
test('역할을 받은 두 계정이 승인본 변경을 반영하고 문서와 감사를 확인한다', async ({
  page: owner,
  context,
  browser,
}) => {
  test.setTimeout(360_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, owner);
  await signupOwnerAndLogin(owner, tag);
  const writerAccount = await issueMember(owner, `${tag}-w`, '조직 관리자');
  const projectName = `변경 시험 ${tag.slice(-6)}`;

  const writerContext = await browser.newContext();
  const viewerContext = await browser.newContext();
  const writer = await writerContext.newPage();
  const viewer = await viewerContext.newPage();
  // 승인하는 계정 = 소유자 계정의 창
  const approver = owner;
  for (const page of [owner, writer]) {
    page.on('response', async (response) => {
      const url = new URL(response.url());
      if (/^\/api\/v1\/(records|projects|change-requests|audit-logs)(\/|$)/.test(url.pathname)) {
        console.log(
          JSON.stringify({
            method: response.request().method(),
            path: url.pathname + url.search,
            sent: response.request().postDataJSON(),
            status: response.status(),
            received: await response.json().catch(() => null),
          }),
        );
      }
    });
  }
  try {
    await addVirtualAuthenticator(writerContext, writer);
    await activateMember(writer, writerAccount, { standInForCheck: false });

    let projectId = '';
    let recordPath = '';
    let recordId = '';
    let changePath = '';
    // 같은 승인본에서 함께 올린 둘째 요청 — 첫째가 반영되면 낡는다
    let staleChangePath = '';
    const staleTitle = '다른 초대 경로로도 가입한다';
    let areaId = '';
    let childPath = '';
    let childId = '';
    let impact = {} as ImpactPreview;
    const before = '초대를 확인하고 가입한다';
    const after = '유효한 초대를 확인하고 가입한다';

    await test.step('프로젝트와 요구를 만들고 버전 2로 고친다', async () => {
      await writer.getByRole('button', { name: '프로젝트 만들기' }).click();
      await writer.getByLabel('프로젝트 이름').fill(projectName);
      await writer.getByRole('button', { name: '만들기', exact: true }).click();
      await enterRequirements(writer);
      projectId = new URL(writer.url()).pathname.split('/')[2];
      await writer.getByRole('button', { name: '기능 영역 추가' }).click();
      const area = writer.getByRole('complementary', { name: '기능 영역 만들기' });
      await area.getByLabel('이름').fill('회원 관리');
      await area.getByRole('button', { name: '저장' }).click();
      await expect(writer.getByText('기능 영역을 저장했습니다')).toBeVisible();
      await writer.getByRole('button', { name: '요구 만들기', exact: true }).click();
      const create = writer.getByRole('complementary', { name: '요구 만들기' });
      await create.getByLabel('이름').fill('초대로 가입한다');
      const areaSelect = create.getByLabel('기능 영역', { exact: true });
      await expect(areaSelect).not.toHaveValue('');
      areaId = await areaSelect.inputValue();
      await create.getByRole('button', { name: '저장' }).click();
      await expect(writer.getByText('버전 1', { exact: true })).toBeVisible();
      recordPath = new URL(writer.url()).pathname;
      recordId = recordPath.split('/').at(-1)!;
      await writer.getByRole('button', { name: '편집', exact: true }).click();
      const edit = writer.getByRole('complementary', { name: '요구 편집' });
      await edit.getByLabel('이름').fill(before);
      await edit.getByRole('button', { name: '저장' }).click();
      await expect(writer.getByText('버전 2', { exact: true })).toBeVisible();
    });

    await test.step('하위 요구를 만들고 추적 링크 탭에서 상위 요구로 잇는다', async () => {
      await writer.getByRole('link', { name: '요구사항', exact: true }).first().click();
      // 목록이 열린 뒤 누른다 — 상세의 「하위 요구 만들기」와 이름이 겹치지 않게 정확히 고른다
      await expect(writer).toHaveURL(/\/requirements$/);
      await writer.getByRole('button', { name: '요구 만들기', exact: true }).click();
      const create = writer.getByRole('complementary', { name: '요구 만들기' });
      await create.getByLabel('이름').fill('만료된 초대는 거부한다');
      await expect(create.getByLabel('기능 영역', { exact: true })).not.toHaveValue('');
      await create.getByRole('button', { name: '저장' }).click();
      await expect(writer.getByText('버전 1', { exact: true })).toBeVisible();
      childPath = new URL(writer.url()).pathname;
      childId = childPath.split('/').at(-1)!;
      await writer.getByRole('tab', { name: '추적 링크', exact: true }).click();
      const form = writer.getByRole('form', { name: '잇기' });
      await form.getByLabel('관계').selectOption('상위');
      await expect(form.locator(`option[value="${recordId}"]`)).toHaveCount(1);
      await form.getByLabel('이을 요구').selectOption(recordId);
      const linked = writer.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/v1/trace-links',
      );
      await form.getByRole('button', { name: '잇기' }).click();
      const response = await linked;
      console.log(`상위 잇기: ${response.status()} ${await response.text()}`);
      expect(response.status()).toBe(201);
      expect(response.request().postDataJSON()).toEqual(
        expect.objectContaining({ from_id: childId, to_id: recordId, to_ver: 2, kind: '상위' }),
      );
      await expect(writer.getByText('이었습니다')).toBeVisible();
      await expect(
        writer.getByRole('table', { name: '추적 링크 표' }).getByText('상위 요구'),
      ).toBeVisible();
      await shot(writer, '상위-요구-잇기');
      await writer.goto(recordPath);
    });

    await test.step('프로젝트 역할만 받은 계정은 그 프로젝트를 열고, 프로젝트 만들기 단추가 없다', async () => {
      const viewerAccount = await issueMember(owner, `${tag}-v`, '조회자', projectName);
      await shot(owner, '프로젝트-역할-붙여-발급');
      await addVirtualAuthenticator(viewerContext, viewer);
      await activateMember(viewer, viewerAccount, { standInForCheck: false });
      await viewer.goto(recordPath);
      await expect(viewer.getByRole('heading', { name: new RegExp(before) })).toBeVisible();
      // 조회자 — 쓰기 · 승인 · 결재 요청 단추가 없고, 승인 대신 까닭이 보인다
      await expect(viewer.getByText(/승인 권한이 없습니다/)).toBeVisible();
      await expect(viewer.getByRole('button', { name: '승인', exact: true })).toHaveCount(0);
      await expect(viewer.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
      await expect(viewer.getByRole('button', { name: '결재 요청', exact: true })).toHaveCount(0);
      await viewer.getByRole('tab', { name: '추적 링크', exact: true }).click();
      await expect(viewer.getByRole('table', { name: '추적 링크 표' })).toBeVisible();
      await expect(viewer.getByRole('form', { name: '잇기' })).toHaveCount(0);
      await expect(viewer.getByRole('button', { name: /^끊기/ })).toHaveCount(0);
      await viewer.goto('/projects/' + projectId + '/requirements');
      await expect(viewer.getByRole('table', { name: '요구 표' })).toBeVisible();
      await expect(
        viewer.getByRole('button', { name: '요구 만들기', exact: true }),
      ).toHaveAttribute('aria-disabled', 'true');
      await expect(viewer.getByRole('button', { name: '기능 영역 추가' })).toHaveCount(0);
      await expect(viewer.getByRole('button', { name: /^기능 영역 편집/ })).toHaveCount(0);
      await shot(viewer, '조회자-요구-목록');

      // 메뉴에 없는 조직 감사를 주소로 열면 서버가 거부하고 그 시도가 감사에 남는다
      const direct = viewer.waitForResponse(
        (response) => new URL(response.url()).pathname === '/api/v1/audit-logs',
      );
      await viewer.goto('/org/audit');
      expect((await direct).status()).toBe(403);
      await viewer.goto('/projects/' + projectId + '/requirements');
      // 막힘 → 역할 줌 → 새로 고치면 열림 → 열린 채 회수하면 저장이 거부되고 감사에 남는다
      const granted = owner.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/v1/org/role-grants' &&
          response.request().method() === 'POST',
      );
      await grantProjectRole(owner, viewerAccount.memberName, '편집자', projectId);
      const grantId = (await (await granted).json()).id;
      await viewer.reload();
      const create = viewer.getByRole('button', { name: '요구 만들기', exact: true });
      await expect(create).not.toHaveAttribute('aria-disabled', 'true');
      await create.click();
      const writing = viewer.getByRole('complementary', { name: '요구 만들기' });
      await writing.getByLabel('이름').fill('회수 뒤에는 저장되지 않는다');
      await owner
        .locator('[id="role-grant-' + grantId + '"]')
        .getByRole('button', { name: '편집자 회수' })
        .click();
      const confirm = owner
        .getByRole('table', { name: '역할 할당 표' })
        .getByRole('row')
        .filter({
          has: owner.getByText('회수할까요? 다음 판정부터 효력이 없습니다', { exact: true }),
        });
      await saveRoleWithPasskey(
        owner,
        confirm,
        '/api/v1/org/role-grants/' + grantId + '/revoke',
        '회수',
      );
      const refused = viewer.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === `/api/v1/projects/${projectId}/records`,
      );
      await writing.getByRole('button', { name: '저장', exact: true }).click();
      expect((await refused).status()).toBe(403);
      await shot(viewer, '회수-뒤-저장-거부');
      await viewer.goto('/');
      await expect(viewer.getByRole('heading', { name: '프로젝트' })).toBeVisible();
      await expect(viewer.getByRole('button', { name: '프로젝트 만들기' })).toHaveCount(0);
      // 로그인한 채 활성화 주소를 열면 대시보드로 튕기지 않고 「로그아웃하고 계속」을 안내한다
      await approver.goto('/activate');
      await expect(approver.getByRole('heading', { name: '이미 로그인해 있습니다' })).toBeVisible();
      await expect(approver.getByRole('button', { name: '로그아웃하고 계속' })).toBeVisible();
      await approver.getByRole('button', { name: '지금 계정으로 대시보드로' }).click();
      await expect(approver.getByRole('heading', { name: '프로젝트' })).toBeVisible();
      // 없는 주소는 로그인 중이면 앱 틀(왼쪽 메뉴) 안에 보인다
      await approver.goto('/no-such-page');
      await expect(approver.getByRole('heading', { name: '찾는 화면이 없습니다' })).toBeVisible();
      await expect(approver.getByRole('navigation', { name: '왼쪽 메뉴' })).toBeVisible();
      await shot(approver, '없는-주소-앱-틀');
      await approver.goto(recordPath);
      await expect(approver.getByRole('heading', { name: new RegExp(before) })).toBeVisible();
    });

    await test.step('작성자가 결재를 요청하면 새로 고쳐도 「결재 요청됨 · 올린 사람 · 때」가 남는다', async () => {
      await writer.goto(recordPath);
      await writer.getByRole('button', { name: '결재 요청', exact: true }).click();
      await expect(writer.getByText(/결재를 요청했습니다/)).toBeVisible();
      const reread = writer.waitForResponse(
        (response) =>
          new URL(response.url()).pathname ===
            '/api/v1/records/' + recordId + '/approval-requests' &&
          response.request().method() === 'GET',
      );
      await writer.reload();
      expect((await reread).status()).toBe(200);
      await expect(writer.getByText(/^결재 요청됨 · .+\(나\) · /)).toBeVisible();
      await expect(writer.getByRole('button', { name: '결재 요청', exact: true })).toHaveCount(0);
      await shot(writer, '결재-요청됨-새로-고침');
    });

    await test.step('소유자 계정이 버전 2를 패스키로 승인한다', async () => {
      await approver.getByRole('button', { name: '승인', exact: true }).click();
      await expect(approver.getByText('승인했습니다 — 버전 2이 승인본입니다')).toBeVisible();
      await writer.reload();
      await expect(writer.getByRole('button', { name: '편집', exact: true })).toHaveCount(0);
    });

    await test.step('작성자가 변경 요청을 올려도 승인본은 그대로다', async () => {
      await writer.getByRole('button', { name: '변경 요청으로 올리기' }).click();
      const proposal = writer.getByRole('complementary', { name: '변경 요청 올리기' });
      await proposal.getByLabel('이름').fill(after);
      await proposal
        .getByLabel('바꾸려는 이유')
        .fill('만료된 초대는 가입에 쓸 수 없도록 명확히 한다');
      const created = writer.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname.endsWith('/change-requests'),
      );
      await proposal.getByRole('button', { name: '올리기' }).click();
      const response = await created;
      expect(response.status()).toBe(201);
      await expect(writer).toHaveURL(/\/changes\/[^/]+$/);
      changePath = new URL(writer.url()).pathname;
      const compare = writer.getByRole('table', { name: '바뀌는 것 비교' });
      await expect(compare.getByRole('cell', { name: before, exact: true })).toBeVisible();
      await expect(compare.getByRole('cell', { name: after, exact: true })).toBeVisible();
      await writer.goto(recordPath);
      await expect(writer.getByRole('heading', { name: new RegExp(before) })).toBeVisible();
      await expect(writer.getByText('버전 2', { exact: true })).toBeVisible();
      // 같은 승인본에서 둘째 요청 — 첫째가 반영되면 이것은 낡는다
      await writer.getByRole('button', { name: '변경 요청으로 올리기' }).click();
      const second = writer.getByRole('complementary', { name: '변경 요청 올리기' });
      await second.getByLabel('이름').fill(staleTitle);
      await second.getByLabel('바꾸려는 이유').fill('다른 경로의 초대도 받는다');
      await second.getByRole('button', { name: '올리기' }).click();
      await expect(writer).toHaveURL(/\/changes\/[^/]+$/);
      staleChangePath = new URL(writer.url()).pathname;
      expect(staleChangePath).not.toBe(changePath);
      await writer.goto(recordPath);
    });

    await test.step('다른 계정이 목록에서 비교하고 패스키 승인으로 반영한다', async () => {
      const listResponse = approver.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname.endsWith('/change-requests') && response.request().method() === 'GET';
      });
      await approver.getByRole('link', { name: '변경 요청', exact: true }).click();
      const list = await listResponse;
      expect(list.status()).toBe(200);
      const item = (await list.json()).items.find((row: { id: string }) =>
        changePath.endsWith('/' + row.id),
      );
      expect
        .soft(item?.at, '계약의 목록 시각 at이 있어야 상세 링크를 누를 수 있다')
        .toEqual(expect.any(String));
      const previewed = approver.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname.endsWith('/impact-preview'),
      );
      if (item?.at) {
        await approver.locator(`a[href="${changePath}"]`).click();
      } else {
        test.info().annotations.push({
          type: '우회',
          description:
            '서버 목록이 at 대신 change_request_at을 보내 링크가 빈칸이다. 생성된 상세 주소로 이동해 뒤 흐름만 검증한다.',
        });
        await shot(approver, '변경-요청-목록-빈-시각');
        await approver.goto(changePath);
      }
      // 승인 전 영향 범위 — 하위 요구가 상위 요구의 옛 버전을 가리키므로 재확인 1건이 생길 것으로 보인다
      const previewResponse = await previewed;
      expect(previewResponse.status()).toBe(200);
      impact = await previewResponse.json();
      expect(impact.first).toEqual(
        expect.objectContaining({ rows: 1, records: 1, already_open: 0 }),
      );
      expect(impact.items.map((row) => row.record_id)).toEqual([childId]);
      const panel = approver.getByRole('region', { name: '영향과 판단' });
      await expect(panel.getByText('새로 재확인이 붙는 기록').locator('..')).toContainText('1건');
      const impactTable = panel.getByRole('table', { name: '승인하면 생길 재확인' });
      await expect(impactTable.getByRole('status', { name: '불러오는 중…' })).toHaveCount(0);
      await expect(impactTable.getByRole('row')).toHaveCount(2);
      await expect(
        impactTable.getByRole('link', { name: impact.items[0].no, exact: true }),
      ).toHaveAttribute('href', `${childPath}?tab=trace`);
      await shot(approver, '승인-전-영향-범위');
      await expect(approver.getByRole('table', { name: '바뀌는 것 비교' })).toBeVisible();
      const applied = approver.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname.endsWith('/apply'),
      );
      const challenged = approver.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/v1/approval-challenges',
      );
      await approver.getByRole('button', { name: '승인', exact: true }).click();
      const card = approver.getByRole('group', { name: '승인할 것' });
      await expect(card).toContainText(
        /재확인 1건 · 그 뒤 후보 \d+건 · 오[전후] \d{1,2}:\d\d 계산/,
      );
      await card.getByRole('button', { name: '패스키로 승인' }).click();
      const challenge = await challenged;
      expect(challenge.status()).toBe(201);
      expect(challenge.request().postDataJSON()).toEqual(
        expect.objectContaining({
          target_kind: '변경 요청',
          impact_fingerprint: impact.fingerprint,
        }),
      );
      const response = await applied;
      console.log(`변경 반영: ${response.status()} ${await response.text()}`);
      expect(response.status()).toBe(200);
      await expect(approver.getByText('승인했습니다 — 재확인 대상 1건이 생겼습니다')).toBeVisible();
      await shot(approver, '변경-반영');
      // 미리 본 기록 = 승인 뒤 이 요청이 낳은 재확인 대상
      await approver.goto(changePath);
      const born = approver.getByRole('table', { name: '이 요청이 낳은 재확인 대상' });
      await expect(born.getByRole('status', { name: '불러오는 중…' })).toHaveCount(0);
      await expect(born.getByRole('row')).toHaveCount(impact.items.length + 1);
      await expect(
        born.getByRole('link', { name: new RegExp('^' + impact.items[0].no + ' ') }),
      ).toBeVisible();
      await expect(approver.getByRole('region', { name: '영향과 판단' })).toHaveCount(0);
      await writer.reload();
      await expect(writer.getByRole('heading', { name: new RegExp(after) })).toBeVisible();
      await expect(writer.getByText('버전 3', { exact: true })).toBeVisible();
      await writer.getByRole('tab', { name: '이력', exact: true }).click();
      await writer.getByRole('tab', { name: /^버전/ }).click();
      const versionTable = writer.getByRole('table', { name: '버전 이력' });
      await expect(versionTable.getByRole('status', { name: '불러오는 중…' })).toHaveCount(0);
      await expect(versionTable.getByRole('row')).toHaveCount(4);
      await shot(writer, '반영-뒤-버전-이력');
    });

    await test.step('추적 링크 탭을 실제 서버에서 읽는다', async () => {
      const links = writer.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname.endsWith('/trace-links') && url.searchParams.get('direction') === 'out';
      });
      await writer.getByRole('tab', { name: '추적 링크', exact: true }).click();
      const response = await links;
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ to_id: areaId, kind: '관련', to_ver: 1, stale: false }),
        ]),
      );
      await expect(
        writer.getByRole('table', { name: '추적 링크 표' }).getByText(/^RG-\d{4} 회원 관리$/),
      ).toBeVisible();
      // 하위 요구가 이 요구를 상위로 가리킨다
      await expect(
        writer
          .getByRole('table', { name: '이 요구를 가리키는 기록 표' })
          .getByText('하위 요구', { exact: true }),
      ).toBeVisible();
      await shot(writer, '추적-링크-탭');
    });

    await test.step('상위 요구의 새 버전이 승인본이 되면 하위 요구에 재확인 대상이 열려 보인다', async () => {
      // 기능 영역의 초안 고치기는 재확인을 낳지 않는다 — 저장만 확인한다
      await writer.getByRole('link', { name: '요구사항', exact: true }).first().click();
      await writer.getByRole('button', { name: '기능 영역 편집 — 회원 관리' }).click();
      const areaEdit = writer.getByRole('complementary', { name: '기능 영역 편집' });
      await areaEdit.getByLabel(/^약칭/).fill('MB');
      await areaEdit.getByRole('button', { name: '저장' }).click();
      await expect(writer.getByText('기능 영역을 저장했습니다')).toBeVisible();

      const opened = writer.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname === `/api/v1/projects/${projectId}/recheck-targets` &&
          url.searchParams.get('target_id') === childId &&
          !url.searchParams.has('close')
        );
      });
      await writer.goto(childPath);
      const body = await (await opened).json();
      expect(body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ cause_rec_id: recordId, cause_ver: 3, target_id: childId }),
        ]),
      );
      expect(body.items.every((row: { cause_rec_id: string }) => row.cause_rec_id !== areaId)).toBe(
        true,
      );
      await expect(
        writer.getByRole('link', { name: `열린 재확인 ${body.items.length}`, exact: true }),
      ).toBeVisible();

      await writer.getByRole('tab', { name: '추적 링크', exact: true }).click();
      await expect(
        writer.getByRole('table', { name: '추적 링크 표' }).getByText('낡은 버전 참조'),
      ).toBeVisible();

      await writer.getByRole('tab', { name: '이력', exact: true }).click();
      await writer.getByRole('tab', { name: /^재확인/ }).click();
      const rechecks = writer.getByRole('table', { name: '이 기록의 재확인 대상' });
      // 줄 수를 세기 전에 읽는 중 줄이 사라졌는지 본다 — 읽는 중 한 줄이 머리 줄과 합쳐 수가 맞아 보이지 않게
      await expect(rechecks.getByRole('status', { name: '불러오는 중…' })).toHaveCount(0);
      await expect(rechecks.getByRole('row')).toHaveCount(body.items.length + 1);
      await expect(rechecks.getByText(/REQ-\d{4}/).first()).toBeVisible();
      await expect(rechecks.getByText('열림', { exact: true }).first()).toBeVisible();
      // 기록의 이력에서는 읽기만 — 닫는 곳은 변경 관리의 재확인 대상
      await expect(writer.getByRole('button', { name: '닫기', exact: true })).toHaveCount(0);
      await shot(writer, '재확인-대상-열림');
    });

    await test.step('요구사항 추적표에 상위 요구의 옛 버전을 가리키는 하위 요구가 낡은 버전 참조로 보인다', async () => {
      const traced = writer.waitForResponse(
        (response) =>
          decodeURIComponent(new URL(response.url()).pathname) ===
          `/api/v1/projects/${projectId}/documents/요구사항 추적표`,
      );
      await writer.goto(`/projects/${projectId}/documents/requirements`);
      await writer.getByRole('link', { name: '요구사항 추적표로' }).click();
      const response = await traced;
      expect(response.status()).toBe(200);
      const traceDoc = (await response.json()) as DocumentView;
      const summary = traceDoc.summary ?? {};
      expect(summary['낡은 버전 참조']).toBeGreaterThan(0);
      // 설계 기록이 아직 없으니 모든 요구가 받은 설계 없음 — 요구 목록의 같은 이름 단추와 같은 값
      expect(summary['받은 설계 없음']).toBe(summary['요구 수']);
      const gaps = writer.getByRole('region', { name: '미추적 항목' });
      await expect(gaps).toContainText(`낡은 버전 참조 ${summary['낡은 버전 참조']}`);
      const paper = writer.getByRole('article', { name: '요구사항 추적표' });
      // 「이어진 요구」는 양식의 열이 아니라 기본으로 꺼진 더 보일 열 — 비고에는 늘 낡은 버전 참조 수가 실린다
      await expect(paper.getByRole('columnheader', { name: '이어진 요구' })).toHaveCount(0);
      await expect(paper.getByText(/낡은 버전 참조 \d+/).first()).toBeVisible();
      await writer.getByRole('checkbox', { name: '이어진 요구(요구끼리 링크 · 낡음)' }).check();
      const staleRow = paper.getByRole('row').filter({ hasText: /낡음\(지금 v\d+\)/ });
      await expect(staleRow).toHaveCount(1);
      await expect(staleRow).toContainText('상위');
      await shot(writer, '요구사항-추적표');
      // 휴대폰 폭 — 종이 표는 종이 안에서 가로로 굴리고 화면은 넘치지 않는다
      const wide = writer.viewportSize();
      await writer.setViewportSize({ width: 390, height: 844 });
      expect(
        await writer.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
      await shot(writer, '요구사항-추적표-휴대폰');
      if (wide) await writer.setViewportSize(wide);
      // 줄의 요구 번호에서 그 요구(하위 요구)의 상세로 간다
      await staleRow.getByRole('link').first().click();
      await writer.waitForURL((url) => url.pathname === childPath);
    });

    await test.step('하위 요구를 고친 뒤 재확인 대상에서 [갱신함]으로 닫으면 닫은 사람 · 때가 남는다', async () => {
      // 영향받은 기록을 먼저 고친다 — 갱신함은 기대던 버전보다 새 버전을 고른다
      await writer.goto(childPath);
      await writer.getByRole('button', { name: '편집', exact: true }).click();
      const edit = writer.getByRole('complementary', { name: '요구 편집' });
      await edit.getByLabel('이름').fill('만료되거나 쓴 초대는 거부한다');
      await edit.getByRole('button', { name: '저장' }).click();
      await expect(writer.getByText('버전 2', { exact: true })).toBeVisible();

      // 요구 머리의 「열린 재확인 n」 → 이 요구로 거른 재확인 대상
      await writer.getByRole('link', { name: /^열린 재확인 \d+$/ }).click();
      await expect(writer).toHaveURL(`/projects/${projectId}/rechecks?target_id=${childId}`);
      await expect(writer.getByRole('heading', { name: '재확인 대상' })).toBeVisible();
      const table = writer.getByRole('table', { name: '재확인 대상 표' });
      await expect(table.getByRole('status', { name: '불러오는 중…' })).toHaveCount(0);
      const row = table.getByRole('row').filter({ hasText: after });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('예');
      await row.getByRole('button', { name: '펼치기' }).click();
      const form = writer.getByRole('form', { name: '재확인 닫기' });
      // 닫기 단추는 꺼져 있지 않다 — 해결 유형을 고르지 않고 누르면 그 칸 아래에 알린다
      await form.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(form.getByText('해결 유형을 골라 주세요')).toBeVisible();
      await form.getByRole('radio', { name: '갱신함' }).check();
      await form.getByLabel('갱신한 버전').selectOption('2');
      // 닫기 전에 원인 기록의 앞 버전과 바뀐 버전의 차이를 본다
      const compare = writer.getByRole('region', { name: '두 버전 비교' });
      await expect(compare.getByRole('table')).toBeVisible();
      await shot(writer, '재확인-닫기-갱신함');
      const closed = writer.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/v1/recheck-targets/close',
      );
      await form.getByRole('button', { name: '닫기', exact: true }).click();
      const response = await closed;
      console.log(`재확인 닫기: ${response.status()} ${await response.text()}`);
      expect(response.status()).toBe(200);
      expect(response.request().postDataJSON()).toEqual(
        expect.objectContaining({ close: '갱신함', fix_ver: 2 }),
      );
      await expect(writer.getByText('닫았습니다 — 갱신함')).toBeVisible();
      await expect(table.getByRole('row').filter({ hasText: after })).toHaveCount(0);

      // 닫힌 것은 상태를 골랐을 때 보인다 — 해결 유형 · 닫은 사람 · 때
      await writer.getByLabel('상태').selectOption('갱신함');
      const done = table.getByRole('row').filter({ hasText: after });
      await expect(done).toHaveCount(1);
      await expect(done).toContainText('갱신함');
      await expect(done.getByRole('cell').last()).not.toHaveText('');
      await shot(writer, '재확인-닫힘');
      // 「전체」로 거르면 닫힌 것도 함께 보이고, 제목 아래에 상태마다의 수가 있다
      await writer.getByLabel('상태').selectOption('전체');
      await expect(table.getByRole('row').filter({ hasText: after })).toHaveCount(1);
      await expect(writer.getByText(/^열림 \d+ · 갱신함 [1-9]\d* · 영향 없음 \d+/)).toBeVisible();
      await shot(writer, '재확인-전체');

      // 상위 링크는 상위 요구의 지금 버전을 가리키는 새 줄로 옮겨졌다
      const links = writer.waitForResponse((response) => {
        const url = new URL(response.url());
        // 탭은 들어오는 쪽 · 나가는 쪽을 따로 읽는다 — 상위 링크는 나가는 쪽에 있다
        return (
          url.pathname === `/api/v1/records/${childId}/trace-links` &&
          url.searchParams.get('direction') === 'out'
        );
      });
      await writer.goto(childPath + '?tab=trace');
      const body = await (await links).json();
      expect(body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ to_id: recordId, kind: '상위', to_ver: 3, stale: false }),
        ]),
      );
      await writer.goto(recordPath);
    });

    await test.step('요구사항 정의서에 반영된 요구와 원천 버전이 보인다', async () => {
      await writer.getByRole('link', { name: '요구사항', exact: true }).first().click();
      const document = writer.waitForResponse(
        (response) =>
          decodeURIComponent(new URL(response.url()).pathname) ===
          `/api/v1/projects/${projectId}/documents/요구사항 정의서`,
      );
      await writer.getByRole('button', { name: '문서로 보기' }).click();
      const response = await document;
      expect(response.status()).toBe(200);
      const article = writer.getByRole('article', { name: '요구사항 정의서' });
      const body: DocumentView = await response.json();
      const section = body.sections.find((section) =>
        section.rows?.some((row) => row.cells.title === after),
      );
      expect(section).toBeDefined();
      const row = section!.rows!.find((row) => row.cells.title === after)!;
      expect(row.sources?.title).toEqual([
        expect.objectContaining({ record_id: recordId, version: 3, approved: true }),
      ]);
      const table = article.getByRole('table', { name: section!.title, exact: true });
      const requirement = table.getByRole('row').filter({
        has: writer.getByRole('cell', { name: new RegExp('^' + after) }),
      });
      await expect(requirement).toHaveCount(1);
      const title = requirement
        .getByRole('cell')
        .nth(section!.columns!.findIndex((column) => column.key === 'title'));
      // 제목과 원천 목록이 같은 칸에 있으므로 칸 안의 두 내용을 따로 확인한다.
      await expect(title).toContainText(after);
      await expect(title.getByRole('list', { name: '원천 버전' })).toContainText(
        'REQ-0001 · 버전 3 · 승인본',
      );
      const status = requirement
        .getByRole('cell')
        .nth(section!.columns!.findIndex((column) => column.key === 'status'));
      await expect(status).toContainText(row.cells.status);
      expect(row.sources?.status).toEqual([
        expect.objectContaining({
          record_id: recordId,
          version: 3,
          approved: true,
          path: expect.objectContaining({ field: 'req.status' }),
        }),
      ]);
      await shot(writer, '요구사항-정의서');
    });

    await test.step('프로젝트 이력에 그 안 요구의 사건이 모이고, 조직 감사의 거부 사건과 구분해 읽는다', async () => {
      const projectAudit = writer.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname.endsWith('/audit-logs') && url.searchParams.get('project_id') === projectId
        );
      });
      await writer.getByRole('link', { name: '이력 · 감사', exact: true }).click();
      const response = await projectAudit;
      expect(response.status()).toBe(200);
      const history = (await response.json()) as {
        items: { target_id?: string; target_kind?: string }[];
      };
      // 프로젝트 자신과 그 안 요구(승인 · 고침 · 링크)의 사건이 한 목록에
      expect(history.items.some((row) => row.target_kind === '요구')).toBe(true);
      const feed = writer.getByRole('table', { name: '기록 줄' });
      await expect(feed).toBeVisible();
      // 대상은 번호 · 제목으로 — 내부 ID를 내지 않는다
      await expect(feed.getByRole('link', { name: /^REQ-\d{4} / }).first()).toBeVisible();
      await writer.getByRole('tab', { name: '표', exact: true }).click();
      await expect(writer.getByRole('table', { name: '감사 기록 표' })).toBeVisible();
      await shot(writer, '프로젝트-직접-이력');
      const orgAudit = owner.waitForResponse((result) => {
        const url = new URL(result.url());
        return url.pathname.endsWith('/audit-logs') && !url.searchParams.has('target_id');
      });
      await orgMenuLink(owner, '감사 로그').click();
      const organizationResponse = await orgAudit;
      expect(organizationResponse.status()).toBe(200);
      const organization = await organizationResponse.json();
      expect(organization.items.length).toBeGreaterThan(0);
      await expect(owner.getByRole('table', { name: '감사 기록 표' })).toBeVisible();
      await shot(owner, '조직-감사');
      await owner.getByLabel('판정 결과').selectOption('거부');
      await expect(
        owner
          .getByRole('table', { name: '감사 기록 표' })
          .getByRole('cell', { name: '거부' })
          .first(),
      ).toBeVisible();
      await expect(
        owner
          .getByRole('table', { name: '감사 기록 표' })
          .getByRole('row', { name: /활동 기록 보기/ })
          .first(),
      ).toBeVisible();
      await shot(owner, '조직-감사-거부');
    });

    await test.step('낡은 변경 요청의 [다시 올리기]는 바꾸려던 값이 채워진 채 올리기 패널을 연다', async () => {
      await writer.goto(`/projects/${projectId}/changes`);
      await writer.getByLabel('상태', { exact: true }).selectOption('모두');
      // 고른 조건이 화면에 반영된 뒤에 다음 조건을 고른다 — 반영 전에 고르면 앞 조건이 덮인다.
      // 주소는 화면보다 먼저 바뀌므로 고름 칸의 값으로 본다
      const applied = async (label: string, value: string) =>
        await expect(writer.getByLabel(label, { exact: true })).toHaveValue(value);
      await applied('상태', '모두');
      await writer.getByLabel('묶기', { exact: true }).selectOption('status');
      await applied('묶기', 'status');
      await expect(writer.getByRole('button', { name: /반영됨 · \d+건/ })).toBeVisible();
      await writer.getByLabel('반영 종류', { exact: true }).selectOption('승인본 변경');
      await applied('반영 종류', '승인본 변경');
      await expect(writer.getByRole('button', { name: /낡음 · / })).toHaveCount(0);
      // 거른 목록이 다 뜬 뒤에 — 반영된 묶음만 남는다
      await expect(writer.getByRole('button', { name: /반영됨 · \d+건/ })).toBeVisible();
      // 대상 기록 칸은 기록의 번호 · 제목이 뜬 뒤에 본다
      await expect(writer.getByRole('table').getByText('…', { exact: true })).toHaveCount(0);
      await shot(writer, '변경-요청-목록-묶기');
      await writer.getByRole('button', { name: '거르기 풀기' }).click();
      await applied('반영 종류', '');
      await applied('상태', '열림');
      await writer.getByLabel('묶기', { exact: true }).selectOption('');
      await applied('묶기', '');
      await writer.getByLabel('상태', { exact: true }).selectOption('낡음');
      const table = writer.getByRole('table', { name: '변경 요청 표' });
      await expect(table.getByRole('button', { name: '요약 펴기' })).toHaveCount(1);
      await table.getByRole('button', { name: '요약 펴기' }).click();
      await table.getByRole('link', { name: '다시 올리기' }).click();
      await expect(writer).toHaveURL(/[?&]again=/);
      const url = new URL(writer.url());
      expect(url.pathname).toBe(recordPath);
      expect(url.searchParams.get('propose')).toBe('1');
      expect(url.searchParams.get('again')).toBe(staleChangePath.split('/').at(-1));
      const panel = writer.getByRole('complementary', { name: '변경 요청 올리기' });
      await expect(panel.getByLabel('이름')).toHaveValue(staleTitle);
      await expect(panel.getByText(/낡은 변경 요청이 바꾸려던 값을 채웠습니다/)).toBeVisible();
      await shot(writer, '다시-올리기-채워짐');
      await panel.getByRole('button', { name: '취소' }).click();
    });

    await test.step('조건을 연달아 빠르게 바꿔도 고른 것이 모두 남는다', async () => {
      await writer.goto(`/projects/${projectId}/changes`);
      // 기다리지 않고 잇달아 고른다 — 앞 조건이 덮이면 주소에서 빠진다
      await writer.getByLabel('상태', { exact: true }).selectOption('모두');
      await writer.getByLabel('묶기', { exact: true }).selectOption('status');
      await writer.getByLabel('반영 종류', { exact: true }).selectOption('승인본 변경');
      await expect(writer).toHaveURL(
        (url) =>
          url.searchParams.get('status') === '모두' &&
          url.searchParams.get('group') === 'status' &&
          url.searchParams.get('apply') === '승인본 변경',
      );
      await writer.getByRole('button', { name: '거르기 풀기' }).click();
      await writer.getByLabel('묶기', { exact: true }).selectOption('');
      await expect(writer).toHaveURL(
        (url) => !url.searchParams.has('apply') && !url.searchParams.has('group'),
      );
      await expect(writer.getByLabel('반영 종류', { exact: true })).toHaveValue('');
    });

    await test.step('승인 권한이 없어도 활동 기록을 보는 계정은 승인 줄을 펴서 승인한 사람 · 때를 본다', async () => {
      await writer.goto(`/projects/${projectId}/history?target=${recordId}&kind=요구`);
      const feed = writer.getByRole('table', { name: '기록 줄' });
      await expect(feed).toBeVisible();
      // 행위는 세부 권한 사전의 이름 — ID 글자는 보이지 않는다
      await expect(feed.getByText('요구 쓰기', { exact: true }).first()).toBeVisible();
      await expect(feed.getByText(/^P-[A-Z]/)).toHaveCount(0);
      const row = feed
        .getByRole('row')
        .filter({ has: writer.getByText('승인', { exact: true }) })
        .first();
      await row.getByRole('button', { name: '나머지 칸 펴기' }).click();
      const approvals = writer.getByRole('table', { name: '승인 기록 표' }).first();
      await expect(approvals).toBeVisible();
      await expect(approvals.getByRole('columnheader', { name: '승인한 사람' })).toBeVisible();
      await expect(writer.getByText('승인 기록을 볼 수 없습니다')).toHaveCount(0);
      await shot(writer, '승인-기록-감사-보기');
    });

    await test.step('승인된 요구의 수용 기준 줄을 변경 요청으로 더하고 빼며, 비교에는 칸 키 · 줄 ID가 보이지 않는다', async () => {
      const line = '만료된 초대 링크는 다시 쓰지 못한다';
      const proposeLine = async (open: () => Promise<void>) => {
        await writer.goto(recordPath + '?tab=criteria');
        await open();
        await expect(writer).toHaveURL(/\/changes\/[^/]+$/);
        const path = new URL(writer.url()).pathname;
        const compare = writer.getByRole('table', { name: '바뀌는 것 비교' });
        await expect(compare).toBeVisible();
        await expect(compare).not.toContainText(/aci\.|aci_lines|줄 \d/);
        return { path, compare };
      };
      const added = await proposeLine(async () => {
        await writer.getByRole('button', { name: '수용 기준 더하기' }).click();
        await writer.getByLabel('새 수용 기준 줄').fill(line);
        await writer.getByRole('combobox', { name: '우선순위', exact: true }).selectOption('1');
        await writer.getByRole('combobox', { name: '중요도', exact: true }).selectOption('필수');
        await writer.getByLabel(/바꾸려는 이유/).fill('만료된 링크를 수용 기준으로 남긴다');
        await writer.getByRole('button', { name: '변경 요청으로 올리기' }).last().click();
      });
      await expect(
        // 새 줄은 번호 없이 올린다 — 번호는 반영할 때 서버가 매긴다
        added.compare.getByRole('rowheader', {
          name: '새 줄 · 수용 기준 · 번호는 반영할 때 매겨집니다',
        }),
      ).toBeVisible();
      await expect(added.compare).toContainText(line);
      await shot(writer, '줄-더하기-변경-요청');
      const apply = async (path: string) => {
        await approver.goto(path);
        await expect(approver.getByRole('table', { name: '바뀌는 것 비교' })).toBeVisible();
        const applied = approver.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname.endsWith('/apply'),
        );
        await approver.getByRole('button', { name: '승인', exact: true }).click();
        await approver
          .getByRole('group', { name: '승인할 것' })
          .getByRole('button', { name: '패스키로 승인' })
          .click();
        expect((await applied).status()).toBe(200);
      };
      await apply(added.path);
      await writer.goto(recordPath + '?tab=criteria');
      await expect(writer.getByRole('table', { name: '수용 기준' })).toContainText(line);

      // 줄의 우선순위 바꾸기 — 승인본은 그 칸만 바꾸는 변경 요청으로 올라간다
      const released = await proposeLine(async () => {
        await writer.getByRole('button', { name: '수용 기준 1 편집' }).click();
        await writer.getByRole('combobox', { name: '수용 기준 1 우선순위' }).selectOption('3');
        await writer.getByLabel(/바꾸려는 이유/).fill('지을 차례를 다시 정한다');
        await writer.getByRole('button', { name: '변경 요청으로 올리기' }).last().click();
      });
      await expect(released.compare).toContainText('3');
      await shot(writer, '줄-우선순위-변경-요청');
      await apply(released.path);
      await writer.goto(recordPath + '?tab=criteria');
      await expect(
        writer.getByRole('table', { name: '수용 기준' }).getByRole('row', { name: /3 그 뒤/ }),
      ).toHaveCount(1);

      const removed = await proposeLine(async () => {
        await writer.getByRole('button', { name: '수용 기준 1 줄 빼기' }).click();
        const confirm = writer.getByRole('group', { name: '줄 빼기 확인' });
        await confirm.getByLabel(/바꾸려는 이유/).fill('다른 요구로 옮긴다');
        await confirm.getByRole('button', { name: '빼는 변경 요청 올리기' }).click();
      });
      await expect(
        removed.compare.getByRole('rowheader', { name: '수용 기준 1', exact: true }),
      ).toBeVisible();
      await expect(writer.getByText('더함 0 · 뺌 1 · 고침 0')).toBeVisible();
      await shot(writer, '줄-빼기-변경-요청');
      await apply(removed.path);
      await writer.goto(recordPath + '?tab=criteria');
      await expect(writer.getByRole('table', { name: '수용 기준' })).not.toContainText(line);
    });
  } finally {
    await writerContext.close();
    await viewerContext.close();
  }
});
