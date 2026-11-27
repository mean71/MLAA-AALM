// ⓪ 하위 호스팅 영역. 관리 계정의 mlaa.dev 영역에는 이 영역의 이름 서버 위임(NS) 기록만 사람이 한 번 넣는다.
import * as cdk from 'aws-cdk-lib';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';

export class DnsStack extends cdk.Stack {
  public readonly zone: route53.PublicHostedZone;

  constructor(scope: Construct, id: string, props: MlaaStackProps) {
    super(scope, id, props);
    const { ctx } = props;

    this.zone = new route53.PublicHostedZone(this, 'Zone', {
      zoneName: ctx.zone,
      comment: `mk1 ${ctx.env} sub zone delegated from the management account`,
    });

    // 위임 기록에 넣을 이름 서버 네 개 — infra/scripts/make-delegation.ps1이 읽는다
    new cdk.CfnOutput(this, 'NameServers', {
      value: cdk.Fn.join(',', this.zone.hostedZoneNameServers ?? []),
      description: '관리 계정 영역에 NS 기록으로 넣을 이름 서버(쉼표로 구분)',
    });
  }
}
