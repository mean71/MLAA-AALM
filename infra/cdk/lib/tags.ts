// 모든 자원에 환경 태그와 만료 태그를 단다. 만료 태그가 없는 test 자원은 올라가지 않는다(context.ts가 먼저 막음).
import { Tags } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { EnvContext } from './context';

export function applyTags(scope: Construct, ctx: EnvContext): void {
  Tags.of(scope).add('mk1:env', ctx.env);
  Tags.of(scope).add('mk1:managed-by', 'cdk');
  if (ctx.expires) Tags.of(scope).add('mk1:expires', ctx.expires);
}
