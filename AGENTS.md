# Agent notes

## This project is not deployed

This repository is a reference architecture: the source code that accompanies the AWS Security Blog post [How to implement HttpOnly cookie authentication in Amazon API Gateway](https://aws.amazon.com/blogs/security/reduce-risk-by-implementing-httponly-cookie-authentication-in-amazon-api-gateway/). The maintainers don't deploy it, so there is no running environment to update. The deployment and tear-down steps in the README are for readers who try the solution in their own AWS account.

- Don't run `npm run deploy`, `cdk bootstrap`, `cdk deploy` or `cdk destroy`, and don't list a deployment as a follow-up step.
- CI and the tests must not deploy anything either. They only synthesize, and CI has no AWS credentials. Don't add a deploy step, tests against a deployed stack, or AWS credentials to the workflows.
- Verify changes offline. `npm run predeploy` installs the root and Lambda dependencies. `npm test` runs all tests without AWS credentials: the CDK stack, both Lambda functions, the local end-to-end flow, and a synthesis of the whole app. CI (`.github/workflows/ci.yml`) also runs `npm run typecheck`, `npm test -- --coverage` (which fails below 100% coverage), `npm run lint` and `npm run format:check`. Run `npm run format` before committing.
- Change the Node.js major version in all of these places together: the Lambda runtime in the stack, the `nodejs<version>.x` expectation in `test/stack.test.ts`, `.nvmrc` (which CI uses) and the `@types/node` range. `test/app.test.ts` fails if the runtime, `.nvmrc` and `@types/node` differ.
- To synthesize the whole app without the CDK CLI or any AWS call, run `CDK_OUTDIR="$(mktemp -d)" npx ts-node --prefer-ts-exts bin/api-gw-http-only-cookie-auth.ts`.
