// ⑦ 비밀이 아닌 값을 SSM config에 둔다 — 배포 스크립트와 서버(render-env.sh)가 읽는다.
// 비밀(SecureString)은 여기서 만들지 않는다: CloudFormation은 SecureString을 만들 수 없고, 값은 담당 PC의 put-secrets 스크립트가 처음 한 번 만든다.
// 담당이 직접 넣는 값(alarm-email · mail-allowlist · origin-verify)과 배포가 쓰는 값(deployed-image)도 여기서 만들지 않는다.
import * as cdk from 'aws-cdk-lib';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';
import { DatabaseStack } from './database-stack';
import { RegistryStack } from './registry-stack';
import { WebStack } from './web-stack';
import { ServerStack } from './server-stack';
import { mailEventsConfigSetName } from './mail-stack';

export interface ConfigParamsStackProps extends MlaaStackProps {
  database: DatabaseStack;
  registry: RegistryStack;
  web: WebStack;
  server: ServerStack;
}

export class ConfigParamsStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: ConfigParamsStackProps) {
    super(scope, id, props);
    const { ctx, database, registry, web, server } = props;
    const put = (name: string, value: string, description: string) =>
      new ssm.StringParameter(this, name.replace(/[^A-Za-z0-9]/g, ''), {
        parameterName: `${ctx.ssmPrefix}/config/${name}`,
        stringValue: value,
        description,
      });

    put('account-id', this.account, '이 환경의 AWS 계정 ID — 서버가 DB 환경 표지와 대조(C-03)');
    put('db-endpoint', `${database.instance.dbInstanceEndpointAddress}:${database.instance.dbInstanceEndpointPort}/mlaa`, 'jdbc:postgresql:// 뒤에 붙는 주소(S-10)');
    put('ecr-repo-uri', registry.repo.repositoryUri, '서버 이미지 저장소');
    put('bundles-bucket', registry.bundles.bucketName, 'CI가 이미지·화면 묶음을 올리는 버킷');
    put('web-bucket', web.bucket.bucketName, '화면 파일 버킷');
    put('distribution-id', web.distribution.distributionId, 'CloudFront 배포 ID(무효화용)');
    put('server-instance-id', server.instance.instanceId, '배포 문서가 겨누는 서버');
    put('deploy-document', server.deployDocumentName, '배포용 SSM 문서 이름');
    put('mail-configuration-set', mailEventsConfigSetName(ctx), '발송기가 메일마다 붙이는 반송 · 불만 설정 세트 이름');
  }
}
