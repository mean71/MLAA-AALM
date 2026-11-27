// 합성 시험 — AWS에 닿지 않는다. 「뜻하지 않은 자원 0」과 환경 어긋남 막기를 코드로 확인한다.
// 시험 도구(jest 또는 vitest)는 착수 때 고른다. 아래는 둘에 공통인 describe/test/expect만 쓴다.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { EnvContext, loadEnvContext } from '../lib/context';
import { applyTags } from '../lib/tags';
import { NetworkStack } from '../lib/stacks/network-stack';
import { DatabaseStack } from '../lib/stacks/database-stack';
import { DnsStack } from '../lib/stacks/dns-stack';
import { reminderAt } from '../lib/stacks/monitoring-stack';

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
  expires: '2026-12-20T00:00:00+09:00',
  sizing: 'demo-min',
  githubRepo: 'owner/repo',
  cloudfrontPrefixListId: 'pl-00000000',
  db: { engineMajor: '18', engineVersion: '18.6', backupRetentionDays: 7, deletionProtection: false, kmsKey: 'aws-managed' },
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
});

describe('DB', () => {
  test('공개 안 됨 · 암호화 · 단일 AZ · test는 삭제 보호 없음', () => {
    const app = new cdk.App();
    const net = new NetworkStack(app, 'net', { ctx: testCtx, env });
    const t = Template.fromStack(new DatabaseStack(app, 'db', { ctx: testCtx, env, network: net }));
    t.hasResourceProperties('AWS::RDS::DBInstance', {
      PubliclyAccessible: false,
      StorageEncrypted: true,
      MultiAZ: false,
      DeletionProtection: false,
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
      HostedZoneTags: Match.arrayWith([{ Key: 'mk1:env', Value: 'test' }, { Key: 'mk1:expires', Value: '2026-12-20T00:00:00+09:00' }]),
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
