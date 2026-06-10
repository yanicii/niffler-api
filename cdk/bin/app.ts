import * as cdk from 'aws-cdk-lib';

import { NifflerApiStack } from '../lib/niffler-api-stack';

const app = new cdk.App();

const stage = app.node.tryGetContext('stage') ?? 'dev';

new NifflerApiStack(app, `NifflerApi-${stage}`, {
  stage,
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'eu-central-1',
  },
});
