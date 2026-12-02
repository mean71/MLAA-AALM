// ① 네트워크. 서버는 공개 서브넷(NAT 없음 — 비용), DB는 격리 서브넷. 보안 그룹에 0.0.0.0/0 입구는 없다.
import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';

export class NetworkStack extends cdk.Stack {
  public readonly vpc: ec2.Vpc;
  public readonly serverSg: ec2.SecurityGroup;
  public readonly dbSg: ec2.SecurityGroup;

  constructor(scope: Construct, id: string, props: MlaaStackProps) {
    super(scope, id, props);
    const { ctx } = props;

    this.vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 2, // RDS 서브넷 그룹이 두 AZ를 요구한다(DB 자체는 단일 AZ). AZ 이름은 합성 때 조회하고 cdk.context.json에 남는다(그 파일은 저장소에 둔다)
      natGateways: 0,
      subnetConfiguration: [
        { name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        { name: 'db', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
    });

    this.serverSg = new ec2.SecurityGroup(this, 'ServerSg', {
      vpc: this.vpc,
      description: 'mk1 server - 443 from the CloudFront origin-facing prefix list only',
      allowAllOutbound: true,
    });
    // CloudFront 원본 접두 목록은 항목이 많아(약 55) 보안 그룹 규칙 한도(기본 60)를 거의 다 쓴다 → 포트는 443 하나만.
    this.serverSg.addIngressRule(ec2.Peer.prefixList(ctx.cloudfrontPrefixListId), ec2.Port.tcp(443), 'from the CloudFront origin-facing prefix list only');

    this.dbSg = new ec2.SecurityGroup(this, 'DbSg', {
      vpc: this.vpc,
      description: 'mk1 database - 5432 from the server security group only',
      allowAllOutbound: false,
    });
    this.dbSg.addIngressRule(this.serverSg, ec2.Port.tcp(5432), 'from the server security group only');
  }
}
