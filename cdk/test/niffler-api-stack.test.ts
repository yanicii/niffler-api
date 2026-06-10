import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';

import { NifflerApiStack } from '../lib/niffler-api-stack';

function synth(stage = 'dev'): Template {
  const app = new cdk.App();
  const stack = new NifflerApiStack(app, 'TestStack', {
    stage,
    env: { account: '111111111111', region: 'eu-central-1' },
  });
  return Template.fromStack(stack);
}

describe('NifflerApiStack', () => {
  test('Given any stage, when synthesizing, then it creates two Lambdas and a REST API', () => {
    const template = synth();

    template.resourceCountIs('AWS::Lambda::Function', 2);
    template.resourceCountIs('AWS::ApiGateway::RestApi', 1);
  });

  test('Given the API, then POST /scrape and POST /scrape-slim require an API key', () => {
    const template = synth();

    const postMethods = template.findResources('AWS::ApiGateway::Method', {
      Properties: { HttpMethod: 'POST', ApiKeyRequired: true },
    });
    expect(Object.keys(postMethods)).toHaveLength(2);
  });

  test('Given the API, then an API key is attached through a usage plan', () => {
    const template = synth();

    template.resourceCountIs('AWS::ApiGateway::ApiKey', 1);
    template.resourceCountIs('AWS::ApiGateway::UsagePlan', 1);
    template.resourceCountIs('AWS::ApiGateway::UsagePlanKey', 1);
  });

  test('Given the Puppeteer function, then it uses the Chromium Lambda layer', () => {
    const template = synth();

    const layered = template.findResources('AWS::Lambda::Function', {
      Properties: {
        Layers: Match.arrayWith(['arn:aws:lambda:eu-central-1:764866452798:layer:chrome-aws-lambda:50']),
      },
    });
    expect(Object.keys(layered)).toHaveLength(1);
  });

  test('Given a stage, then the API deployment stage is named after it', () => {
    const template = synth('prod');

    template.hasResourceProperties('AWS::ApiGateway::Stage', {
      StageName: 'prod',
    });
  });

  test('Given the functions, then their logs are retained for three months', () => {
    const template = synth();

    const groups = template.findResources('AWS::Logs::LogGroup', {
      Properties: { RetentionInDays: 90 },
    });
    expect(Object.keys(groups)).toHaveLength(2);
  });

  test('Given the functions, then they may send mail via SES', () => {
    const template = synth();

    const policies = template.findResources('AWS::IAM::Policy', {
      Properties: {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({ Action: ['ses:SendEmail', 'ses:SendRawEmail'] }),
          ]),
        }),
      },
    });
    expect(Object.keys(policies)).toHaveLength(2);
  });
});
