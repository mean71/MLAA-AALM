// ⑤-1 CloudFront용 인증서. CloudFront에 붙이는 인증서는 us-east-1에서만 발급된다(서울 단일의 유일한 예외).
// DNS 확인 기록은 서울에 있는 하위 영역에 자동으로 생긴다 → 위임이 걸려 있어야 발급이 끝난다.
import * as cdk from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';

export interface WebCertStackProps extends MlaaStackProps {
  zone: route53.IHostedZone;
}

export class WebCertStack extends cdk.Stack {
  public readonly certificate: acm.Certificate;

  constructor(scope: Construct, id: string, props: WebCertStackProps) {
    super(scope, id, props);
    const { ctx, zone } = props;
    this.certificate = new acm.Certificate(this, 'Cert', {
      domainName: ctx.host,
      validation: acm.CertificateValidation.fromDns(zone),
    });
  }
}
