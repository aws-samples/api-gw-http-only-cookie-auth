import { execFileSync, execSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/**
 * Synthesizes the whole app the way the CDK CLI does: it runs the `app` command from cdk.json
 * with CDK_OUTDIR set to a temporary directory. That needs no AWS credentials and makes no AWS calls.
 * Unlike the stack tests, this covers bin/ and the Lambda code assets that a deployment uploads.
 */

const ROOT = path.join(__dirname, "..");
const STACK = "ApiGwHttpOnlyCookieAuthStack";

/** Environment for loading the handlers; the authorizer validates USER_POOL_ID at cold start. */
const LAMBDA_ENV = { USER_POOL_ID: "us-east-1_TestPool1", CLIENT_ID: "test-client-id" };

/**
 * Loads the handler (for example `index.handler`) from the current directory, invokes it with
 * the event, and prints the result and any loaded module from outside the directory as the last line.
 */
const RUNNER = `
const [handlerSpec, event] = process.argv.slice(1);
const dot = handlerSpec.lastIndexOf(".");
const handler = require("./" + handlerSpec.slice(0, dot))[handlerSpec.slice(dot + 1)];
Promise.resolve(handler(JSON.parse(event))).then((result) => {
  const outside = Object.keys(require.cache).filter((file) => !file.startsWith(process.cwd() + require("path").sep));
  process.stdout.write("\\n" + JSON.stringify({ result, outside }));
});
`;

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));

/** The AWS::Lambda::Function properties that these tests read */
interface FunctionProperties {
  FunctionName: string;
  Handler: string;
  Runtime: string;
  /** S3Key for a code asset, ZipFile for inline code */
  Code: { S3Key?: string; ZipFile?: string };
}

type Template = { Resources: Record<string, { Type: string; Properties: unknown }> };

/** Runs the handler in a new Node.js process from `dir` with only `env`, similar to a Lambda cold start. */
function invoke(dir: string, handler: string, event: unknown, env: Record<string, string> = {}) {
  const stdout = execFileSync(process.execPath, ["-e", RUNNER, handler, JSON.stringify(event)], {
    cwd: dir,
    env,
    encoding: "utf8",
  });
  return JSON.parse(stdout.trim().split("\n").pop()!);
}

describe("CDK app", () => {
  let outdir: string;
  /** Properties of each AWS::Lambda::Function, by FunctionName */
  let functions: Record<string, FunctionProperties>;
  let fileAssets: Record<string, { source: { path: string }; destinations: Record<string, { objectKey: string }> }>;

  beforeAll(() => {
    // realpath: module paths in require.cache are real paths (on macOS the temp dir is a symlink)
    outdir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cdk-app-test-")));
    execSync(readJson(path.join(ROOT, "cdk.json")).app, {
      cwd: ROOT,
      env: { ...process.env, CDK_OUTDIR: outdir },
      stdio: "pipe",
    });
    const template: Template = readJson(path.join(outdir, `${STACK}.template.json`));
    functions = Object.fromEntries(
      Object.values(template.Resources)
        .filter((resource) => resource.Type === "AWS::Lambda::Function")
        .map((resource) => resource.Properties as FunctionProperties)
        .map((properties) => [properties.FunctionName, properties]),
    );
    fileAssets = readJson(path.join(outdir, `${STACK}.assets.json`)).files;
  }, 120_000);

  /** The staged asset directory that a deployment zips and uploads as the function's code. */
  function assetDir(functionName: string) {
    const { S3Key } = functions[functionName].Code;
    const asset = Object.values(fileAssets).find((a) =>
      Object.values(a.destinations).some((destination) => destination.objectKey === S3Key),
    );
    expect(asset).toBeDefined();
    return path.join(outdir, asset!.source.path);
  }

  test("synthesizes the stack with its three functions", () => {
    expect(readJson(path.join(outdir, "manifest.json")).artifacts[STACK]).toMatchObject({
      type: "aws:cloudformation:stack",
    });
    expect(Object.keys(functions).sort()).toEqual(["getProtectedResource", "oAuth2Authorizer", "oAuth2Callback"]);
  });

  test.each<[string, unknown, unknown]>([
    ["oAuth2Callback", { queryStringParameters: {} }, { statusCode: 400, body: "code query param required" }],
    ["oAuth2Authorizer", { version: "2.0", type: "REQUEST", routeKey: "GET /" }, { isAuthorized: false }],
  ])("the %s code asset runs with only the files it contains", (functionName, event, expected) => {
    const { result, outside } = invoke(assetDir(functionName), functions[functionName].Handler, event, LAMBDA_ENV);
    expect(result).toEqual(expected);
    // Every module, including the dependencies, came from the asset itself
    expect(outside).toEqual([]);
  });

  test("the inline getProtectedResource code returns the hello message", () => {
    const { Code, Handler } = functions.getProtectedResource;
    // CloudFormation stores inline (ZipFile) code for Node.js functions as index.js
    const dir = fs.mkdtempSync(path.join(outdir, "inline-"));
    fs.writeFileSync(path.join(dir, "index.js"), Code.ZipFile!);
    expect(invoke(dir, Handler, {}).result).toEqual({ statusCode: 200, body: JSON.stringify("Hello from Lambda!") });
  });

  test("CI and local development use the Node.js major version of the Lambda runtime", () => {
    // .nvmrc selects the Node.js version for CI (actions/setup-node) and for nvm users
    const major = /^v?(\d+)/.exec(fs.readFileSync(path.join(ROOT, ".nvmrc"), "utf8").trim())?.[1];
    expect(major).toBeDefined();
    const runtimes = new Set(Object.values(functions).map((fn) => fn.Runtime));
    expect([...runtimes]).toEqual([`nodejs${major}.x`]);
    // @types/node describes the Node.js APIs available at runtime
    expect(readJson(path.join(ROOT, "package.json")).devDependencies["@types/node"]).toMatch(
      new RegExp(`^\\D*${major}\\.`),
    );
  });
});
