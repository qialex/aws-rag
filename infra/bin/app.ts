#!/usr/bin/env node
import "source-map-support/register"
import * as cdk from "aws-cdk-lib"
import { AppStack } from "../stacks/app.stack"
import { MonitoringStack } from "../stacks/monitoring.stack"

const app = new cdk.App()

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? "eu-central-1",
}

const appStack = new AppStack(app, "MyApp", {
  env,
  tags: { Project: "myapp", ManagedBy: "cdk" },
})

new MonitoringStack(app, "MyAppMonitoring", {
  env,
  alertEmail: process.env.ALERT_EMAIL ?? "ops@myapp.com",
  ecsServiceName: "MyApp-Api",
  ecsClusterName: "MyApp-Cluster",
  dbInstanceId: "MyApp-Postgres",
  tags: { Project: "myapp", ManagedBy: "cdk" },
})

