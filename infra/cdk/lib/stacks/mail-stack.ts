// ⑦ 메일(SES, 서울) — 하위 영역 이름 자체를 보내는 신원으로 확인한다.
// DKIM(Easy DKIM) 기록은 하위 영역에 자동으로 생기므로 사람이 레코드를 넣을 일이 없다.
// 반송 · 불만은 설정 세트 → 알림 주제 → 담당 메일로 온다. 발송기가 보내는 메일마다 이 설정 세트 이름을 붙여야 사건이 나온다
// (이름은 설정 값 config/mail-configuration-set). 담당은 알림을 보고 그 주소를 막는다 — 서버 기록 연결은 아직 없다.
// 같은 주소로 되풀이 보내지 않는 것은 계정 단위 억제 목록(반송 · 불만)이 맡는다(이름표를 달 수 없는 계정 설정이라 여기서 만들지 않음).
import * as cdk from 'aws-cdk-lib';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as ses from 'aws-cdk-lib/aws-ses';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { EnvContext, MlaaStackProps } from '../context';
import { DnsStack } from './dns-stack';

export interface MailStackProps extends MlaaStackProps {
  dns: DnsStack;
}

/** 반송 · 불만 사건을 내보내는 설정 세트 이름 — 서버 권한 · 설정 값이 모두 이 함수에서 이름을 받는다 */
export function mailEventsConfigSetName(ctx: EnvContext): string {
  return `mk1-${ctx.env}-mail-events`;
}

export class MailStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: MailStackProps) {
    super(scope, id, props);
    const { ctx, dns } = props;

    // [확인 필요] publicHostedZone 신원이 MAIL FROM의 MX·SPF 기록도 같이 만드는지 첫 diff에서 확인. 아니면 MX·TXT를 이 파일에 더한다.
    new ses.EmailIdentity(this, 'Identity', {
      identity: ses.Identity.publicHostedZone(dns.zone),
      mailFromDomain: `mail.${ctx.zone}`,
      mailFromBehaviorOnMxFailure: ses.MailFromBehaviorOnMxFailure.USE_DEFAULT_VALUE,
    });

    // DMARC는 관찰(p=none)로 시작한다 — 정책을 올리는 것은 발송을 시작한 2주 뒤의 별도 일
    new route53.TxtRecord(this, 'Dmarc', {
      zone: dns.zone,
      recordName: `_dmarc.${ctx.zone}`,
      values: ['v=DMARC1; p=none'],
    });

    // 반송 · 불만 알림 — 받는 주소는 담당이 한 번 넣는 SSM config/alarm-email(개인정보라 저장소 · 템플릿에 없고 배포 때 풀린다)
    const topic = new sns.Topic(this, 'MailEvents', { displayName: `mk1-${ctx.env}-mail-events` });
    const email = ssm.StringParameter.valueForStringParameter(this, `${ctx.ssmPrefix}/config/alarm-email`);
    topic.addSubscription(new subs.EmailSubscription(email)); // 구독 확인 메일의 링크는 담당이 누른다

    const configSet = new ses.ConfigurationSet(this, 'MailEventsConfigSet', {
      configurationSetName: mailEventsConfigSetName(ctx),
    });
    // 주제 정책(이 계정 · 이 설정 세트만 발행)은 사건 대상이 같이 만든다
    configSet.addEventDestination('BounceComplaintToTopic', {
      destination: ses.EventDestination.snsTopic(topic),
      events: [ses.EmailSendingEvent.BOUNCE, ses.EmailSendingEvent.COMPLAINT],
    });
  }
}
