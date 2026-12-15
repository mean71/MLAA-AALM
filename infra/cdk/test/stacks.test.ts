// 합성 시험 — AWS에 닿지 않는다. 「뜻하지 않은 자원 0」과 환경 어긋남 막기를 코드로 확인한다.
// 시험 도구(jest 또는 vitest)는 착수 때 고른다. 아래는 둘에 공통인 describe/test/expect만 쓴다.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { EnvContext, EXPIRES_FORM, loadEnvContext, stackName } from '../lib/context';
import { RegistryStack } from '../lib/stacks/registry-stack';
import { applyTags } from '../lib/tags';
import { NetworkStack } from '../lib/stacks/network-stack';
import { DatabaseStack } from '../lib/stacks/database-stack';
import { DnsStack } from '../lib/stacks/dns-stack';
import { ServerStack } from '../lib/stacks/server-stack';
import { WebCertStack } from '../lib/stacks/web-cert-stack';
import { WebStack, WebStackProps } from '../lib/stacks/web-stack';
import { LOG_ALARM_THRESHOLD, MonitoringStack, reminderAt } from '../lib/stacks/monitoring-stack';
import { MailStack, mailEventsConfigSetName } from '../lib/stacks/mail-stack';

const ACCOUNT = '111111111111'; // 시험용 가짜 계정 ID
const testCtx: EnvContext = {
  env: 'test',
  account: ACCOUNT,
  region: 'ap-northeast-2',
  certRegion: 'us-east-1',
  domain: 'mlaa.dev',
  zone: 'test.kr.mlaa.dev',
  host: 'test.kr.mlaa.dev',
  originHost: 'origin.test.kr.mlaa.dev',
  expires: '2027-01-31T00:00:00+09:00',
  sizing: 'demo-min',
  githubRepo: 'owner/repo',
  cloudfrontPrefixListId: 'pl-00000000',
  db: { engineMajor: '18', engineVersion: '18.6', backupRetentionDays: 7, deletionProtection: true, kmsKey: 'aws-managed' },
  logRetentionDays: 7,
  ssmPrefix: '/mlaa/test',
};
const env = { account: ACCOUNT, region: 'ap-northeast-2' };

describe('하위 영역', () => {
  test('호스팅 영역이 정확히 하나, 이름은 환경의 zone', () => {
    const app = new cdk.App();
    const t = Template.fromStack(new DnsStack(app, 'dns', { ctx: testCtx, env, crossRegionReferences: true }));
    t.resourceCountIs('AWS::Route53::HostedZone', 1);
    t.hasResourceProperties('AWS::Route53::HostedZone', { Name: 'test.kr.mlaa.dev.' });
  });
});

