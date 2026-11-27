// ④ 서버 — EC2 한 대(arm64) + 고정 주소 + 원본 호스트 기록 + 배포용 SSM 문서.
// 들어가는 길은 SSM 하나(SSH 없음). 서버 안의 nginx·인증서·컨테이너 준비는 배포 스크립트의 「서버 첫 준비」 단계가 맡는다.
import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';
import { NetworkStack } from './network-stack';
import { RegistryStack } from './registry-stack';
import { DnsStack } from './dns-stack';

export interface ServerStackProps extends MlaaStackProps {
  network: NetworkStack;
  registry: RegistryStack;
  dns: DnsStack;
}

export class ServerStack extends cdk.Stack {
  public readonly instance: ec2.Instance;
  public readonly role: iam.Role;
  public readonly deployDocumentName: string;

  constructor(scope: Construct, id: string, props: ServerStackProps) {
    super(scope, id, props);
    const { ctx, network, registry, dns } = props;
    const prefix = ctx.ssmPrefix;

    this.role = new iam.Role(this, 'Role', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      description: 'mk1 server role - read config, read app DB password, pull images, write logs',
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')],
    });
    // 서버가 읽는 것은 config/* 와 db-app-password 뿐이다(변경 파일용 비밀번호·관리자 비밀번호는 읽지 못함
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameter', 'ssm:GetParameters', 'ssm:GetParametersByPath'],
      resources: [
        `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix}/config/*`,
        `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix}/secret/db-app-password`,
      ],
    }));
    registry.repo.grantPull(this.role);
    registry.bundles.grantRead(this.role, 'infra/*'); // 배포 스크립트 본체를 받아 간다
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
      resources: [`arn:aws:logs:${this.region}:${this.account}:log-group:/mlaa/${ctx.env}/*:*`],
    }));
    // 원본 인증서(Let's Encrypt)를 DNS 확인으로 받으려면 하위 영역에만 쓸 수 있어야 한다
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['route53:ChangeResourceRecordSets', 'route53:ListResourceRecordSets'],
      resources: [dns.zone.hostedZoneArn],
    }));
    this.role.addToPolicy(new iam.PolicyStatement({ actions: ['route53:ListHostedZones', 'route53:GetChange'], resources: ['*'] }));

    const userData = ec2.UserData.forLinux();
    userData.addCommands(
      'set -eu',
      'dnf install -y docker nginx python3-pip',
      'systemctl enable --now docker',
      'mkdir -p /opt/mlaa /run/mlaa',
      // 인증서 도구는 「서버 첫 준비」 단계가 쓴다(certbot + route53 플러그인) — 여기서는 설치까지만
      'pip3 install certbot certbot-dns-route53',
    );

    this.instance = new ec2.Instance(this, 'Server', {
      vpc: network.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.SMALL),
      machineImage: ec2.MachineImage.latestAmazonLinux2023({ cpuType: ec2.AmazonLinuxCpuType.ARM_64 }),
      securityGroup: network.serverSg,
      role: this.role,
      userData,
      requireImdsv2: true,
      blockDevices: [{
        deviceName: '/dev/xvda',
        volume: ec2.BlockDeviceVolume.ebs(20, { volumeType: ec2.EbsDeviceVolumeType.GP3, encrypted: true, deleteOnTermination: true }),
      }],
    });

    const eip = new ec2.CfnEIP(this, 'Eip', { instanceId: this.instance.instanceId });
    new route53.ARecord(this, 'OriginRecord', {
      zone: dns.zone,
      recordName: ctx.originHost,
      target: route53.RecordTarget.fromIpAddresses(eip.ref),
      ttl: cdk.Duration.minutes(1),
    });

    // 배포 문서 — 입력은 이미지 지문 하나. 서버 안에서 배포 스크립트를 받아 실행한다.
    this.deployDocumentName = `mk1-${ctx.env}-deploy`;
    new ssm.CfnDocument(this, 'DeployDocument', {
      name: this.deployDocumentName,
      documentType: 'Command',
      documentFormat: 'JSON',
      updateMethod: 'NewVersion',
      content: {
        schemaVersion: '2.2',
        description: `mk1 ${ctx.env} 배포 — 이미지 지문 하나를 받아 서버에서 교체`,
        parameters: {
          ImageDigest: { type: 'String', description: 'sha256:… 형태의 이미지 지문', allowedPattern: '^sha256:[a-f0-9]{64}$' },
        },
        mainSteps: [{
          action: 'aws:runShellScript',
          name: 'deploy',
          inputs: {
            runCommand: [
              `aws s3 cp s3://${registry.bundles.bucketName}/infra/render-env.sh /opt/mlaa/render-env.sh`,
              `bash /opt/mlaa/render-env.sh ${ctx.env} ${registry.repo.repositoryUri}@{{ ImageDigest }}`,
            ],
          },
        }],
      },
    });

    new cdk.CfnOutput(this, 'InstanceId', { value: this.instance.instanceId });
  }
}
