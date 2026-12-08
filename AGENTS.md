# Agent notes

## What this repository is

This repository is a reference architecture: the source code that accompanies the AWS Security Blog post [How to implement HttpOnly cookie authentication in Amazon API Gateway](https://aws.amazon.com/blogs/security/reduce-risk-by-implementing-httponly-cookie-authentication-in-amazon-api-gateway/). Readers arrive from the post and deploy the code in their own AWS account by following the README. The tests and CI exist to keep the dependencies current and to make small refactors safe; they are not part of what the post teaches.

- Keep `lib/` and `src/` simple and close to the post. Don't add features, abstractions or AWS services that the post doesn't explain.
- The Lambda functions in `src/` are plain CommonJS JavaScript, each with its own `package.json`, like the code in the post. Don't convert them to TypeScript or bundle them.
- Handlers stay `async` with at most two parameters, `(event, context)`. The Lambda Node.js runtimes from 24 on don't support callback-style handlers, and they treat a handler with a third parameter as one, even if it is `async`. The tests call the handlers directly, so they wouldn't catch that.
- The post links to the README. When a change affects what readers do or see, update the README in the same change. That includes the deployment steps, the `AppURL` and `SigninURL` stack outputs, the `HttpOnlyCookie` user pool name and the `Hello from Lambda!` message.
- The repository is public. Don't commit credentials, real AWS account IDs, or links that only work inside a company network.

## Never deploy

The maintainers don't deploy this project, so there is no running environment to update. The deployment and tear-down steps in the README are for readers who try the solution in their own AWS account.

- Don't run `npm run deploy`, `cdk bootstrap`, `cdk deploy` or `cdk destroy`, and don't list a deployment as a follow-up step.
- CI and the tests must not deploy anything either. They only synthesize, and CI has no AWS credentials. Don't add a deploy step, tests against a deployed stack, or AWS credentials to the workflows.
- Prove infrastructure behaviour offline, by synthesizing the app and asserting on the template.

## Layout

- `bin/api-gw-http-only-cookie-auth.ts` creates the CDK app, and `lib/api-gw-http-only-cookie-auth-stack.ts` defines the whole stack. The `getProtectedResource` mock backend is inline code in the stack.
- `src/oAuth2Callback` and `src/oAuth2Authorizer` are separate npm packages with their own lockfiles. A deployment uploads each directory as it is, including its `node_modules`, so a Lambda dependency belongs in that directory's `package.json`. Don't move Lambda dependencies to the root or switch to npm workspaces.
- `test/` holds the Jest tests, and `test/support/` the helpers they share. The README's "Automated tests" section says what each test file covers.

## Verify changes

- `npm run predeploy` installs the root and Lambda dependencies. It only installs; npm also runs it before `npm run deploy`.
- Before you finish, run `npm run format:check`, `npm run lint`, `npm run typecheck` and `npm test -- --coverage`, as CI does. Coverage below 100% of `lib/` and the Lambda handlers fails. `npm run format` fixes the formatting.
- The pre-commit hook runs the formatting check, lint and tests. Don't skip it with `--no-verify` unless the maintainer asks you to.
- To synthesize the whole app without the CDK CLI or any AWS call, run `CDK_OUTDIR="$(mktemp -d)" npx ts-node --prefer-ts-exts bin/api-gw-http-only-cookie-auth.ts`.

## Changing the stack

- Keep the stack environment-agnostic, with no `env` and no context lookups, so it synthesizes without AWS credentials.
- Synthesis must be deterministic: no random values or timestamps. A value that changes on every synth changes the resource on every deploy. For the Cognito domain, that made every redeploy fail, because a user pool can have only one prefix domain. A stack test synthesizes twice and compares the templates.
- Construct IDs become CloudFormation logical IDs. Renaming a construct replaces the resource on the reader's next deploy, and for the user pool that deletes its users. The tests find resources by their properties, so they don't catch a rename.
- The tests pin security-relevant choices: the cookie attributes (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`), the authorization code grant as the only OAuth flow, a public app client without a secret, no self sign-up, a public `/oauth2/callback` route, and a Lambda authorizer on `/` that runs on every request (no identity source, caching off). If a change makes one of these tests fail, ask the maintainer instead of updating the test.
- Change the Node.js major version in all of these places together: the Lambda runtime in the stack, the `nodejs<version>.x` expectation in `test/stack.test.ts`, `.nvmrc` (which CI uses) and the `@types/node` range. `test/app.test.ts` fails if the runtime, `.nvmrc` and `@types/node` differ.

## Tests

- Tests stay offline and connect only to 127.0.0.1. The authorizer tests preload the JWKS and make any JWKS download fail, and the flow test's stand-in token endpoint listens on 127.0.0.1.
- Load a Lambda handler fresh with `jest.isolateModules`, and resolve its dependencies from its own directory, as the helpers in `test/support/` do.
- Don't add snapshot tests. The Lambda code asset hashes change with every dependency update, so a snapshot would fail every Dependabot pull request.
- Dependabot's minor and patch updates merge without review, so a dependency update that changes behaviour has to make a test fail.

## Dependencies

- Dependabot (`.github/dependabot.yml`) proposes updates every week, each release at least 7 days old. Minor and patch npm updates merge automatically once the Test, Lint and Dependency review checks pass. Major updates and GitHub Actions updates are merged by hand.
- When you add or upgrade a dependency by hand, pick a release that is at least 7 days old too, unless it fixes a security advisory.
- TypeScript stays on 6.x, because ts-jest, ts-node and typescript-eslint don't support TypeScript 7. Dependabot ignores TypeScript major updates, and also `@types/node` majors, which follow the Lambda runtime.
- Update `aws-cdk` (the CLI) and `aws-cdk-lib` together: an older CLI can't read what a newer `aws-cdk-lib` synthesizes. The CDK CLI synth step in CI checks this.
- Prettier is pinned to an exact version, because even a patch release can format differently.
- The `overrides` in `package.json` patch advisories in Jest's dependencies. After changing them, check that `npm ls --all` exits 0. npm can keep a stale nested copy in `package-lock.json`, which then has to be removed by hand. Dependencies bundled inside `aws-cdk-lib` can't be overridden; their advisories clear when `aws-cdk-lib` updates.

## CI and commits

- The repository ruleset "Require CI on main" requires the checks named Test, Lint and Dependency review. Renaming one of these jobs in `.github/workflows/ci.yml` blocks every merge until the ruleset is updated.
- In the workflows, pin each action to a full commit SHA with its version in a comment, keep `permissions` minimal, set `persist-credentials: false` on checkout, and don't use `pull_request_target`.
- Commit messages follow Conventional Commits with a capitalized description, for example `fix(deps): Patch the follow-redirects advisory` or `test: Add the flow test`.