describe('네트워크', () => {
  test('어느 보안 그룹에도 0.0.0.0/0 입구가 없다', () => {
    const app = new cdk.App();
    const t = Template.fromStack(new NetworkStack(app, 'net', { ctx: testCtx, env }));
    const groups = t.findResources('AWS::EC2::SecurityGroup');
    for (const g of Object.values(groups)) {
      const ingress = (g as any).Properties.SecurityGroupIngress ?? [];
      for (const rule of ingress) expect(rule.CidrIp).not.toBe('0.0.0.0/0');
    }
    // 접두 목록·보안 그룹 출처 입구는 별도 자원(SecurityGroupIngress)으로 생긴다 — 그쪽도 0.0.0.0/0이 없어야 한다
    for (const r of Object.values(t.findResources('AWS::EC2::SecurityGroupIngress'))) {
      expect((r as any).Properties.CidrIp).toBeUndefined();
    }
    t.resourceCountIs('AWS::EC2::SecurityGroupIngress', 2);
    t.resourceCountIs('AWS::EC2::NatGateway', 0);
  });

  test('보안 그룹과 그 규칙의 설명은 EC2가 받는 글자(영문 · 숫자 · 일부 기호)만 쓴다', () => {
    // 한글 설명은 합성 · 템플릿 검사를 지나고 올릴 때에야 "Invalid rule description"으로 실패한다
    const app = new cdk.App();
    const t = Template.fromStack(new NetworkStack(app, 'net', { ctx: testCtx, env }));
    const allowed = /^[a-zA-Z0-9 ._\-:/()#,@\[\]+=&;{}!$*]{0,255}$/;
    for (const g of Object.values(t.findResources('AWS::EC2::SecurityGroup'))) {
      expect((g as any).Properties.GroupDescription).toMatch(allowed);
    }
    for (const r of Object.values(t.findResources('AWS::EC2::SecurityGroupIngress'))) {
      expect((r as any).Properties.Description).toMatch(allowed);
    }
  });
});

describe('DB', () => {
  test('공개 안 됨 · 암호화 · 단일 AZ · 공개 시범 동안 삭제 보호', () => {
    const app = new cdk.App();
    const net = new NetworkStack(app, 'net', { ctx: testCtx, env });
    const t = Template.fromStack(new DatabaseStack(app, 'db', { ctx: testCtx, env, network: net }));
    t.hasResourceProperties('AWS::RDS::DBInstance', {
      PubliclyAccessible: false,
      StorageEncrypted: true,
      MultiAZ: false,
      DeletionProtection: true,
      BackupRetentionPeriod: 7,
      DBInstanceClass: 'db.t4g.micro',
    });
  });
  test('관리자 비밀번호가 템플릿에 평문으로 없다(동적 참조만)', () => {
    const app = new cdk.App();
    const net = new NetworkStack(app, 'net', { ctx: testCtx, env });
    const t = Template.fromStack(new DatabaseStack(app, 'db', { ctx: testCtx, env, network: net }));
    const json = JSON.stringify(t.toJSON());
    expect(json).toContain('resolve:ssm-secure');
    expect(json).not.toMatch(/MasterUserPassword":"[^{]/);
  });
});

describe('태그', () => {
  test('모든 태그 가능한 자원에 환경·만료 태그', () => {
    const app = new cdk.App();
    const stack = new DnsStack(app, 'dns', { ctx: testCtx, env, crossRegionReferences: true });
    applyTags(app, testCtx);
    Template.fromStack(stack).hasResourceProperties('AWS::Route53::HostedZone', {
      HostedZoneTags: Match.arrayWith([{ Key: 'mk1:env', Value: 'test' }, { Key: 'mk1:expires', Value: '2027-01-31T00:00:00+09:00' }]),
    });
  });
});

describe('한 계정 공유 — 이름과 가져오기', () => {
  test('시연 이름표(프로젝트 · 환경)가 달린다', () => {
    const app = new cdk.App();
    const stack = new DnsStack(app, 'dns', { ctx: testCtx, env, crossRegionReferences: true });
    applyTags(app, testCtx);
    const t = Template.fromStack(stack);
    for (const tag of [{ Key: 'mk1:project', Value: 'mlaa' }, { Key: 'mk1:env', Value: 'test' }]) {
      t.hasResourceProperties('AWS::Route53::HostedZone', { HostedZoneTags: Match.arrayWith([tag]) });
    }
  });

  test('올라가는 스택 이름은 모두 stackName()에서 나와 mk1-test- 로 시작한다(손으로 쓴 이름 없음)', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'bin', 'mlaa-infra.ts'), 'utf-8');
    const calls = src.match(/new \w+Stack\(app, [^,]+,/g) ?? [];
    expect(calls.length).toBe(10);
    for (const c of calls) expect(c).toContain('stackName(ctx,');
    expect(stackName(testCtx, 'dns')).toBe('mk1-test-dns');
  });

  test('이미지 저장소 이름은 시연 앞머리를 가진다', () => {
    const app = new cdk.App();
    const t = Template.fromStack(new RegistryStack(app, 'reg', { ctx: testCtx, env }));
    t.hasResourceProperties('AWS::ECR::Repository', { RepositoryName: 'mk1-test-api' });
  });

  test('GitHub 신원: 환경 파일에 ARN이 없으면 만들고, 있으면 만들지 않고 가져다 쓴다', () => {
    const made = Template.fromStack(new RegistryStack(new cdk.App(), 'reg', { ctx: testCtx, env }));
    expect(Object.keys(made.findResources('AWS::IAM::OIDCProvider')).length + Object.keys(made.findResources('Custom::AWSCDKOpenIdConnectProvider')).length).toBe(1);
    const arn = `arn:aws:iam::${ACCOUNT}:oidc-provider/token.actions.githubusercontent.com`;
    const reused = Template.fromStack(new RegistryStack(new cdk.App(), 'reg', { ctx: { ...testCtx, githubOidcProviderArn: arn }, env }));
    expect(Object.keys(reused.findResources('AWS::IAM::OIDCProvider')).length + Object.keys(reused.findResources('Custom::AWSCDKOpenIdConnectProvider')).length).toBe(0);
    expect(JSON.stringify(reused.toJSON())).toContain(arn);
  });

  test('test 자원은 내릴 수 있는 모양이다 — DB는 삭제 보호(내리기 묶음에서 끔) · 자동 백업 7일은 내릴 때 같이 삭제 · 저장소 · 버킷 비우고 삭제', () => {
    const app = new cdk.App();
    const net = new NetworkStack(app, 'net', { ctx: testCtx, env });
    const db = Template.fromStack(new DatabaseStack(app, 'db', { ctx: testCtx, env, network: net }));
    db.hasResource('AWS::RDS::DBInstance', { DeletionPolicy: 'Delete', Properties: { DeletionProtection: true, DeleteAutomatedBackups: true, BackupRetentionPeriod: 7 } });
    const reg = Template.fromStack(new RegistryStack(new cdk.App(), 'reg', { ctx: testCtx, env }));
    reg.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Delete' });
    reg.hasResource('AWS::ECR::Repository', { DeletionPolicy: 'Delete' });
  });
});

