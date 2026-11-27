// 모든 자원에 시연 이름표(프로젝트 · 환경)와 만료 태그를 단다. 이 이름표가 있는 것만 좁은 실행 역할이 고칠 수 있고,
// 발표 뒤 회수도 이 이름표로 자원을 찾는다. 만료 태그가 없는 test 자원은 올라가지 않는다(context.ts가 먼저 막음).
import { Tags } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { EnvContext } from './context';

/** 시연 이름표의 값 — 좁은 실행 역할 · 예산 필터 · 회수 확인이 모두 이 값을 쓴다. */
export const PROJECT_TAG = 'mlaa';

export function applyTags(scope: Construct, ctx: EnvContext): void {
  Tags.of(scope).add('mk1:project', PROJECT_TAG);
  Tags.of(scope).add('mk1:env', ctx.env);
  Tags.of(scope).add('mk1:managed-by', 'cdk');
  if (ctx.expires) Tags.of(scope).add('mk1:expires', ctx.expires);
}
