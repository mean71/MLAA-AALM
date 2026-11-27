// ⑦ 메일(SES 샌드박스, 서울) — 하위 영역 이름 자체를 보내는 신원으로 확인한다.
// DKIM(Easy DKIM) 기록은 하위 영역에 자동으로 생기므로 사람이 레코드를 넣을 일이 없다. 받는 주소 확인은 사람이 메일 링크를 누른다.
// 샌드박스는 확인한 받는 주소에만 보낸다 → 시연에는 해제가 필요 없다. 해제 신청은 발표 뒤 공개용(04).
import * as cdk from 'aws-cdk-lib';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as ses from 'aws-cdk-lib/aws-ses';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';
import { DnsStack } from './dns-stack';

export interface MailStackProps extends MlaaStackProps {
  dns: DnsStack;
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
  }
}
