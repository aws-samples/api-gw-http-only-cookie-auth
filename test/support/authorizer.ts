import * as path from "path";
import { signingKey } from "./jwt";

export const AUTHORIZER_DIR = path.join(__dirname, "../../src/oAuth2Authorizer");

export type AuthorizerHandler = (event: unknown) => Promise<{ isAuthorized: boolean }>;

/**
 * Loads the oAuth2Authorizer module fresh, after applying `env` to process.env (`undefined`
 * deletes a variable). Captures the module-scoped verifier to preload the JWKS of `signingKey`.
 * The verifier never downloads a JWKS from Cognito: a token with an unknown kid would
 * normally trigger a download, and here that download fails instead.
 */
export function loadAuthorizer(env: Record<string, string | undefined>) {
  let handler!: AuthorizerHandler;
  let createSpy!: jest.SpyInstance;
  jest.isolateModules(() => {
    Object.assign(process.env, env);
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
    // Resolve from the Lambda's own node_modules, the same module instances index.js uses
    const resolve = (id: string) => require(require.resolve(id, { paths: [AUTHORIZER_DIR] }));
    const { CognitoJwtVerifier } = resolve("aws-jwt-verify");
    const { SimpleJwksCache } = resolve("aws-jwt-verify/jwk");
    const create = CognitoJwtVerifier.create.bind(CognitoJwtVerifier);
    createSpy = jest.spyOn(CognitoJwtVerifier, "create").mockImplementation((props: unknown) => {
      const offlineFetcher = { fetch: () => Promise.reject(new Error("JWKS download is disabled in tests")) };
      const verifier = create(props, { jwksCache: new SimpleJwksCache({ fetcher: offlineFetcher }) });
      verifier.cacheJwks({ keys: [signingKey.jwk] });
      return verifier;
    });
    handler = require(AUTHORIZER_DIR).handler;
  });
  return { handler, createSpy };
}
