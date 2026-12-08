# How to implement HttpOnly cookie authentication in Amazon API Gateway

This repository contains accompanying source code for the AWS Blog post, [How to implement HttpOnly cookie authentication in Amazon API Gateway](https://aws.amazon.com/blogs/security/reduce-risk-by-implementing-httponly-cookie-authentication-in-amazon-api-gateway/). Read the blog for more information on architecture & concept. This repository only contains automated tools to easily deploy the solution.

## Pre-requisites

- You should have level 200-300 know-how on the [OAuth2 protocol](https://oauth.net/2/).
- You should have the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-chap-getting-started.html) installed & [configured](https://docs.aws.amazon.com/cli/latest/userguide/cli-chap-configure.html).
- Download & install [NodeJS](https://nodejs.org/en/download/)

## Deployment

You are going to use [AWS Cloud Development Kit](https://docs.aws.amazon.com/cdk/v2/guide/getting_started.html) to deploy the solution with infrastructure as code. Follow the following steps to deploy the solution.

Open a terminal & clone this repository:

```
$ git clone https://github.com/aws-samples/api-gw-http-only-cookie-auth.git
```

Go into the cloned folder:

```
$ cd ./api-gw-http-only-cookie-auth
```

Run the deployment script and follow the on-screen quesetions:

```
$ npm run deploy
```

_...Wait until the script finishes & all resources are deployed..._

You should get the relevant URL's from the output. Note down those URL's. The output looks something like this:

```
Outputs:
ApiGwHttpOnlyCookieAuthStack.AppURL = https://1234567890.execute-api.eu-central-1.amazonaws.com
ApiGwHttpOnlyCookieAuthStack.SigninURL = https://http-only-cookie-1234567890-abcd-efgh-ijkl-1234567890.auth.eu-central-1.amazoncognito.com/login?client_id=1234567890&response_type=code&redirect_uri=https://1234567890.execute-api.eu-central-1.amazonaws.com/oauth2/callback
```

Create test user:

1. Navigate to the [Amazon Cognito](https://console.aws.amazon.com/cognito/home) console and choose **HttpOnlyCookie**.
1. Under **Users** choose **Create user**.
1. For **User name** enter any user name you like.
1. For **Email address** enter any email you like.

> Note: For this tutorial you don’t need to send out actual emails. That’s why the email does not need to actually exist.

5. Choose **Mark email address as verified**.
6. For **password** enter a password you can remember (or even better: use a password generator).
7. Remember the **email** and **password** for later use.
8. Choose **Create user**.

<img width="600" alt="Create user" src="https://user-images.githubusercontent.com/7549295/186923156-e81aa0aa-520b-4e6e-a3ea-90233b06eee5.png">

That's it 🎉

## Testing

Now that you have all components in place, you can test your OAuth2 Flow:

1. Paste in your `SigninURL` (from above) in a browser.
2. In the newly opened browser tab, open [your developer tools](https://balsamiq.com/support/faqs/browserconsole/), so you can inspect the network requests.
3. Login with your Email & password.
4. Now you’ll see your `Hello from Lambda` message.

How do you know that the cookie was accurately set?
Check your browser network tab in the browser developer settings. You’ll see the `/oauth2/callback` request which looks like this:

<img width="600" alt="Callback network request" src="https://user-images.githubusercontent.com/7549295/186917482-dd368520-17be-4ca7-afc3-84626b60e15b.png">

As you can see the response headers include a `Set-Cookie` header as is specified in the `oAuth2Callback` Lambda function. This ensures that your OAuth2 access token is set as a HttpOnly cookie in the browser & access is prohibited from any client-side code.

Also, you can inspect the cookie in the browser cookie storage:

<img width="600" alt="Cookie storage" src="https://user-images.githubusercontent.com/7549295/186917664-1d1e82f7-a5cc-45f1-8f2f-75e3aab0ca25.png">

> Note: In case you want to retry the authentication: Navigate in your browser to the base URL of Amazon Cognito & clear all site data in the browser developer tools. Do the same for your API Gateway website. Now you can restart the test with a clean state.

When inspecting the HTTP request your browser makes in the developer tools you can see why authentication works. The HttpOnly cookie is automatically attached to every request:

<img width="600" alt="Browser requests include HttpOnly cookies" src="https://user-images.githubusercontent.com/7549295/186919707-8f49a8b9-6bf6-4702-8698-c4170c69cdec.png">

To verify that the `oAuth2Authorizer` Lambda function works correctly you need to paste the `AppURL` (from above) in an incognito window. Incognito windows do not share the cookie store with your browser session. That’s why you see a `{"message":"Forbidden"}` error message with HTTP response code `403 – Forbidden`.

You did it 🎉

### Automated tests

The automated tests run offline and need no AWS credentials:

```bash
npm run predeploy        # installs root and Lambda dependencies
npm test                 # runs all tests
npm run typecheck        # type-checks the TypeScript code
npm test -- --coverage   # runs all tests and enforces 100% coverage, as CI does
npm run lint             # lints with ESLint
npm run format           # formats with Prettier (npm run format:check only checks)
```

- `test/stack.test.ts` checks the CloudFormation template that the CDK stack produces.
- `test/oAuth2Callback.test.ts` and `test/oAuth2Authorizer.test.ts` test the two Lambda functions. The authorizer tests verify real JWTs, signed with a key generated for the test run.
- `test/flow.test.ts` runs the OAuth2 flow and the authentication check together. The callback exchanges the code over HTTP with a local stand-in for the Cognito token endpoint, and the authorizer verifies the cookie that the callback set.
- `test/app.test.ts` synthesizes the whole app the way the CDK CLI does. It runs each Lambda function's code in a separate Node.js process to check that the code asset contains all of its dependencies. It also checks that `.nvmrc` names the Node.js version of the Lambda runtime.

`npm install` also installs a Git pre-commit hook (from `.githooks/`) that checks formatting and lint and runs the tests before every commit. It is linked into `.git/hooks/` and does not change `core.hooksPath`. To skip it once, use `git commit --no-verify`.

### Continuous integration

The [CI workflow](.github/workflows/ci.yml) runs on every push to `main` and on every pull request. The Test job installs the dependencies from the lockfiles, verifies their registry signatures, type-checks, runs the tests with coverage, and synthesizes the app with the CDK CLI version from `package.json`. The Lint job checks formatting and runs ESLint. On pull requests, [dependency review](https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/about-dependency-review) fails if the change adds a dependency version with a known vulnerability.

[Dependabot](.github/dependabot.yml) proposes version updates every week for the npm packages in the root and in both Lambda directories, and for the GitHub Actions in the workflows. Minor and patch updates arrive as one pull request per directory, once a release is a week old. Prettier gets its own pull request, because a new version can change the formatting.

For minor and patch updates of npm packages, the [auto-merge workflow](.github/workflows/dependabot-auto-merge.yml) turns on GitHub's auto-merge. A repository ruleset on `main` requires the Test, Lint and Dependency review checks, so GitHub merges only once they pass. Major updates and GitHub Actions updates are merged by hand.

## Tear down

Don’t forget to delete all unwanted resources to avoid costs. Simply run at the root of your project:

```
npx cdk destroy
```

## Security

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the LICENSE file.
