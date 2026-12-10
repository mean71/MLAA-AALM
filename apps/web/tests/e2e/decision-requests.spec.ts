import { expect, test } from '@playwright/test';
import {
  activateMember,
  addVirtualAuthenticator,
  collectFailures,
  enterRequirements,
  issueMember,
  orgMenuLink,
  shot,
  signupOwnerAndLogin,
} from './helpers';

// 진짜 서버로 도는 줄 — 결정 요청을 올리고 → 승인 권한을 받은 구성원이 일괄 응답으로 답하고 → 그 답으로 결정 기록을 쓰면 「결정됨」이 되고 →
// 다른 물음은 보류로 닫았다가 다시 열고 취소한다. 시험이 대신 답하는 요청은 없다.

const ROLE = process.env.MLAA_E2E_MEMBER_ROLE ?? '조직 관리자';

test('물음을 올리고, 일괄로 답하고, 결정으로 잇고, 닫았다가 다시 연다', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(180_000);
  const tag = String(Date.now());
  await addVirtualAuthenticator(context, page);
  await signupOwnerAndLogin(page, tag);
  const issued = await issueMember(page, tag, ROLE);

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const member = await memberContext.newPage();
  await addVirtualAuthenticator(memberContext, member);
  const failures = collectFailures(member);
  await activateMember(member, issued, { standInForCheck: false });
  await member.getByRole('button', { name: '프로젝트 만들기' }).click();
  await member.getByLabel('프로젝트 이름').fill(`물음 프로젝트 ${tag.slice(-6)}`);
  await member.getByRole('button', { name: '만들기', exact: true }).click();
  await enterRequirements(member);
  const projectId = new URL(member.url()).pathname.split('/')[2]!;

  const post = async (question: string) => {
    await member.getByRole('button', { name: '결정 요청 올리기' }).click();
    const panel = member.getByRole('dialog', { name: '결정 요청 올리기' });
    await panel.getByLabel('물음', { exact: true }).fill(question);
    await panel.getByLabel('분류').selectOption('화면');
    await panel.getByLabel('종류').selectOption('제품 동작');
    await panel.getByLabel('선택지 1 이름').fill('목록에도 둔다');
    await panel.getByLabel('선택지 1 — 고르면 무엇이 바뀌나').fill('목록에서 바로 낸다');
    await panel.getByLabel('선택지 2 이름').fill('문서 보기에만');
    await panel.getByLabel('선택지 2 — 고르면 무엇이 바뀌나').fill('내는 곳이 하나가 된다');
    await panel.getByLabel('추천').selectOption({ label: '2. 문서 보기에만' });
    await panel.getByLabel('근거 1', { exact: true }).fill('화면마다 단추 자리가 달랐다');
    if (question.startsWith('내보내기')) {
      await panel.getByRole('heading', { name: '결정 요청 올리기' }).scrollIntoViewIfNeeded();
      await shot(member, '결정요청-쓰기');
    }
    await panel.getByRole('button', { name: '올리기', exact: true }).click();
    await expect(member.getByText('결정 요청을 올렸습니다')).toBeVisible();
  };

  await test.step('의사결정의 결정 요청 탭에서 물음 둘을 올린다', async () => {
    await member.getByRole('link', { name: '의사결정' }).click();
    await member
      .getByRole('navigation', { name: '의사결정의 탭' })
      .getByRole('link', { name: /^결정 요청/ })
      .click();
    await post('내보내기 단추를 어디에 둘까');
    await post('알림을 메일로도 보낼까');
    await expect(member.getByRole('table', { name: '결정 요청 표' }).getByText('열림')).toHaveCount(
      2,
    );
    await shot(member, '결정요청-목록');
  });

  await test.step('소유자가 구성원에게 이 프로젝트의 승인자 역할을 준다', async () => {
    await orgMenuLink(page, '사용자 관리').click();
    await page
      .getByRole('table', { name: '계정 표' })
      .getByRole('link', { name: issued.memberName })
      .click();
    await page.getByRole('tab', { name: /^역할/ }).click();
    await page.getByRole('button', { name: '역할 주기' }).click();
    const card = page.getByRole('region', { name: '역할 주기' });
    const row = card.getByRole('group', { name: '프로젝트 1' });
    await row.getByLabel('프로젝트', { exact: true }).selectOption({ value: projectId });
    await row.getByRole('checkbox', { name: /^승인자/ }).check();
    await card.getByRole('button', { name: '저장', exact: true }).click();
    await expect(page.getByText('역할을 주었습니다')).toBeVisible();
  });

  await test.step('일괄 응답에서 하나는 답하고 하나는 남긴다', async () => {
    await member.reload();
    await member.getByRole('link', { name: /^일괄 응답/ }).click();
    await expect(member.getByRole('heading', { name: '일괄 응답' })).toBeVisible();
    const first = member.getByRole('group', { name: /내보내기 단추를 어디에 둘까/ });
    await expect(first.getByRole('radio', { name: /^문서 보기에만/ })).toBeChecked();
    await first.getByLabel('덧붙이는 말').fill('내는 곳은 하나로 한다');
    await member
      .getByRole('group', { name: /알림을 메일로도 보낼까/ })
      .getByRole('checkbox', { name: '이번엔 답하지 않음' })
      .check();
    await shot(member, '결정요청-일괄응답');
    await member.getByRole('button', { name: '보내기' }).click();
    await expect(member.getByRole('heading', { name: '보낸 결과' })).toBeVisible();
    await expect(member.getByText('기록됨')).toBeVisible();
    await shot(member, '결정요청-일괄응답-결과');
  });

  await test.step('답한 물음으로 결정 기록을 쓰면 결정됨이 된다', async () => {
    await member.goto(`/projects/${projectId}/decision-requests`);
    await member.getByRole('button', { name: '내보내기 단추를 어디에 둘까' }).click();
    await shot(member, '결정요청-펼침-답함');
    await member.getByRole('button', { name: '이 답으로 결정 기록 쓰기' }).click();
    await member.getByLabel('담당').selectOption({ label: issued.memberName });
    await member.getByLabel('조항 본문').fill('내보내기는 문서 보기에만 둔다');
    await member.getByRole('button', { name: '조항 더하기' }).click();
    await member.getByRole('button', { name: '저장', exact: true }).click();
    await expect(member.getByRole('heading', { name: /^DEC-\d+/ })).toBeVisible();
    await member.goto(`/projects/${projectId}/decision-requests`);
    await expect(
      member.getByRole('table', { name: '결정 요청 표' }).getByText('결정됨'),
    ).toBeVisible();
  });

  await test.step('남긴 물음은 보류했다가 다시 열고 취소한다', async () => {
    const table = member.getByRole('table', { name: '결정 요청 표' });
    await member.getByRole('button', { name: '알림을 메일로도 보낼까' }).click();
    await member.getByLabel('닫는 방식').selectOption('보류');
    await member.getByRole('button', { name: '물음 닫기' }).click();
    await expect(table.getByText('보류', { exact: true })).toBeVisible();
    await member.getByRole('button', { name: '다시 열기' }).click();
    await expect(table.getByText('열림')).toBeVisible();
    await member.getByLabel('닫는 방식').selectOption('취소');
    await member.getByRole('button', { name: '물음 닫기' }).click();
    await expect(table.getByText('취소', { exact: true })).toBeVisible();
    await shot(member, '결정요청-목록-끝');
  });

  await test.step('현황에서 흐름의 수를 본다', async () => {
    await member.goto(`/projects/${projectId}/decisions?tab=overview`);
    await expect(member.getByRole('link', { name: '결정됨 1' })).toBeVisible();
    await shot(member, '결정요청-현황');
  });

  expect(failures.filter((line) => /\/api\/v1\/(projects|records|trace-links)/.test(line))).toEqual(
    [],
  );
  await memberContext.close();
});
