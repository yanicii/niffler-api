import { CfnOutput, Duration, Stack, StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as path from 'path';

import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';

export interface NifflerApiStackProps extends StackProps {
  stage: string;
}

export class NifflerApiStack extends Stack {
  public readonly apiUrl: CfnOutput;

  public constructor(scope: Construct, id: string, props: NifflerApiStackProps) {
    super(scope, id, props);

    const projectRoot = path.resolve(__dirname, '..', '..');

    const scrapeHandler = new lambdaNodejs.NodejsFunction(this, 'ScrapeHandler', {
      entry: path.join(projectRoot, 'src', 'niffler-api', 'lambda.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      memorySize: 2048,
      timeout: Duration.seconds(20),
      logGroup: new logs.LogGroup(this, 'ScrapeHandlerLogs', {
        retention: logs.RetentionDays.THREE_MONTHS,
      }),
      depsLockFilePath: path.join(projectRoot, 'src', 'niffler-api', 'package-lock.json'),
      bundling: {
        minify: false,
        sourceMap: true,
        target: 'node22',
        tsconfig: path.join(projectRoot, 'tsconfig.json'),
        // @sparticuz/chromium ships a ~50MB Chromium binary and resolves it by
        // relative path, so it must NOT be bundled by esbuild. `nodeModules`
        // installs it into the function package so the binary is present at
        // runtime (replaces the old pinned Chromium Lambda layer).
        // puppeteer-extra-plugin-stealth lazy-loads its evasion modules via
        // dynamic require(), which esbuild cannot statically resolve — keep it
        // (and puppeteer-extra) external so the real package tree is installed.
        nodeModules: [
          '@sparticuz/chromium',
          'puppeteer-extra',
          'puppeteer-extra-plugin-stealth',
        ],
      },
    });

    const slimScrapeHandler = new lambdaNodejs.NodejsFunction(this, 'SlimScrapeHandler', {
      entry: path.join(projectRoot, 'src', 'niffler-api-slim', 'lambda.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      memorySize: 2048,
      timeout: Duration.seconds(20),
      logGroup: new logs.LogGroup(this, 'SlimScrapeHandlerLogs', {
        retention: logs.RetentionDays.THREE_MONTHS,
      }),
      depsLockFilePath: path.join(projectRoot, 'src', 'niffler-api-slim', 'package-lock.json'),
      bundling: {
        minify: false,
        sourceMap: true,
        target: 'node22',
        tsconfig: path.join(projectRoot, 'tsconfig.json'),
      },
    });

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

    // Stage-suffixed key name so dev and prod keys never collide.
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
