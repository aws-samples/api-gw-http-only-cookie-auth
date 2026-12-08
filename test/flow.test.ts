import * as http from "http";
import { AddressInfo } from "net";
import * as path from "path";
import { AuthorizerHandler, loadAuthorizer } from "./support/authorizer";
import { accessTokenClaims, CLIENT_ID, signJwt, USER_POOL_ID } from "./support/jwt";

/**
 * Runs both parts of the solution together, as in Figures 1 and 2 of the blog post, without AWS:
 * 1. OAuth2 flow: oAuth2Callback exchanges the authorization code at a local stand-in for the
 *    Cognito token endpoint over real HTTP (axios is not mocked), and sets the HttpOnly cookie.
 * 2. Authentication check: the cookie the browser sends back reaches oAuth2Authorizer the way
 *    API Gateway passes it (the payload format 2.0 `cookies` array), and aws-jwt-verify verifies it.
 * The stand-in listens on 127.0.0.1 only, and the authorizer's JWKS is preloaded.
 */

const CALLBACK_DIR = path.join(__dirname, "../src/oAuth2Callback");
const REDIRECT_URI = "https://abc123.execute-api.us-east-1.amazonaws.com/oauth2/callback";

type CallbackResponse = { statusCode: number; headers?: Record<string, string>; body?: string };

interface TokenRequest {
  method?: string;
  url?: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}

/** The part of a Set-Cookie header that a browser stores and sends back in its Cookie header. */
const cookiePair = (setCookie: string) => setCookie.split(";")[0].trim();

/** A request to the protected route, as API Gateway passes it to the Lambda authorizer. */
const protectedRouteRequest = (cookies: string[]) => ({
  version: "2.0",
  type: "REQUEST",
  routeKey: "GET /",
  rawPath: "/",
  cookies,
});

describe("OAuth2 flow and authentication check", () => {
  const originalEnv = process.env;
  let server: http.Server;
  let tokenEndpoint: string;
  let tokenRequests: TokenRequest[];
  let tokenResponse: { status: number; body: unknown };
  let callback: (event: unknown) => Promise<CallbackResponse>;
  let authorizer: AuthorizerHandler;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => (body += chunk));
      req.on("end", () => {
        tokenRequests.push({ method: req.method, url: req.url, headers: req.headers, body });
        res.writeHead(tokenResponse.status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(tokenResponse.body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    tokenEndpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/oauth2/token`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    tokenRequests = [];
    // Without proxy variables, so axios sends the token request straight to the local endpoint
    const env = Object.fromEntries(Object.entries(originalEnv).filter(([name]) => !/proxy/i.test(name)));
    process.env = { ...env, TOKEN_ENDPOINT: tokenEndpoint, CLIENT_ID, REDIRECT_URI };
    jest.isolateModules(() => {
      callback = require(CALLBACK_DIR).handler;
    });
    authorizer = loadAuthorizer({ USER_POOL_ID }).handler;
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  test("a user who signed in can call the protected route with the cookie the callback set", async () => {
    const accessToken = signJwt(accessTokenClaims());
    tokenResponse = {
      status: 200,
      body: {
        access_token: accessToken,
        id_token: "id",
        refresh_token: "refresh",
        token_type: "Bearer",
        expires_in: 3600,
      },
    };

    // Figure 1: after sign-in, Cognito redirects the browser to /oauth2/callback with a code
    const res = await callback({ queryStringParameters: { code: "auth-code-123" } });
    expect(res).toMatchObject({ statusCode: 302, headers: { Location: "/" } });

    // Figure 2: the browser sends the cookie with its next request to the protected route
    const cookie = cookiePair(res.headers!["Set-Cookie"]);
    expect(cookie).toBe(`accessToken=${accessToken}`);
    await expect(authorizer(protectedRouteRequest([cookie]))).resolves.toEqual({ isAuthorized: true });
  });

  test("the callback sends the token request as a form post from a public client", async () => {
    tokenResponse = { status: 200, body: { access_token: signJwt(accessTokenClaims()) } };
    await callback({ queryStringParameters: { code: "a&b=c d" } });

    expect(tokenRequests).toHaveLength(1);
    const [request] = tokenRequests;
    expect(request.method).toBe("POST");
    expect(request.url).toBe("/oauth2/token");
    expect(request.headers["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(request.headers.authorization).toBeUndefined(); // no client secret, so no HTTP Basic auth
    expect(Object.fromEntries(new URLSearchParams(request.body))).toEqual({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code: "a&b=c d",
    });
  });

  test("no cookie is set when the token endpoint rejects the code", async () => {
    tokenResponse = { status: 400, body: { error: "invalid_grant" } };
    // The handler rejects, so API Gateway answers 500 and the browser stores nothing
    await expect(callback({ queryStringParameters: { code: "expired-code" } })).rejects.toThrow("status code 400");
    expect(tokenRequests).toHaveLength(1);
  });
});
