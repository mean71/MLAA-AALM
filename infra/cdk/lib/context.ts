// 환경 맥락 값을 읽고 검사한다 — 인프라 코드의 모든 스택이 이 한 곳에서 값을 받는다.
// 규칙: 기본값 없음. 없거나 틀리면 어긋난 것 전부를 한 메시지로 내고 멈춘다.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';

export type EnvName = 'test' | 'prod';

export interface EnvContext {
  env: EnvName;
  account: string;
  region: string;
  certRegion: string;
  domain: string;
  zone: string;
  host: string;
  originHost: string;
  expires?: string;
  sizing: string;
  githubRepo: string;
  /** GitHub가 이 저장소의 신원 토큰에 쓰는 주체 앞머리(저장소 · 소유자 ID가 든 꼴). 없으면 `repo:<소유자>/<저장소>` */
  githubSubjectPrefix?: string;
  /** 계정에 이미 GitHub OIDC 신원이 있으면 그 ARN(새로 만들지도 지우지도 않는다). 없으면 undefined — 이 환경이 만든다 */
  githubOidcProviderArn?: string;
  cloudfrontPrefixListId: string;
  db: {
    engineMajor: string;
    engineVersion: string;
    backupRetentionDays: number;
    deletionProtection: boolean;
    kmsKey: string; // 'aws-managed' | 'customer-managed'
  };
  logRetentionDays: number;
  ssmPrefix: string;
}

/** 만료 이름표의 꼴 — 서울 시각. 만료 알림(monitoring-stack)이 앞 10글자를 날짜로 읽는다 */
export const EXPIRES_FORM = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/;

export interface MlaaStackProps extends cdk.StackProps {
  ctx: EnvContext;
}

export interface LoadOptions {
  configDir?: string;
  /** 시험에서 자격이 가리키는 계정을 흉내 낼 때 */
  callerAccount?: string;
  /** true이면 계정 대조를 건너뜀(자격 없이 합성만 할 때 — 환경변수 MK1_SYNTH_ONLY=1) */
  synthOnly?: boolean;
}