describe('서버', () => {
  const build = () => {
    const app = new cdk.App();
    const net = new NetworkStack(app, 'net', { ctx: testCtx, env });
    const reg = new RegistryStack(app, 'reg', { ctx: testCtx, env });
    const dns = new DnsStack(app, 'dns', { ctx: testCtx, env, crossRegionReferences: true });
    return Template.fromStack(new ServerStack(app, 'server', { ctx: testCtx, env, network: net, registry: reg, dns }));
  };

  test('서버 역할이 읽는 비밀은 앱용 DB 비밀번호와 인증번호 해시 키뿐이다(관리자 · 변경 파일용 비밀번호 없음)', () => {
    const text = JSON.stringify(build().findResources('AWS::IAM::Policy'));
    expect(text).toContain('/mlaa/test/secret/db-app-password');
    expect(text).toContain('/mlaa/test/secret/auth-code-hash-key');
    expect(text).not.toContain('db-master-password');
    expect(text).not.toContain('db-migrator-password');
    expect(text).not.toMatch(/\/secret\/\*/);
  });

  test('서버 역할은 첫 서비스 관리자 이름 · 주소 두 이름만 더 읽는다(bootstrap 경로 전체가 아님)', () => {
    const text = JSON.stringify(build().findResources('AWS::IAM::Policy'));
    expect(text).toContain('/mlaa/test/bootstrap/name');
    expect(text).toContain('/mlaa/test/bootstrap/email');
    expect(text).not.toMatch(/\/bootstrap\/\*/);
  });

  test('배포 문서의 방식은 배포(기본) · 설치 · 다시 보내기 셋뿐이고 같은 배포 스크립트로 넘긴다', () => {
    const docs = build().findResources('AWS::SSM::Document');
    const deploy = Object.values(docs).find((d: any) => d.Properties.Name === 'mk1-test-deploy') as any;
    const mode = deploy.Properties.Content.parameters.Mode;
    expect(mode.default).toBe('deploy');
    expect(mode.allowedValues).toEqual(['deploy', 'bootstrap', 'bootstrap-resend']);
    expect(JSON.stringify(deploy.Properties.Content.mainSteps)).toContain('{{ Mode }}');
    expect(deploy.Properties.Content.parameters.ImageDigest.allowedPattern).toBe('^sha256:[a-f0-9]{64}$');
  });

  test('메일 보내기는 이 환경의 발신 주소로만', () => {
    build().hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({
        Action: ['ses:SendEmail', 'ses:SendRawEmail'],
        Condition: { StringEquals: { 'ses:FromAddress': 'no-reply@test.kr.mlaa.dev' } },
      })]) },
    });
  });

  test('메일 보내기 권한의 자원은 신원과 반송 · 불만 설정 세트 하나뿐이다', () => {
    build().hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({
        Action: ['ses:SendEmail', 'ses:SendRawEmail'],
        Resource: [
          `arn:aws:ses:ap-northeast-2:${ACCOUNT}:identity/*`,
          `arn:aws:ses:ap-northeast-2:${ACCOUNT}:configuration-set/mk1-test-mail-events`,
        ],
      })]) },
    });
  });

  test('SSM 문서는 배포 · 서버 첫 준비 둘이고 이름은 시연 앞머리다', () => {
    const t = build();
    t.resourceCountIs('AWS::SSM::Document', 2);
    t.hasResourceProperties('AWS::SSM::Document', { Name: 'mk1-test-deploy' });
    t.hasResourceProperties('AWS::SSM::Document', { Name: 'mk1-test-server-prep' });
    expect(JSON.stringify(t.findResources('AWS::SSM::Document'))).toContain('server-prep.sh test test.kr.mlaa.dev');
  });
});

