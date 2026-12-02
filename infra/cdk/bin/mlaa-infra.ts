#!/usr/bin/env node
// 인프라 코드의 입구. 환경 하나(-c mk1:env=test)의 스택 열 개를 정해진 차례로 만든다.
// 이 파일은 합성(synth)까지만 한다. 올리기(deploy)는 승인된 올리기 묶음에서 스택 이름을 지정해서 한다.
import * as cdk from 'aws-cdk-lib';
import { loadEnvContext, stackName } from '../lib/context';
import { applyTags } from '../lib/tags';
import { DnsStack } from '../lib/stacks/dns-stack';
import { NetworkStack } from '../lib/stacks/network-stack';
import { RegistryStack } from '../lib/stacks/registry-stack';
import { DatabaseStack } from '../lib/stacks/database-stack';
import { ServerStack } from '../lib/stacks/server-stack';
import { WebCertStack } from '../lib/stacks/web-cert-stack';
import { WebStack } from '../lib/stacks/web-stack';
import { MailStack } from '../lib/stacks/mail-stack';
import { MonitoringStack } from '../lib/stacks/monitoring-stack';
import { ConfigParamsStack } from '../lib/stacks/config-params-stack';

const app = new cdk.App();
const ctx = loadEnvContext(app);

// 자격 없이 합성만 할 때(MK1_SYNTH_ONLY=1)는 AZ 이름 조회를 못 하므로 고정 값을 준다. 실제 올리기에서는 쓰지 않는다.
if (process.env.MK1_SYNTH_ONLY === '1') {
  app.node.setContext(`availability-zones:account=${ctx.account}:region=${ctx.region}`, ['a', 'b', 'c', 'd'].map((z) => `${ctx.region}${z}`));
}

const main = { account: ctx.account, region: ctx.region };
const cert = { account: ctx.account, region: ctx.certRegion };
const common = { ctx, env: main, terminationProtection: ctx.env === 'prod' };

// ⓪ 하위 호스팅 영역 — 이것만 먼저 올려 이름 서버를 받는다
const dns = new DnsStack(app, stackName(ctx, 'dns'), { ...common, crossRegionReferences: true });
// ① 네트워크
const network = new NetworkStack(app, stackName(ctx, 'network'), { ...common });
// ② 이미지 보관소 · 올리기 역할(OIDC) · 묶음 버킷
const registry = new RegistryStack(app, stackName(ctx, 'registry'), { ...common });
// ③ DB
const database = new DatabaseStack(app, stackName(ctx, 'database'), { ...common, network });
// ④ 서버
const server = new ServerStack(app, stackName(ctx, 'server'), { ...common, network, registry, dns });
// ⑤ 화면 — 인증서(버지니아 북부) → 화면 버킷 · CloudFront · 호스트 기록
const webCert = new WebCertStack(app, stackName(ctx, 'web-cert'), { ctx, env: cert, crossRegionReferences: true, zone: dns.zone });
const web = new WebStack(app, stackName(ctx, 'web'), { ...common, crossRegionReferences: true, dns, webCert, server });
// ⑦ 메일(SES) — 하위 영역 안에 DKIM·MAIL FROM·DMARC 기록이 같이 생기고, 반송·불만 설정 세트가 알림 주제로 보낸다
const mail = new MailStack(app, stackName(ctx, 'mail'), { ...common, crossRegionReferences: true, dns });
// ⑥ 로그 · 알람 · 만료 알림
const monitoring = new MonitoringStack(app, stackName(ctx, 'monitoring'), { ...common, server });
// ⑦ 비밀 아닌 값 — 배포 스크립트·서버가 읽는 SSM config
new ConfigParamsStack(app, stackName(ctx, 'config'), { ...common, database, registry, web, server });

void [mail, monitoring];
applyTags(app, ctx);
