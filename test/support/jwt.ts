import { generateKeyPairSync, KeyObject, sign } from "crypto";

/**
 * Cognito-style access tokens for tests, signed with locally generated RSA keys.
 * Pair them with `loadAuthorizer()`, which preloads the JWKS of `signingKey`.
 */

export const REGION = "us-east-1";
export const USER_POOL_ID = `${REGION}_TestPool1`;
export const CLIENT_ID = "test-client-id";
export const ISSUER = `https://cognito-idp.${REGION}.amazonaws.com/${USER_POOL_ID}`;
export const KID = "test-key-1";

export function newKey(kid: string) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  return { privateKey, jwk };
}

/** The key whose public JWK the authorizer trusts. */
export const signingKey = newKey(KID);

export const b64url = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString("base64url");

export function signJwt(
  payload: Record<string, unknown>,
  { privateKey = signingKey.privateKey, kid = KID }: { privateKey?: KeyObject; kid?: string } = {},
) {
  const input = `${b64url({ alg: "RS256", typ: "JWT", kid })}.${b64url(payload)}`;
  return `${input}.${sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url")}`;
}

export function accessTokenClaims(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    sub: "user-sub-1",
    iss: ISSUER,
    client_id: CLIENT_ID,
    token_use: "access",
    scope: "openid email",
    auth_time: now,
    iat: now,
    exp: now + 3600,
    jti: "jti-1",
    username: "user@example.com",
    ...overrides,
  };
}