describe('메일 — 반송 · 불만', () => {
  const build = () => {
    const app = new cdk.App();
    const dns = new DnsStack(app, 'dns', { ctx: testCtx, env, crossRegionReferences: true });
    return Template.fromStack(new MailStack(app, 'mail', { ctx: testCtx, env, crossRegionReferences: true, dns }));
  };

  test('설정 세트 하나가 반송 · 불만만 알림 주제로 보낸다', () => {
    const t = build();
    t.resourceCountIs('AWS::SES::ConfigurationSet', 1);
    t.hasResourceProperties('AWS::SES::ConfigurationSet', { Name: 'mk1-test-mail-events' });
    t.resourceCountIs('AWS::SES::ConfigurationSetEventDestination', 1);
    const dest = Object.values(t.findResources('AWS::SES::ConfigurationSetEventDestination'))[0] as any;
    expect([...dest.Properties.EventDestination.MatchingEventTypes].sort()).toEqual(['bounce', 'complaint']);
    expect(dest.Properties.EventDestination.Enabled).toBe(true);
    expect(dest.Properties.EventDestination.SnsDestination.TopicARN).toBeDefined();
    expect(mailEventsConfigSetName(testCtx)).toBe('mk1-test-mail-events');
  });

  test('주제에는 이 계정 · 이 설정 세트의 메일 서비스만 발행할 수 있다', () => {
    const text = JSON.stringify(build().findResources('AWS::SNS::TopicPolicy'));
    expect(text).toContain('ses.amazonaws.com');
    expect(text).toContain('sns:Publish');
    expect(text).toContain('AWS:SourceAccount');
    expect(text).toContain('AWS:SourceArn');
    expect(text).toMatch(/configuration-set\/",\{"Ref":"MailEventsConfigSet/); // 이 스택의 설정 세트 하나
  });

  test('구독은 메일 하나이고 주소는 템플릿에 없이 SSM config/alarm-email에서 풀린다', () => {
    const t = build();
    t.resourceCountIs('AWS::SNS::Subscription', 1);
    t.hasResourceProperties('AWS::SNS::Subscription', { Protocol: 'email' });
    const json = t.toJSON();
    const params = Object.values(json.Parameters ?? {}) as any[];
    expect(params.some((p) => p.Type === 'AWS::SSM::Parameter::Value<String>' && p.Default === '/mlaa/test/config/alarm-email')).toBe(true);
    expect(JSON.stringify(json)).not.toMatch(/"Endpoint":"[^"]*@/);
  });
});

describe('저장소의 test 환경 값 — 계속 운영', () => {
  const real = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'config', 'env.test.json'), 'utf-8'));
  const role = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'operator-role.json'), 'utf-8'));

  test('DB 삭제 보호가 켜져 있다', () => {
    expect(real['mk1:db.deletionProtection']).toBe(true);
  });
  test('만료 이름표는 서울 시각 꼴이고 실행 역할 만료보다 늦지 않다(역할이 먼저 끝나면 회수할 수 없다)', () => {
    expect(real['mk1:expires']).toMatch(EXPIRES_FORM);
    expect(Date.parse(real['mk1:expires'])).toBeLessThanOrEqual(Date.parse(role.Parameters.ExpiresAfter.Default));
  });
  test('만료 하루 전 알림은 그 값에서 저절로 옮겨진다', () => {
    expect(reminderAt(real['mk1:expires'])).toBe('at(2027-01-30T09:00:00)');
  });
});

