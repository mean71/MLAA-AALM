// ⑥ 로그 그룹 · 서버 상태 알람 하나 · 만료 하루 전 알림. 알림은 담당 메일 하나(SSM config/alarm-email — 담당이 한 번 넣음).
// 그 값이 없으면 이 스택이 올라가지 않는다(알림 구독 단계에서 멈춤).
import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { MlaaStackProps } from '../context';
import { ServerStack } from './server-stack';

export interface MonitoringStackProps extends MlaaStackProps {
  server: ServerStack;
}

function retention(days: number): logs.RetentionDays {
  switch (days) {
    case 7: return logs.RetentionDays.ONE_WEEK;
    case 14: return logs.RetentionDays.TWO_WEEKS;
    case 30: return logs.RetentionDays.ONE_MONTH;
    default: throw new Error(`mk1:logRetentionDays는 7·14·30 중 하나(받은 값: ${days})`);
  }
}

/** expires(2026-12-20T00:00:00+09:00)의 하루 전 오전 9시(서울) — 스케줄러의 한 번 실행 식 */
export function reminderAt(expires: string): string {
  const d = new Date(`${expires.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return `at(${d.toISOString().slice(0, 10)}T09:00:00)`;
}

export class MonitoringStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: MonitoringStackProps) {
    super(scope, id, props);
    const { ctx, server } = props;

    new logs.LogGroup(this, 'ApiLogs', {
      logGroupName: `/mlaa/${ctx.env}/api`,
      retention: retention(ctx.logRetentionDays),
      removalPolicy: ctx.env === 'test' ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN,
    });

    const topic = new sns.Topic(this, 'Alarms', { displayName: `mk1-${ctx.env}-alarms` });
    const email = ssm.StringParameter.valueForStringParameter(this, `${ctx.ssmPrefix}/config/alarm-email`);
    topic.addSubscription(new subs.EmailSubscription(email)); // 구독 확인 메일의 링크는 담당이 누른다

    const status = new cloudwatch.Alarm(this, 'ServerStatus', {
      alarmDescription: '서버 상태 점검 실패 — 시연 중이면 바로 확인',
      metric: new cloudwatch.Metric({
        namespace: 'AWS/EC2',
        metricName: 'StatusCheckFailed',
        dimensionsMap: { InstanceId: server.instance.instanceId },
        statistic: 'Maximum',
        period: cdk.Duration.minutes(1),
      }),
      threshold: 1,
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    });
    status.addAlarmAction(new cwActions.SnsAction(topic));

    if (ctx.expires) {
      const role = new iam.Role(this, 'ReminderRole', { assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com') });
      topic.grantPublish(role);
      new scheduler.CfnSchedule(this, 'ExpiryReminder', {
        description: 'One day before the test environment expires',
        flexibleTimeWindow: { mode: 'OFF' },
        scheduleExpression: reminderAt(ctx.expires),
        scheduleExpressionTimezone: 'Asia/Seoul',
        target: {
          arn: topic.topicArn,
          roleArn: role.roleArn,
          input: `mk1 ${ctx.env} 환경이 내일(${ctx.expires.slice(0, 10)}) 만료됩니다. 연장하거나 내리세요(비용이 계속 듭니다).`,
        },
      });
    }
  }
}
