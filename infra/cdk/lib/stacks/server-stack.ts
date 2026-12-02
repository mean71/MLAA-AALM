// ④ 서버 — EC2 한 대(arm64) + 고정 주소 + 원본 호스트 기록 + 배포용 SSM 문서.
// 들어가는 길은 SSM 하나(SSH 없음). 서버 안의 nginx·인증서 준비는 서버 첫 준비 문서(server-prep.sh), 컨테이너 교체는 배포 문서(render-env.sh)가 맡는다.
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
import { mailEventsConfigSetName } from './mail-stack';

export interface ServerStackProps extends MlaaStackProps {
  network: NetworkStack;
  registry: RegistryStack;
  dns: DnsStack;
}

export class ServerStack extends cdk.Stack {
  public readonly instance: ec2.Instance;
  public readonly role: iam.Role;
  public readonly deployDocumentName: string;
  public readonly prepDocumentName: string;

  constructor(scope: Construct, id: string, props: ServerStackProps) {
    super(scope, id, props);
    const { ctx, network, registry, dns } = props;
    const prefix = ctx.ssmPrefix;

    this.role = new iam.Role(this, 'Role', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      description: 'mk1 server role - read config, read app DB password, pull images, write logs',
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')],
    });
    // 서버가 읽는 것은 config/* · db-app-password · auth-code-hash-key · 첫 서비스 관리자 이름 · 주소뿐이다(변경 파일용 비밀번호·관리자 비밀번호는 읽지 못함)
    // 첫 관리자 이름 · 주소는 담당이 넣는 개인 값이다 — 설치 단계(배포 문서의 bootstrap 방식)만 쓰고, 좁은 실행 역할은 읽지 못한다
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameter', 'ssm:GetParameters', 'ssm:GetParametersByPath'],
      resources: [
        `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix}/config/*`,
        `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix}/secret/db-app-password`,
        `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix}/secret/auth-code-hash-key`,
        `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix}/bootstrap/name`,
        `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix}/bootstrap/email`,
      ],
    }));
    // 메일 보내기 — 보내는 주소가 이 환경의 발신 주소일 때만. 샌드박스에서는 받는 주소 신원도 권한 검사 대상이라 신원은 *로 두고 보내는 주소로 좁힌다.
    // 발송기가 반송 · 불만 설정 세트 이름을 붙이면 그 설정 세트도 권한 검사 대상이 된다 — 그 이름 하나만 더한다
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['ses:SendEmail', 'ses:SendRawEmail'],
      resources: [
        `arn:aws:ses:${this.region}:${this.account}:identity/*`,
        `arn:aws:ses:${this.region}:${this.account}:configuration-set/${mailEventsConfigSetName(ctx)}`,
      ],
      conditions: { StringEquals: { 'ses:FromAddress': `no-reply@${ctx.zone}` } },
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

    // 배포 문서 — 입력은 이미지 지문과 방식. 서버 안에서 배포 스크립트를 받아 실행한다.
    // 방식: deploy(기본 — 컨테이너 교체) · bootstrap(같은 이미지를 일회용 컨테이너로 설치 명령 한 번) · bootstrap-resend(첫 관리자 링크 다시 보내기).
    // 설치를 이 문서의 방식으로 둔 까닭: 좁은 실행 역할이 실행할 수 있는 문서 목록(배포 · 서버 첫 준비)을 늘리지 않는다
    this.deployDocumentName = `mk1-${ctx.env}-deploy`;
    new ssm.CfnDocument(this, 'DeployDocument', {
      name: this.deployDocumentName,
      documentType: 'Command',
      documentFormat: 'JSON',
      updateMethod: 'NewVersion',
      content: {
        schemaVersion: '2.2',
        description: `mk1 ${ctx.env} 배포 — 이미지 지문 하나를 받아 서버에서 교체(또는 같은 이미지로 첫 서비스 관리자 설치)`,
        parameters: {
          ImageDigest: { type: 'String', description: 'sha256:… 형태의 이미지 지문', allowedPattern: '^sha256:[a-f0-9]{64}$' },
          Mode: { type: 'String', description: 'deploy · bootstrap · bootstrap-resend', default: 'deploy', allowedValues: ['deploy', 'bootstrap', 'bootstrap-resend'] },
        },
        mainSteps: [{
          action: 'aws:runShellScript',
          name: 'deploy',
          inputs: {
            runCommand: [
              `aws s3 cp s3://${registry.bundles.bucketName}/infra/render-env.sh /opt/mlaa/render-env.sh`,
              `bash /opt/mlaa/render-env.sh ${ctx.env} ${registry.repo.repositoryUri}@{{ ImageDigest }} {{ Mode }}`,
            ],
          },
        }],
      },
    });

    // 서버 첫 준비 문서 — 입력 없음. 원본 인증서(DNS 확인)와 nginx(확인 헤더 검사)를 준비한다. 다시 실행해도 같은 결과
    this.prepDocumentName = `mk1-${ctx.env}-server-prep`;
    new ssm.CfnDocument(this, 'ServerPrepDocument', {
      name: this.prepDocumentName,
      documentType: 'Command',
      documentFormat: 'JSON',
      updateMethod: 'NewVersion',
      content: {
        schemaVersion: '2.2',
        description: `mk1 ${ctx.env} server prep - origin certificate and nginx`,
        mainSteps: [{
          action: 'aws:runShellScript',
          name: 'prep',
          inputs: {
            timeoutSeconds: '900',
            runCommand: [
              `aws s3 cp s3://${registry.bundles.bucketName}/infra/server-prep.sh /opt/mlaa/server-prep.sh`,
              `bash /opt/mlaa/server-prep.sh ${ctx.env} ${ctx.host}`,
            ],
          },
        }],
      },
    });

    new cdk.CfnOutput(this, 'InstanceId', { value: this.instance.instanceId });
  }
}