describe('감시 — 로그에서 세는 알람', () => {
  const build = () => {
    const app = new cdk.App();
    const net = new NetworkStack(app, 'net', { ctx: testCtx, env });
    const reg = new RegistryStack(app, 'reg', { ctx: testCtx, env });
    const dns = new DnsStack(app, 'dns', { ctx: testCtx, env, crossRegionReferences: true });
    const server = new ServerStack(app, 'server', { ctx: testCtx, env, network: net, registry: reg, dns });
    return Template.fromStack(new MonitoringStack(app, 'monitoring', { ctx: testCtx, env, server }));
  };

  test('지표 거르기는 둘 — 5xx 응답과 ERROR 줄, 서버 로그의 정해진 칸으로 센다', () => {
    const t = build();
    t.resourceCountIs('AWS::Logs::MetricFilter', 2);
    const filters = Object.values(t.findResources('AWS::Logs::MetricFilter')) as any[];
    expect(filters.map((f) => f.Properties.FilterPattern).sort()).toEqual(['{ $.http.status >= 500 }', '{ $.log.level = "ERROR" }']);
    for (const f of filters) {
      expect(f.Properties.MetricTransformations).toHaveLength(1);
      expect(f.Properties.MetricTransformations[0].MetricNamespace).toBe('mk1/test/api');
      expect(f.Properties.MetricTransformations[0].MetricValue).toBe('1');
    }
  });

  test('알람은 셋 — 서버 상태 하나에 로그 알람 둘, 모두 같은 알림 주제 하나로 간다', () => {
    const t = build();
    t.resourceCountIs('AWS::CloudWatch::Alarm', 3);
    t.resourceCountIs('AWS::SNS::Topic', 1);
    const alarms = Object.values(t.findResources('AWS::CloudWatch::Alarm')) as any[];
    const fromLogs = alarms.filter((a) => a.Properties.Namespace === 'mk1/test/api');
    expect(fromLogs.map((a) => a.Properties.MetricName).sort()).toEqual(['ErrorLineCount', 'Http5xxCount']);
    for (const a of fromLogs) {
      expect(a.Properties.Threshold).toBe(LOG_ALARM_THRESHOLD);
      expect(a.Properties.Period).toBe(300);
      expect(a.Properties.Statistic).toBe('Sum');
      expect(a.Properties.TreatMissingData).toBe('notBreaching'); // 조용한 시간에 울리지 않는다
    }
    const targets = new Set(alarms.map((a) => JSON.stringify(a.Properties.AlarmActions)));
    expect(targets.size).toBe(1);
  });

  test('감시 묶음의 자원은 정해진 것뿐이다 — 로그 알람이 권한(IAM)을 더하지 않는다', () => {
    const counts: Record<string, number> = {};
    for (const r of Object.values(build().toJSON().Resources) as any[]) counts[r.Type] = (counts[r.Type] ?? 0) + 1;
    expect(counts).toEqual({
      'AWS::Logs::LogGroup': 1,
      'AWS::Logs::MetricFilter': 2,
      'AWS::SNS::Topic': 1,
      'AWS::SNS::Subscription': 1,
      'AWS::CloudWatch::Alarm': 3,
      'AWS::IAM::Role': 1, // 만료 알림을 보내는 역할 하나(전부터 있음)
      'AWS::IAM::Policy': 1,
      'AWS::Scheduler::Schedule': 1,
    });
  });
});

describe('만료 알림', () => {
  test('만료 하루 전 오전 9시(서울)', () => {
    expect(reminderAt('2026-12-20T00:00:00+09:00')).toBe('at(2026-12-19T09:00:00)');
  });
});

