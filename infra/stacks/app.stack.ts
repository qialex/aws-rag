import * as cdk from "aws-cdk-lib"
import * as ec2 from "aws-cdk-lib/aws-ec2"
import * as ecs from "aws-cdk-lib/aws-ecs"
import * as ecsPatterns from "aws-cdk-lib/aws-ecs-patterns"
import * as rds from "aws-cdk-lib/aws-rds"
import * as elasticache from "aws-cdk-lib/aws-elasticache"
import * as s3 from "aws-cdk-lib/aws-s3"
import * as ses from "aws-cdk-lib/aws-ses"
import * as iam from "aws-cdk-lib/aws-iam"
import * as ecr from "aws-cdk-lib/aws-ecr"
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager"
import { Construct } from "constructs"

export class AppStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props)

    // ─── VPC ─────────────────────────────────────────────────────────────────
    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 2,
      natGateways: 1,           // 1 NAT saves cost vs 1-per-AZ
      subnetConfiguration: [
        { name: "Public",  subnetType: ec2.SubnetType.PUBLIC,           cidrMask: 24 },
        { name: "Private", subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
      ],
    })

    // ─── S3 ──────────────────────────────────────────────────────────────────
    const documentsBucket = new s3.Bucket(this, "DocumentsBucket", {
      bucketName: `myapp-documents-${this.account}`,
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      lifecycleRules: [{
        expiration: cdk.Duration.days(365),   // auto-delete after 1 year
      }],
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    })

    // ─── RDS (PostgreSQL + pgvector) ─────────────────────────────────────────
    const dbSecret = new secretsmanager.Secret(this, "DbSecret", {
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ username: "myapp" }),
        generateStringKey: "password",
        excludePunctuation: true,
      },
    })

    const db = new rds.DatabaseInstance(this, "Postgres", {
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_16,
      }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T3, ec2.InstanceSize.SMALL),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      credentials: rds.Credentials.fromSecret(dbSecret),
      databaseName: "myapp",
      storageEncrypted: true,
      multiAz: false,           // enable for production HA
      backupRetention: cdk.Duration.days(7),
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    })

    // ─── ElastiCache (Redis) ──────────────────────────────────────────────────
    const cacheSubnetGroup = new elasticache.CfnSubnetGroup(this, "CacheSubnets", {
      description: "Redis subnet group",
      subnetIds: vpc.privateSubnets.map((s) => s.subnetId),
    })

    const cacheSecurityGroup = new ec2.SecurityGroup(this, "CacheSG", {
      vpc,
      description: "Redis security group",
    })

    const cache = new elasticache.CfnReplicationGroup(this, "Redis", {
      replicationGroupDescription: "myapp-redis",
      numCacheClusters: 1,
      cacheNodeType: "cache.t3.micro",
      engine: "redis",
      engineVersion: "7.1",
      cacheSubnetGroupName: cacheSubnetGroup.ref,
      securityGroupIds: [cacheSecurityGroup.securityGroupId],
      atRestEncryptionEnabled: true,
      transitEncryptionEnabled: true,
    })

    // ─── ECS Cluster ──────────────────────────────────────────────────────────
    const cluster = new ecs.Cluster(this, "Cluster", {
      vpc,
      containerInsights: true,
    })

    // ECR Repository for API Docker image
    const apiRepo = new ecr.Repository(this, "ApiRepo", {
      repositoryName: "myapp-api",
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    })

    // Secrets for runtime env
    const jwtSecret = new secretsmanager.Secret(this, "JwtSecret", {
      generateSecretString: {
        excludePunctuation: false,
        passwordLength: 64,
      },
    })

    // Task role — what the container is allowed to do
    const taskRole = new iam.Role(this, "TaskRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
    })
    documentsBucket.grantReadWrite(taskRole)
    dbSecret.grantRead(taskRole)
    jwtSecret.grantRead(taskRole)
    taskRole.addToPolicy(new iam.PolicyStatement({
      actions: ["ses:SendEmail", "ses:SendRawEmail"],
      resources: ["*"],
    }))

    // ─── Fargate Service ──────────────────────────────────────────────────────
    const apiService = new ecsPatterns.ApplicationLoadBalancedFargateService(this, "Api", {
      cluster,
      cpu: 512,
      memoryLimitMiB: 1024,
      desiredCount: 2,
      taskImageOptions: {
        image: ecs.ContainerImage.fromEcrRepository(apiRepo, "latest"),
        containerPort: 3001,
        taskRole,
        environment: {
          NODE_ENV: "production",
          AWS_REGION: this.region,
          S3_BUCKET: documentsBucket.bucketName,
        },
        secrets: {
          JWT_SECRET: ecs.Secret.fromSecretsManager(jwtSecret),
          DATABASE_URL: ecs.Secret.fromSecretsManager(dbSecret, "connectionString"),
        },
      },
      publicLoadBalancer: true,
    })

    // Allow API to reach Postgres
    db.connections.allowFrom(
      apiService.service,
      ec2.Port.tcp(5432),
      "API to Postgres"
    )

    // Allow API to reach Redis
    cacheSecurityGroup.addIngressRule(
      apiService.service.connections.securityGroups[0]!,
      ec2.Port.tcp(6379),
      "API to Redis"
    )

    // Auto-scaling
    const scaling = apiService.service.autoScaleTaskCount({ maxCapacity: 10 })
    scaling.scaleOnCpuUtilization("CpuScaling", {
      targetUtilizationPercent: 70,
    })

    // ─── Outputs ──────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "ApiUrl", {
      value: `http://${apiService.loadBalancer.loadBalancerDnsName}`,
    })
    new cdk.CfnOutput(this, "BucketName", {
      value: documentsBucket.bucketName,
    })
  }
}
