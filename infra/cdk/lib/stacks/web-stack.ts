// ⑤-2 화면 — 파일 버킷(S3) + CloudFront(화면은 버킷, /api/* 와 OAuth 발견 경로 둘은 서버) + 호스트 이름 기록.
// 화면의 「없는 경로 → index.html」는 CloudFront 함수로 한다. 배포 전체의 오류 응답 바꾸기(403/404 → 200)를 쓰면
// API의 403·404(권한 없음·없는 자료)까지 index.html로 바뀌므로 쓰지 않는다.
import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';
import { DnsStack } from './dns-stack';
import { WebCertStack } from './web-cert-stack';
import { ServerStack } from './server-stack';

export interface WebStackProps extends MlaaStackProps {
  dns: DnsStack;
  webCert: WebCertStack;
  server: ServerStack;
}

export class WebStack extends cdk.Stack {
  public readonly bucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    const { ctx, dns, webCert } = props;
    const isTest = ctx.env === 'test';

    this.bucket = new s3.Bucket(this, 'WebBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: isTest ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: isTest,
    });

    const spaFallback = new cloudfront.Function(this, 'SpaFallback', {
      comment: 'Rewrite extensionless paths to index.html (SPA routes); not attached to /api/*',
      code: cloudfront.FunctionCode.fromInline(
        "function handler(event) { var r = event.request; if (r.uri.indexOf('.') === -1) { r.uri = '/index.html'; } return r; }",
      ),
    });

    // 보안 응답 머리. 화면의 내용 보안 정책(script-src 등)은 빌드한 문서의 meta에 있다 — 여기에는 meta로 할 수 없는
    // 끼워 넣기 금지만 둔다(script-src를 여기에도 두면 둘 다 강제되어 해시 없는 쪽이 화면을 막는다).
    // 원본(API)이 같은 머리를 보내면 원본 값을 남긴다. 권한 정책은 쓰지 않는 장치만 닫는다(패스키는 기본값 그대로)
    const securityHeaders = new cloudfront.ResponseHeadersPolicy(this, 'SecurityHeaders', {
      securityHeadersBehavior: {
        contentSecurityPolicy: { contentSecurityPolicy: "frame-ancestors 'none'", override: false },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: false },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: false,
        },
        strictTransportSecurity: { accessControlMaxAge: cdk.Duration.days(365), override: false },
      },
      customHeadersBehavior: {
        customHeaders: [
          { header: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', override: false },
        ],
      },
    });

    // 앞단이 서버로 넘길 때 붙이는 값. CloudFront 설정에 그대로 보이는 값이라 SecureString으로는 못 읽는다
    // test는 SSM String(config/origin-verify)에서 읽는다 [제안 — 담당·아키텍처 확인 전]
    const originVerify = ssm.StringParameter.valueForStringParameter(this, `${ctx.ssmPrefix}/config/origin-verify`);

    const server = new origins.HttpOrigin(ctx.originHost, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
      customHeaders: { 'X-Origin-Verify': originVerify },
    });

    // 바깥 에이전트 프로그램이 연결 전에 읽는 OAuth 발견 문서 둘(인가 서버 · 보호 자원 메타데이터). 기본 행동으로 가면
    // 되쓰기 함수가 index.html을 돌려주어 발견이 실패한다. 끝의 * 는 경로를 붙인 꼴과 뿌리 꼴도 앱의 404로 받게 한다.
    // 입력이 없는 문서라 쿠키 · 질의 · 보는 쪽 머리를 넘기지 않고(원본 요청 정책 없음), 켜고 끄기가 바로 보이게 담아 두지 않는다
    const discovery: cloudfront.BehaviorOptions = {
      origin: server,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      responseHeadersPolicy: securityHeaders,
    };

    this.distribution = new cloudfront.Distribution(this, 'Cdn', {
      domainNames: [ctx.host],
      certificate: webCert.certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(this.bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: securityHeaders,
        functionAssociations: [{ function: spaFallback, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      additionalBehaviors: {
        '/api/*': {
          origin: server,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          responseHeadersPolicy: securityHeaders,
        },
        '/.well-known/oauth-authorization-server*': discovery,
        '/.well-known/oauth-protected-resource*': discovery,
      },
    });

    new route53.ARecord(this, 'HostA', {
      zone: dns.zone,
      recordName: ctx.host,
      target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution)),
    });
    new route53.AaaaRecord(this, 'HostAaaa', {
      zone: dns.zone,
      recordName: ctx.host,
      target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution)),
    });
  }
}