describe('환경 맥락 검사', () => {
  function writeConfig(env: Record<string, unknown>, accounts: Record<string, unknown>): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk1-ctx-'));
    fs.writeFileSync(path.join(dir, 'env.test.json'), JSON.stringify(env));
    fs.writeFileSync(path.join(dir, 'env.prod.json'), JSON.stringify(env));
    fs.writeFileSync(path.join(dir, 'account-map.json'), JSON.stringify(accounts));
    return dir;
  }
  const good = {
    'mk1:env': 'test', 'mk1:region': 'ap-northeast-2', 'mk1:certRegion': 'us-east-1', 'mk1:domain': 'mlaa.dev',
    'mk1:zone': 'test.kr.mlaa.dev', 'mk1:host': 'test.kr.mlaa.dev', 'mk1:expires': '2026-12-20T00:00:00+09:00',
    'mk1:sizing': 'demo-min', 'mk1:githubRepo': 'owner/repo', 'mk1:cloudfrontPrefixListId': 'pl-00000000',
    'mk1:db.engineMajor': '18', 'mk1:db.engineVersion': '18.6', 'mk1:db.backupRetentionDays': 7,
    'mk1:db.deletionProtection': false, 'mk1:db.kmsKey': 'aws-managed', 'mk1:logRetentionDays': 7, 'mk1:ssmPrefix': '/mlaa/test',
  };
  const appFor = (envName: string) => new cdk.App({ context: { 'mk1:env': envName } });

  test('모두 맞으면 읽힌다', () => {
    const dir = writeConfig(good, { test: ACCOUNT, prod: null });
    expect(loadEnvContext(appFor('test'), { configDir: dir, callerAccount: ACCOUNT }).host).toBe('test.kr.mlaa.dev');
  });
  test('계정 ID가 비었으면 멈춘다', () => {
    const dir = writeConfig(good, { test: null, prod: null });
    expect(() => loadEnvContext(appFor('test'), { configDir: dir, synthOnly: true })).toThrow(/계정 ID가 비어/);
  });
  test('자격의 계정이 다르면 멈춘다', () => {
    const dir = writeConfig(good, { test: ACCOUNT, prod: null });
    expect(() => loadEnvContext(appFor('test'), { configDir: dir, callerAccount: '222222222222' })).toThrow(/계정\(222222222222\)이/);
  });
  test('test에 만료가 없으면 멈춘다', () => {
    const dir = writeConfig({ ...good, 'mk1:expires': null }, { test: ACCOUNT, prod: null });
    expect(() => loadEnvContext(appFor('test'), { configDir: dir, callerAccount: ACCOUNT })).toThrow(/만료/);
  });
  test('test의 만료가 서울 시각 꼴이 아니면 멈춘다', () => {
    for (const bad of ['2027-01-31', '2027-01-31T00:00:00Z', '끝 없음']) {
      const dir = writeConfig({ ...good, 'mk1:expires': bad }, { test: ACCOUNT, prod: null });
      expect(() => loadEnvContext(appFor('test'), { configDir: dir, callerAccount: ACCOUNT })).toThrow(/서울 시각 꼴/);
    }
  });
  test('값이 여럿 빠지면 한 메시지에 모두 나온다', () => {
    const dir = writeConfig({ ...good, 'mk1:githubRepo': '', 'mk1:logRetentionDays': null }, { test: ACCOUNT, prod: null });
    expect(() => loadEnvContext(appFor('test'), { configDir: dir, callerAccount: ACCOUNT })).toThrow(/githubRepo[\s\S]*logRetentionDays/);
  });
  test('prod는 삭제 보호가 꺼져 있으면 멈춘다', () => {
    const dir = writeConfig({ ...good, 'mk1:env': 'prod', 'mk1:expires': null, 'mk1:ssmPrefix': '/mlaa/prod' }, { test: null, prod: ACCOUNT });
    expect(() => loadEnvContext(appFor('prod'), { configDir: dir, callerAccount: ACCOUNT })).toThrow(/deletionProtection/);
  });
  test('환경 이름이 집합 밖이면 멈춘다', () => {
    expect(() => loadEnvContext(appFor('staging'), { synthOnly: true })).toThrow(/test 또는 prod/);
  });
});

describe('게시 역할의 신뢰 주체', () => {
  const subOf = (ctx: typeof testCtx) => {
    const app = new cdk.App();
    const t = Template.fromStack(new RegistryStack(app, 'reg', { ctx, env }));
    const role = Object.values(t.findResources('AWS::IAM::Role')).find((r: any) => r.Properties.RoleName === 'mk1-test-publish') as any;
    return role.Properties.AssumeRolePolicyDocument.Statement[0].Condition.StringEquals['token.actions.githubusercontent.com:sub'];
  };
  test('주체 앞머리가 없으면 저장소 이름으로 묶는다', () => {
    expect(subOf(testCtx)).toBe('repo:owner/repo:environment:publish-test');
  });
  test('주체 앞머리가 있으면(ID가 든 꼴) 그것으로 묶는다', () => {
    expect(subOf({ ...testCtx, githubSubjectPrefix: 'repo:owner@1/repo@2' })).toBe('repo:owner@1/repo@2:environment:publish-test');
  });
});

