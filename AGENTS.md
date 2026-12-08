# Agent notes

## This project is not deployed

This repository is a reference architecture: the source code that accompanies the AWS Security Blog post [How to implement HttpOnly cookie authentication in Amazon API Gateway](https://aws.amazon.com/blogs/security/reduce-risk-by-implementing-httponly-cookie-authentication-in-amazon-api-gateway/). The maintainers don't deploy it, so there is no running environment to update. The deployment and tear-down steps in the README are for readers who try the solution in their own AWS account.

- Don't run `npm run deploy`, `cdk bootstrap`, `cdk deploy` or `cdk destroy`, and don't list a deployment as a follow-up step.
- Verify changes offline. `npm run predeploy` installs the root and Lambda dependencies, and `npm test` runs the unit tests for the CDK stack and both Lambda functions without AWS credentials.
- To synthesize the whole app without the CDK CLI or any AWS call, run `CDK_OUTDIR="$(mktemp -d)" npx ts-node --prefer-ts-exts bin/api-gw-http-only-cookie-auth.ts`.
