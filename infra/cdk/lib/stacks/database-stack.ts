// ③ DB — PostgreSQL 한 대, 단일 AZ, 격리 서브넷. 관리자 비밀번호는 SSM 비밀에서 만들 때만 읽는다.
// 앱용·변경 파일용 로그인은 여기서 만들지 않는다 — 배포 스크립트의 첫 단계(DB 접속 계정 만들기)가 맡는다.
import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as rds from 'aws-cdk-lib/aws-rds';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';
import { NetworkStack } from './network-stack';

export interface DatabaseStackProps extends MlaaStackProps {
  network: NetworkStack;
}

export class DatabaseStack extends cdk.Stack {
  public readonly instance: rds.DatabaseInstance;

  constructor(scope: Construct, id: string, props: DatabaseStackProps) {
    super(scope, id, props);
    const { ctx, network } = props;
    const isTest = ctx.env === 'test';

    // 암호화 키: test = AWS 관리형(사본 대상 아님), prod = 담당 답 전에는 context.ts가 막는다
    let key: kms.IKey | undefined;
    if (ctx.db.kmsKey === 'customer-managed') {
      key = new kms.Key(this, 'DbKey', { enableKeyRotation: true, description: `mk1 ${ctx.env} DB`, removalPolicy: cdk.RemovalPolicy.RETAIN });
    }

    // 관리자 비밀번호 — put-secrets 스크립트가 처음 한 번 만든 SSM SecureString의 첫 판(version 1)을 CloudFormation이 풀어서 쓴다.
    // [확인 필요] RDS 관리자 비밀번호가 ssm-secure 동적 참조 대상인지 첫 diff·배포에서 확인. 안 되면 Secrets Manager 관리형 비밀번호(manageMasterUserPassword)로 바꾼다.
    const masterPassword = cdk.SecretValue.cfnDynamicReference(
      new cdk.CfnDynamicReference(cdk.CfnDynamicReferenceService.SSM_SECURE, `${ctx.ssmPrefix}/secret/db-master-password:1`),
    );

    this.instance = new rds.DatabaseInstance(this, 'Db', {
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.of(ctx.db.engineVersion, ctx.db.engineMajor),
      }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
      vpc: network.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [network.dbSg],
      allocatedStorage: 20,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      storageEncryptionKey: key,
      multiAz: false,
      publiclyAccessible: false,
      databaseName: 'mlaa',
      credentials: rds.Credentials.fromPassword('mlaa_admin', masterPassword),
      backupRetention: cdk.Duration.days(ctx.db.backupRetentionDays),
      deletionProtection: ctx.db.deletionProtection,
      deleteAutomatedBackups: isTest, // 내릴 때 자동 백업도 같이 지움(합성 자료)
      removalPolicy: isTest ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN, // test는 최종 스냅숏 없음
      enablePerformanceInsights: false,
      autoMinorVersionUpgrade: true,
    });
  }
}