describe('화면 — 보안 응답 머리', () => {
  const template = () => {
    const app = new cdk.App();
    const common = { ctx: testCtx, env, crossRegionReferences: true };
    const dns = new DnsStack(app, 'dns', common);
    const webCert = new WebCertStack(app, 'cert', { ...common, env: { account: ACCOUNT, region: 'us-east-1' }, zone: dns.zone });
    const server = {} as WebStackProps['server']; // 화면 스택은 서버 스택의 값을 읽지 않는다
    return Template.fromStack(new WebStack(app, 'web', { ...common, dns, webCert, server }));
  };

  test('화면과 API 모두 우리 머리 정책을 쓴다', () => {
    const t = template();
    t.resourceCountIs('AWS::CloudFront::ResponseHeadersPolicy', 1);
    const ref = { Ref: Match.stringLikeRegexp('^SecurityHeaders') };
    t.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: {
        DefaultCacheBehavior: Match.objectLike({ ResponseHeadersPolicyId: ref }),
        CacheBehaviors: [
          Match.objectLike({ PathPattern: '/api/*', ResponseHeadersPolicyId: ref }),
          Match.objectLike({ PathPattern: '/.well-known/oauth-authorization-server*', ResponseHeadersPolicyId: ref }),
          Match.objectLike({ PathPattern: '/.well-known/oauth-protected-resource*', ResponseHeadersPolicyId: ref }),
        ],
      },
    });
  });

  test('머리의 내용 보안 정책은 끼워 넣기 금지뿐이다 — script-src를 두면 빌드한 문서의 해시와 겹쳐 화면이 막힌다', () => {
    template().hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: {
        SecurityHeadersConfig: Match.objectLike({
          ContentSecurityPolicy: { ContentSecurityPolicy: "frame-ancestors 'none'", Override: false },
        }),
      },
    });
  });

  describe('OAuth 발견 경로 둘은 서버로', () => {
    const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad'; // 관리 캐시 정책 CachingDisabled
    const config = () => {
      const t = template();
      const dist = Object.values(t.findResources('AWS::CloudFront::Distribution'))[0] as any;
      return dist.Properties.DistributionConfig;
    };
    const behavior = (c: any, pattern: string) => c.CacheBehaviors.find((b: any) => b.PathPattern === pattern);
    const PATTERNS = ['/.well-known/oauth-authorization-server*', '/.well-known/oauth-protected-resource*'];

    test.each(PATTERNS)('%s — /api/* 와 같은 서버 원본 · 담지 않음 · 되쓰기 함수 없음', (pattern) => {
      const c = config();
      const api = behavior(c, '/api/*');
      const b = behavior(c, pattern);
      expect(b).toBeDefined();
      expect(b.TargetOriginId).toBe(api.TargetOriginId);
      expect(b.TargetOriginId).not.toBe(c.DefaultCacheBehavior.TargetOriginId);
      expect(b.CachePolicyId).toBe(CACHING_DISABLED);
      expect(b.FunctionAssociations).toBeUndefined();
      expect(b.ViewerProtocolPolicy).toBe('https-only');
    });

    test.each(PATTERNS)('%s — 읽기 메서드만, 쿠키 · 질의 · 보는 쪽 머리를 넘기지 않음(원본 요청 정책 없음)', (pattern) => {
      const b = behavior(config(), pattern);
      expect(b.AllowedMethods).toEqual(['GET', 'HEAD']);
      expect(b.OriginRequestPolicyId).toBeUndefined();
    });

    test('서버 원본은 하나 — 확인 머리를 붙인 같은 원본을 세 행동이 같이 쓴다', () => {
      const c = config();
      const custom = c.Origins.filter((o: any) => o.CustomOriginConfig);
      expect(custom).toHaveLength(1);
      expect(custom[0].DomainName).toBe(testCtx.originHost);
      expect(custom[0].OriginCustomHeaders.map((h: any) => h.HeaderName)).toEqual(['X-Origin-Verify']);
      expect(c.CacheBehaviors).toHaveLength(3);
    });
  });
});
