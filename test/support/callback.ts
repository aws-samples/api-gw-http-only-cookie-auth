import * as path from "path";

export const CALLBACK_DIR = path.join(__dirname, "../../src/oAuth2Callback");

/** What oAuth2Callback returns to API Gateway. */
export type CallbackResponse = { statusCode: number; headers?: Record<string, string>; body?: string };

export type CallbackHandler = (event: unknown) => Promise<CallbackResponse>;