export function loadEnvContext(app: cdk.App, opts: LoadOptions = {}): EnvContext {
  const envName = String(app.node.tryGetContext('mk1:env') ?? '');
  if (envName !== 'test' && envName !== 'prod') {
    throw new Error(`mk1:env는 test 또는 prod여야 한다(받은 값: "${envName}"). 예: -c mk1:env=test`);
  }
  const dir = opts.configDir ?? process.env.MK1_CONFIG_DIR ?? path.join(__dirname, '..', '..', 'config');
  const raw = JSON.parse(fs.readFileSync(path.join(dir, `env.${envName}.json`), 'utf-8'));
  const accounts = JSON.parse(fs.readFileSync(path.join(dir, 'account-map.json'), 'utf-8'));

  const errors: string[] = [];
  const need = <T>(key: string): T => {
    const v = raw[key];
    if (v === undefined || v === null || v === '') errors.push(`${key} 값이 없다`);
    return v as T;
  };

  const account = accounts[envName] as string | null;
  if (!account) errors.push(`account-map.json의 ${envName} 계정 ID가 비어 있다 — 담당이 쓰는 계정의 ID를 신원 조회로 확인해 한 번 적는다`);

  if (raw['mk1:env'] !== envName) errors.push(`env 파일의 mk1:env(${raw['mk1:env']})가 요청한 환경(${envName})과 다르다`);

  const ctx: EnvContext = {
    env: envName,
    account: account ?? '',
    region: need<string>('mk1:region'),
    certRegion: need<string>('mk1:certRegion'),
    domain: need<string>('mk1:domain'),
    zone: need<string>('mk1:zone'),
    host: need<string>('mk1:host'),
    originHost: '',
    expires: raw['mk1:expires'] ?? undefined,
    sizing: need<string>('mk1:sizing'),
    githubRepo: need<string>('mk1:githubRepo'),
    githubSubjectPrefix: raw['mk1:githubSubjectPrefix'] ? String(raw['mk1:githubSubjectPrefix']) : undefined,
    githubOidcProviderArn: raw['mk1:githubOidcProviderArn'] ? String(raw['mk1:githubOidcProviderArn']) : undefined,
    cloudfrontPrefixListId: need<string>('mk1:cloudfrontPrefixListId'),
    db: {
      engineMajor: need<string>('mk1:db.engineMajor'),
      engineVersion: need<string>('mk1:db.engineVersion'),
      backupRetentionDays: need<number>('mk1:db.backupRetentionDays'),
      deletionProtection: raw['mk1:db.deletionProtection'] as boolean,
      kmsKey: need<string>('mk1:db.kmsKey'),
    },
    logRetentionDays: need<number>('mk1:logRetentionDays'),
    ssmPrefix: need<string>('mk1:ssmPrefix'),
  };
  if (typeof raw['mk1:db.deletionProtection'] !== 'boolean') errors.push('mk1:db.deletionProtection 값이 없다(true/false)');
  ctx.originHost = `origin.${ctx.zone}`;

  // 환경 사이 어긋남 — 공통 규칙
  if (ctx.sizing !== 'demo-min') errors.push(`mk1:sizing은 지금 demo-min뿐이다(받은 값: ${ctx.sizing})`);
  if (ctx.githubOidcProviderArn && !/^arn:aws:iam::\d{12}:oidc-provider\/token\.actions\.githubusercontent\.com$/.test(ctx.githubOidcProviderArn)) {
    errors.push('mk1:githubOidcProviderArn은 token.actions.githubusercontent.com 신원의 ARN이어야 한다');
  }
  if (ctx.githubSubjectPrefix) {
    // 꼴: repo:<소유자>@<소유자 ID>/<저장소>@<저장소 ID> — 이름 부분이 mk1:githubRepo와 같아야 한다
    const m = /^repo:([^@/:]+)@\d+\/([^@/:]+)@\d+$/.exec(ctx.githubSubjectPrefix);
    if (!m || `${m[1]}/${m[2]}` !== ctx.githubRepo) {
      errors.push('mk1:githubSubjectPrefix는 repo:<소유자>@<ID>/<저장소>@<ID> 꼴이고 mk1:githubRepo와 같은 저장소여야 한다');
    }
  }
  if (ctx.ssmPrefix !== `/mlaa/${envName}`) errors.push(`mk1:ssmPrefix는 /mlaa/${envName}여야 한다(받은 값: ${ctx.ssmPrefix})`);
  if (ctx.zone && ctx.domain && !ctx.zone.endsWith(`.${ctx.domain}`)) errors.push(`zone(${ctx.zone})이 domain(${ctx.domain}) 아래가 아니다`);
  if (ctx.host && ctx.zone && ctx.host !== ctx.zone) errors.push(`host(${ctx.host})와 zone(${ctx.zone})이 다르다 — 지금은 같은 이름만 지원`);
  if (ctx.region !== 'ap-northeast-2') errors.push(`region은 ap-northeast-2여야 한다(받은 값: ${ctx.region})`);
  if (ctx.certRegion !== 'us-east-1') errors.push(`certRegion은 us-east-1이어야 한다(CloudFront 인증서)`);

  // 환경별 규칙
  if (envName === 'test') {
    // 끝 날짜 없이 계속 운영해도 만료는 둔다 — 달마다 다시 정하는 값이고, 하루 전 알림과 회수가 이 값을 쓴다
    if (!ctx.expires) errors.push('test에는 mk1:expires(만료 시각)가 꼭 있어야 한다');
    else if (!EXPIRES_FORM.test(ctx.expires) || Number.isNaN(Date.parse(ctx.expires))) {
      errors.push(`mk1:expires는 서울 시각 꼴(YYYY-MM-DDTHH:MM:SS+09:00)이어야 한다(받은 값: ${ctx.expires})`);
    }
    if (ctx.host.startsWith('kr.') || ctx.host === `kr.${ctx.domain}`) errors.push('test의 host가 운영 호스트(kr.…)와 같다');
  } else {
    if (ctx.expires) errors.push('prod에는 만료 태그를 달지 않는다');
    if (ctx.db.deletionProtection !== true) errors.push('prod는 mk1:db.deletionProtection이 true여야 한다');
    if (ctx.db.backupRetentionDays < 35) errors.push('prod는 백업 보존이 35일 이상이어야 한다');
    if (ctx.db.kmsKey !== 'customer-managed' && ctx.db.kmsKey !== 'aws-managed') {
      errors.push('prod는 mk1:db.kmsKey 답이 있어야 한다(담당 답 전에는 배포하지 않는다)');
    }
  }

  // 자격이 가리키는 계정과 대조(R2) — 틀린 계정에 올리는 사고를 막는다
  const synthOnly = opts.synthOnly ?? process.env.MK1_SYNTH_ONLY === '1';
  if (!synthOnly) {
    const caller = opts.callerAccount ?? process.env.CDK_DEFAULT_ACCOUNT;
    if (!caller) errors.push('자격이 가리키는 계정을 알 수 없다 — 담당이 로그인(aws login)한 프로필로 다시 실행(합성만 할 때는 MK1_SYNTH_ONLY=1)');
    else if (account && caller !== account) errors.push(`자격의 계정(${caller})이 ${envName} 계정(account-map)과 다르다 — 올리지 않는다`);
  }

  if (errors.length > 0) {
    throw new Error(`환경 맥락 값 검사 실패 ${errors.length}건:\n- ${errors.join('\n- ')}`);
  }
  return ctx;
}

export function stackName(ctx: EnvContext, part: string): string {
  return `mk1-${ctx.env}-${part}`;
}
