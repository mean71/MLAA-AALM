// ② 서버 이미지 보관소(ECR) · 올리기 역할(GitHub OIDC 단기 자격) · 화면 묶음 버킷.
// Actions는 이 역할로 이미지와 화면 묶음을 올리는 데까지만 한다. 배포(서버에 올림)는 사람이 시작한다.
import * as cdk from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';

export class RegistryStack extends cdk.Stack {
  public readonly repo: ecr.Repository;
  public readonly bundles: s3.Bucket;
  public readonly publishRole: iam.Role;

  constructor(scope: Construct, id: string, props: MlaaStackProps) {
    super(scope, id, props);
    const { ctx } = props;
    const destroy = ctx.env === 'test' ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN;

    this.repo = new ecr.Repository(this, 'Api', {
      repositoryName: `mk1-${ctx.env}-api`, // 한 계정을 함께 쓰므로 이름 앞머리를 시연 것으로 둔다
      imageTagMutability: ecr.TagMutability.IMMUTABLE,
      imageScanOnPush: true,
      removalPolicy: destroy,
      emptyOnDelete: ctx.env === 'test',
      lifecycleRules: [{ maxImageCount: 10, description: 'keep the latest 10' }],
    });

    this.bundles = new s3.Bucket(this, 'Bundles', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: destroy,
      autoDeleteObjects: ctx.env === 'test',
      lifecycleRules: [{ expiration: cdk.Duration.days(30) }],
    });

    // 계정마다 하나뿐인 자원이다. 쓰던 계정에 이미 있으면 ARN을 환경 파일(mk1:githubOidcProviderArn)에 적어 가져다 쓴다 —
    // 가져온 신원은 이 스택이 만들지 않았으므로 내릴 때도 지우지 않는다(다른 용도가 쓸 수 있음).
    const provider = ctx.githubOidcProviderArn
      ? iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(this, 'GitHubOidc', ctx.githubOidcProviderArn)
      : new iam.OpenIdConnectProvider(this, 'GitHubOidc', {
          url: 'https://token.actions.githubusercontent.com',
          clientIds: ['sts.amazonaws.com'],
        });

    this.publishRole = new iam.Role(this, 'PublishRole', {
      roleName: `mk1-${ctx.env}-publish`,
      description: 'GitHub Actions publish role - push images and web bundles only',
      maxSessionDuration: cdk.Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          // GitHub가 저장소 · 소유자 ID를 넣은 주체 꼴을 쓰는 저장소는 그 앞머리를 환경 값으로 받는다(이름만으로는 맞지 않는다)
          'token.actions.githubusercontent.com:sub': `${ctx.githubSubjectPrefix ?? `repo:${ctx.githubRepo}`}:environment:publish-${ctx.env}`,
        },
      }),
    });
    this.repo.grantPush(this.publishRole);
    this.publishRole.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken'], resources: ['*'] }));
    this.bundles.grantPut(this.publishRole, 'web/*');

    new cdk.CfnOutput(this, 'PublishRoleArn', { value: this.publishRole.roleArn, description: 'GitHub 환경 변수 AWS_ROLE_ARN_PUBLISH에 넣을 값' });
    new cdk.CfnOutput(this, 'RepoUri', { value: this.repo.repositoryUri });
  }
}
