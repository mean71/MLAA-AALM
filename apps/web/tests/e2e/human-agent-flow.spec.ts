import { test } from '@playwright/test';
import { humanAgentFlow } from './human-agent-flow';

// 진짜 서버로 도는 사람 ↔ 에이전트 한 바퀴 — 차례와 확인은 human-agent-flow.ts. 단계마다 서버 응답 시간을 결과에 남긴다
test('사람이 가입해 작업을 만들고 에이전트를 잇고, 에이전트가 MCP로 일하고 결정 요청을 주고받는다', async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  const result = await humanAgentFlow(context, page, String(Date.now()));
  const table = result.timings.map(
    (row) => `${row.step}\t호출 ${row.calls}\t${Math.round(row.serverMs)}ms`,
  );
  const read = JSON.stringify(result.answered);
  console.log('AI가 읽은 결정 요청', read.slice(0, 1500));
  console.log('AI가 고른 답을 읽을 수 있는가', /decision_answer|choice|utterance/.test(read));
  console.log('다시 붙은 뒤 next_work', JSON.stringify(result.resumed).slice(0, 800));
  console.log('다시 붙은 뒤 work_status', JSON.stringify(result.status).slice(0, 800));
  console.log('버전 이력 표', result.origin.slice(0, 600));
  console.log(['단계별 서버 응답 시간', ...table].join('\n'));
  await test.info().attach('단계별 서버 응답 시간', {
    body: JSON.stringify(result.timings, null, 1),
    contentType: 'application/json',
  });
});
