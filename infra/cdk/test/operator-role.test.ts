// 좁은 실행 역할 템플릿의 보호 장치 — AWS에 닿지 않는다. 권한이 넓어지거나 보호 줄이 빠지면 시험이 실패한다.
import * as fs from 'node:fs';
import * as path from 'node:path';

const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'operator-role.json'), 'utf-8'));
const role = tpl.Resources.OperatorRole.Properties;
const statements: any[] = role.Policies[0].PolicyDocument.Statement;
const asList = (v: unknown): string[] => (Array.isArray(v) ? v : [v]) as string[];

describe('좁은 실행 역할', () => {
  test('허용 줄에 전체 허용(*)이나 서비스 전체(service:*)가 없다', () => {
    for (const s of statements.filter((x) => x.Effect === 'Allow')) {
      for (const a of asList(s.Action)) {
        expect(a).not.toBe('*');
        expect(a).not.toMatch(/^[a-z0-9-]+:\*$/);
      }
    }
  });

  test('쓰기 허용은 정해진 줄에만 있다(변경 가능한 동작 목록 고정)', () => {
    const writes = statements
      .filter((x) => x.Effect === 'Allow')
      .flatMap((s) => asList(s.Action).map((a) => `${s.Sid}:${a}`))
      .filter((x) => /:(sts:AssumeRole|ssm:PutParameter|ssm:SendCommand|s3:PutObject|s3:DeleteObject|cloudfront:CreateInvalidation)$/.test(x))
      .sort();
    expect(writes).toEqual([
      'AssumeCdkBootstrapRoles:sts:AssumeRole',
      'CopyWebBundles:s3:DeleteObject',
      'CopyWebBundles:s3:PutObject',
      'InvalidateCdn:cloudfront:CreateInvalidation',
      'RunDeployDocument:ssm:SendCommand',
      'RunOnTaggedServer:ssm:SendCommand',
      'WriteDeployMarkers:ssm:PutParameter',
    ]);
  });

  test('비밀 · 개인 값 읽기와 범위 밖 일을 명시적으로 막는다', () => {
    const text = JSON.stringify(statements.filter((x) => x.Effect === 'Deny'));
    expect(text).toContain('/secret/*');
    expect(text).toContain('alarm-email');
    expect(text).toContain('mail-allowlist');
    for (const a of ['organizations:*', 'budgets:*', 'route53domains:*', 'iam:CreateAccessKey', 'iam:CreateUser', 'secretsmanager:GetSecretValue']) {
      expect(text).toContain(a);
    }
  });

  test('가정은 SSO 관리자 역할에서만, 만료 시각이 있다', () => {
    const s = role.AssumeRolePolicyDocument.Statement[0];
    expect(JSON.stringify(s.Condition.ArnLike)).toContain('AWSReservedSSO_');
    expect(s.Condition.DateLessThan['aws:CurrentTime']).toEqual({ Ref: 'ExpiresAfter' });
    expect(tpl.Parameters.ExpiresAfter.Default).toMatch(/^2026-12-2\dT/);
  });

  test('환경 이름은 test만 허용한다', () => {
    expect(tpl.Parameters.EnvName.AllowedValues).toEqual(['test']);
  });
});
