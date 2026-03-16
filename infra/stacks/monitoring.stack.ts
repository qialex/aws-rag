import * as cdk from "aws-cdk-lib"
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch"
import * as actions from "aws-cdk-lib/aws-cloudwatch-actions"
import * as sns from "aws-cdk-lib/aws-sns"
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions"
import * as logs from "aws-cdk-lib/aws-logs"
import { Construct } from "constructs"

interface MonitoringStackProps extends cdk.StackProps {
  alertEmail: string
  ecsServiceName: string
  ecsClusterName: string
  dbInstanceId: string
}

export class MonitoringStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: MonitoringStackProps) {
    super(scope, id, props)

    // ─── SNS Topic for alerts ───────────────────────────────────────────────
    const alertTopic = new sns.Topic(this, "AlertTopic", {
      displayName: "MyApp Alerts",
    })
    alertTopic.addSubscription(
      new subscriptions.EmailSubscription(props.alertEmail)
    )

    // ─── ECS Alarms ─────────────────────────────────────────────────────────
    const cpuAlarm = new cloudwatch.Alarm(this, "EcsCpuHigh", {
      alarmDescription: "ECS CPU > 80% for 5 minutes",
      metric: new cloudwatch.Metric({
        namespace: "AWS/ECS",
        metricName: "CPUUtilization",
        dimensionsMap: {
          ClusterName: props.ecsClusterName,
          ServiceName: props.ecsServiceName,
        },
        statistic: "Average",
        period: cdk.Duration.minutes(1),
      }),
      threshold: 80,
      evaluationPeriods: 5,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    })
    cpuAlarm.addAlarmAction(new actions.SnsAction(alertTopic))

    const memAlarm = new cloudwatch.Alarm(this, "EcsMemHigh", {
      alarmDescription: "ECS Memory > 85% for 5 minutes",
      metric: new cloudwatch.Metric({
        namespace: "AWS/ECS",
        metricName: "MemoryUtilization",
        dimensionsMap: {
          ClusterName: props.ecsClusterName,
          ServiceName: props.ecsServiceName,
        },
        statistic: "Average",
        period: cdk.Duration.minutes(1),
      }),
      threshold: 85,
      evaluationPeriods: 5,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    })
    memAlarm.addAlarmAction(new actions.SnsAction(alertTopic))

    // ─── RDS Alarms ──────────────────────────────────────────────────────────
    const dbConnectionsAlarm = new cloudwatch.Alarm(this, "DbConnectionsHigh", {
      alarmDescription: "RDS connections > 80",
      metric: new cloudwatch.Metric({
        namespace: "AWS/RDS",
        metricName: "DatabaseConnections",
        dimensionsMap: { DBInstanceIdentifier: props.dbInstanceId },
        statistic: "Average",
        period: cdk.Duration.minutes(1),
      }),
      threshold: 80,
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    })
    dbConnectionsAlarm.addAlarmAction(new actions.SnsAction(alertTopic))

    const dbCpuAlarm = new cloudwatch.Alarm(this, "DbCpuHigh", {
      alarmDescription: "RDS CPU > 75%",
      metric: new cloudwatch.Metric({
        namespace: "AWS/RDS",
        metricName: "CPUUtilization",
        dimensionsMap: { DBInstanceIdentifier: props.dbInstanceId },
        statistic: "Average",
        period: cdk.Duration.minutes(5),
      }),
      threshold: 75,
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    })
    dbCpuAlarm.addAlarmAction(new actions.SnsAction(alertTopic))

    // ─── Log Groups ──────────────────────────────────────────────────────────
    new logs.LogGroup(this, "ApiLogs", {
      logGroupName: "/myapp/api",
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    })

    new logs.LogGroup(this, "WorkerLogs", {
      logGroupName: "/myapp/worker",
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    })

    // ─── Dashboard ───────────────────────────────────────────────────────────
    new cloudwatch.Dashboard(this, "AppDashboard", {
      dashboardName: "MyApp",
      widgets: [
        [
          new cloudwatch.GraphWidget({
            title: "ECS CPU & Memory",
            left: [
              new cloudwatch.Metric({
                namespace: "AWS/ECS",
                metricName: "CPUUtilization",
                dimensionsMap: {
                  ClusterName: props.ecsClusterName,
                  ServiceName: props.ecsServiceName,
                },
                statistic: "Average",
              }),
            ],
            right: [
              new cloudwatch.Metric({
                namespace: "AWS/ECS",
                metricName: "MemoryUtilization",
                dimensionsMap: {
                  ClusterName: props.ecsClusterName,
                  ServiceName: props.ecsServiceName,
                },
                statistic: "Average",
              }),
            ],
            width: 12,
          }),
          new cloudwatch.GraphWidget({
            title: "RDS Connections & CPU",
            left: [
              new cloudwatch.Metric({
                namespace: "AWS/RDS",
                metricName: "DatabaseConnections",
                dimensionsMap: { DBInstanceIdentifier: props.dbInstanceId },
                statistic: "Average",
              }),
            ],
            right: [
              new cloudwatch.Metric({
                namespace: "AWS/RDS",
                metricName: "CPUUtilization",
                dimensionsMap: { DBInstanceIdentifier: props.dbInstanceId },
                statistic: "Average",
              }),
            ],
            width: 12,
          }),
        ],
        [
          new cloudwatch.AlarmStatusWidget({
            title: "Alarm Status",
            alarms: [cpuAlarm, memAlarm, dbConnectionsAlarm, dbCpuAlarm],
            width: 24,
          }),
        ],
      ],
    })
  }
}
