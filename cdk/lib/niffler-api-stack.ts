import { CfnOutput, Duration, Stack, StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as path from 'path';

import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';

// Public layer providing the headless Chromium binary consumed by
// @sparticuz/chromium (same ARN the serverless stack used).
const CHROMIUM_LAYER_ARN = 'arn:aws:lambda:eu-central-1:764866452798:layer:chrome-aws-lambda:50';

export interface NifflerApiStackProps extends StackProps {
  stage: string;
}

export class NifflerApiStack extends Stack {
  public readonly apiUrl: CfnOutput;

  public constructor(scope: Construct, id: string, props: NifflerApiStackProps) {
    super(scope, id, props);

    const projectRoot = path.resolve(__dirname, '..', '..');

    const sesSendPolicy = new iam.PolicyStatement({
      actions: ['ses:SendEmail', 'ses:SendRawEmail'],
      resources: ['*'],
    });

    const chromiumLayer = lambda.LayerVersion.fromLayerVersionArn(this, 'ChromiumLayer', CHROMIUM_LAYER_ARN);

    const scrapeHandler = new lambdaNodejs.NodejsFunction(this, 'ScrapeHandler', {
      entry: path.join(projectRoot, 'src', 'niffler-api', 'lambda.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      memorySize: 2048,
      timeout: Duration.seconds(20),
      logGroup: new logs.LogGroup(this, 'ScrapeHandlerLogs', {
        retention: logs.RetentionDays.THREE_MONTHS,
      }),
      layers: [chromiumLayer],
      depsLockFilePath: path.join(projectRoot, 'src', 'niffler-api', 'package-lock.json'),
      bundling: {
        minify: false,
        sourceMap: true,
        target: 'node20',
        tsconfig: path.join(projectRoot, 'tsconfig.json'),
        // Provided by the Chromium layer at runtime — must not be bundled.
        externalModules: ['chrome-aws-lambda', '@sparticuz/chromium'],
      },
    });
    scrapeHandler.addToRolePolicy(sesSendPolicy);

    const slimScrapeHandler = new lambdaNodejs.NodejsFunction(this, 'SlimScrapeHandler', {
      entry: path.join(projectRoot, 'src', 'niffler-api-slim', 'lambda.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      memorySize: 2048,
      timeout: Duration.seconds(20),
      logGroup: new logs.LogGroup(this, 'SlimScrapeHandlerLogs', {
        retention: logs.RetentionDays.THREE_MONTHS,
      }),
      depsLockFilePath: path.join(projectRoot, 'src', 'niffler-api-slim', 'package-lock.json'),
      bundling: {
        minify: false,
        sourceMap: true,
        target: 'node20',
        tsconfig: path.join(projectRoot, 'tsconfig.json'),
      },
    });
    slimScrapeHandler.addToRolePolicy(sesSendPolicy);

    // REST API (v1) instead of an HTTP API: the endpoints are private via
    // API Gateway API keys, which HTTP APIs do not support.
    const api = new apigateway.RestApi(this, 'RestApi', {
      restApiName: `niffler-api-${props.stage}`,
      deployOptions: { stageName: props.stage },
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: ['OPTIONS', 'POST'],
        allowHeaders: ['Content-Type', 'X-Api-Key', 'Authorization'],
        allowCredentials: false,
      },
    });

    api.root
      .addResource('scrape')
      .addMethod('POST', new apigateway.LambdaIntegration(scrapeHandler), { apiKeyRequired: true });
    api.root
      .addResource('scrape-slim')
      .addMethod('POST', new apigateway.LambdaIntegration(slimScrapeHandler), { apiKeyRequired: true });

    // Stage-suffixed key name so it cannot collide with the NIFFLER_API_KEY
    // the old serverless stack owns while both stacks coexist.
    const apiKey = api.addApiKey('ApiKey', { apiKeyName: `niffler-api-key-${props.stage}` });
    const usagePlan = api.addUsagePlan('UsagePlan', { name: `niffler-api-${props.stage}` });
    usagePlan.addApiKey(apiKey);
    usagePlan.addApiStage({ stage: api.deploymentStage });

    this.apiUrl = new CfnOutput(this, 'ApiUrl', { value: api.url });
    new CfnOutput(this, 'ApiKeyId', {
      value: apiKey.keyId,
      description: 'Fetch the key value with: aws apigateway get-api-key --api-key <id> --include-value',
    });
  }
}
