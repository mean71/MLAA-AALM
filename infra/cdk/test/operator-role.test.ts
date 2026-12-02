// 좁은 실행 역할 템플릿의 보호 장치 — AWS에 닿지 않는다. 권한이 넓어지거나 보호 줄이 빠지면 시험이 실패한다.
// 한 계정을 다른 용도와 함께 쓰므로, 쓰기는 이름 앞머리나 시연 이름표로 좁혀져 있어야 한다.
import * as fs from 'node:fs';
import * as path from 'node:path';

const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'operator-role.json'), 'utf-8'));
const role = tpl.Resources.OperatorRole.Properties;
const statements: any[] = role.Policies[0].PolicyDocument.Statement;
const asList = (v: unknown): string[] => (Array.isArray(v) ? v : [v]) as string[];
const WRITE = /:(sts:AssumeRole|ssm:PutParameter|ssm:AddTagsToResource|ssm:SendCommand|s3:PutObject|s3:DeleteObject|s3:DeleteBucket|ssm:DeleteParameters?|logs:DeleteLogGroup|cloudfront:CreateInvalidation)$/;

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
      .filter((x) => WRITE.test(x))
      .sort();
    expect(writes).toEqual([
      'AssumeCdkBootstrapRoles:sts:AssumeRole',
      'CleanupOwnBuckets:s3:DeleteBucket',
      'CleanupOwnLogGroups:logs:DeleteLogGroup',
      'CleanupOwnParameters:ssm:DeleteParameter',
      'CleanupOwnParameters:ssm:DeleteParameters',
      'CopyWebBundles:s3:DeleteObject',
      'CopyWebBundles:s3:PutObject',
      'InvalidateCdn:cloudfront:CreateInvalidation',
      'RunDeployDocument:ssm:SendCommand',
      'RunOnTaggedServer:ssm:SendCommand',
      'WriteDeployMarkers:ssm:AddTagsToResource',
      'WriteDeployMarkers:ssm:PutParameter',
    ]);
  });

  test('실행할 수 있는 SSM 문서는 시연 배포 · 서버 첫 준비 둘뿐이다(셸 실행 문서 없음)', () => {
    const docs = JSON.stringify(statements.find((s) => s.Sid === 'RunDeployDocument').Resource);
    expect(docs).toContain('document/mk1-${EnvName}-deploy');
    expect(docs).toContain('document/mk1-${EnvName}-server-prep');
    expect(docs).not.toContain('AWS-RunShellScript');
    expect(asList(statements.find((s) => s.Sid === 'RunDeployDocument').Resource)).toHaveLength(2);
  });

  test('쓰기 줄은 자원을 전체(*)로 열지 않고, 이름 앞머리나 시연 이름표로 좁힌다', () => {
    const writeStatements = statements.filter(
      (s) => s.Effect === 'Allow' && asList(s.Action).some((a) => WRITE.test(`x:${a}`)),
    );
    expect(writeStatements.length).toBeGreaterThan(0);
    for (const s of writeStatements) {
      for (const r of asList(s.Resource)) expect(r).not.toBe('*');
      const text = JSON.stringify(s.Resource) + JSON.stringify(s.Condition ?? {});
      // 이름 앞머리(mk1- · cdk-<구분자>- · /mlaa/ 경로 · 정해진 이름)나 태그 조건 가운데 하나는 있어야 한다
      expect(text).toMatch(/mk1-|cdk-|\/config\/|\/mlaa\/|SsmPrefix|ResourceTag|resourceTag/);
    }
    // 서버·배포대상은 환경 이름표와 프로젝트 이름표를 함께 요구한다
    const tagged = JSON.stringify(statements.filter((s) => ['RunOnTaggedServer', 'InvalidateCdn'].includes(s.Sid)).map((s) => s.Condition));
    expect(tagged).toContain('mk1:env');
    expect(tagged).toContain('mk1:project');
  });

  test('목록 읽기(계정 전체에 닿는 줄)에는 쓰기 동작이 섞여 있지 않다', () => {
    const wide = statements.find((s) => s.Sid === 'ReadListsAccountWide');
    expect(wide.Resource).toBe('*');
    for (const a of asList(wide.Action)) expect(a).toMatch(/:(Describe|Get|List)/);
  });

  test('비밀 · 개인 값 읽기와 범위 밖 일을 명시적으로 막는다', () => {
    const text = JSON.stringify(statements.filter((x) => x.Effect === 'Deny'));
    expect(text).toContain('/secret/*');
    expect(text).toContain('alarm-email');
    expect(text).toContain('mail-allowlist');
    expect(text).toContain('config/origin-verify'); // 앞단 확인 헤더 값 — 서버만 읽는다
    expect(text).toContain('/bootstrap/name'); // 첫 서비스 관리자 이름 · 주소 — 담당이 넣고 서버의 설치 단계만 읽는다
    expect(text).toContain('/bootstrap/email');
    for (const a of ['organizations:*', 'budgets:*', 'ce:*', 'route53domains:*', 'iam:CreateAccessKey', 'iam:CreateUser', 'secretsmanager:GetSecretValue']) {
      expect(text).toContain(a);
    }
  });

  test('가정은 담당의 IAM 사용자 한 명에게서만, 만료 시각이 있다', () => {
    const s = role.AssumeRolePolicyDocument.Statement[0];
    expect(JSON.stringify(s.Principal)).toContain(':user/${OperatorUserName}');
    expect(JSON.stringify(s.Principal)).not.toContain(':root');
    expect(s.Condition.DateLessThan['aws:CurrentTime']).toEqual({ Ref: 'ExpiresAfter' });
    expect(tpl.Parameters.ExpiresAfter.Default).toBe('2027-01-31T00:00:00Z'); // 달마다 다시 정한다 — 바꿀 때 이 줄도 고친다
    expect(tpl.Parameters.OperatorUserName.Default).toBeUndefined(); // 값은 승인 때 신원 조회로 채운다
  });

  test('행위의 서비스 접두는 모두 알려진 IAM 접두다(명령줄 도구 이름 sesv2 · service-quotas 같은 오타는 조용히 권한 없음이 된다)', () => {
    // 이 정책이 쓰는 서비스만. 새 서비스를 더할 때는 IAM 서비스 권한 참조의 접두를 확인하고 여기에 더한다
    const KNOWN = new Set([
      'sts', 'ssm', 'ec2', 'rds', 'servicequotas', 'ses', 'acm', 'cloudwatch', 'logs', 'tag', 'route53', 'iam', 's3',
      'cloudfront', 'cloudformation', 'ecr', 'secretsmanager', 'organizations', 'account', 'billing', 'aws-portal',
      'budgets', 'ce', 'route53domains', 'sso', 'sso-directory', 'identitystore',
    ]);
    const unknown = statements
      .flatMap((s) => asList(s.Action))
      .filter((a) => !KNOWN.has(a.split(':')[0]) || !/^[a-z0-9-]+:[A-Za-z*]+$/.test(a));
    expect(unknown).toEqual([]);
  });

  test('부트스트랩 구분자는 시연 전용이고 계정 기본값이 아니다', () => {
    expect(tpl.Parameters.CdkQualifier.Default).toBe('mk1test');
    expect(JSON.stringify(statements)).not.toContain('hnb659fds');
  });

  test('환경 이름은 test만 허용한다', () => {
    expect(tpl.Parameters.EnvName.AllowedValues).toEqual(['test']);
  });

  test('역할 자신에도 시연 이름표와 만료 태그가 달린다', () => {
    const keys = role.Tags.map((t: any) => t.Key);
    expect(keys).toEqual(expect.arrayContaining(['mk1:env', 'mk1:project', 'mk1:expires']));
  });
});
