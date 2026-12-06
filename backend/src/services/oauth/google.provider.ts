import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import type { Config } from "../../config/env.js";
import type { GoogleProvider } from "../../modules/auth/auth.types.js";
import { email, fullName } from "../../modules/auth/auth.validation.js";
import { equalSecret } from "../../modules/auth/crypto.js";

export function createGoogleProvider(config: Config): GoogleProvider | null {
  if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET || !config.GOOGLE_REDIRECT_URI)
    return null;
  const client = new OAuth2Client(
    config.GOOGLE_CLIENT_ID,
    config.GOOGLE_CLIENT_SECRET,
    config.GOOGLE_REDIRECT_URI,
  );
  return {
    authorizationUrl(state, nonce, challenge) {
      return client.generateAuthUrl({
        scope: ["openid", "email", "profile"],
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: CodeChallengeMethod.S256,
      });
    },
    async exchange(code, verifier, nonce) {
      // Do not set global client credentials: simultaneous users must not share tokens.
      const { tokens } = await client.getToken({
        code,
        codeVerifier: verifier,
        redirect_uri: config.GOOGLE_REDIRECT_URI,
      });
      if (!tokens.id_token) throw new Error("Missing Google identity token");
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: config.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      const claims = payload as typeof payload & { nonce?: string; azp?: string };
      if (
        !claims ||
        !claims.sub ||
        claims.sub.length > 255 ||
        !claims.email_verified ||
        !claims.nonce ||
        !equalSecret(claims.nonce, nonce) ||
        (claims.azp && claims.azp !== config.GOOGLE_CLIENT_ID)
      )
        throw new Error("Invalid Google identity claims");
      return {
        subject: claims.sub,
        email: email.parse(claims.email),
        fullName: fullName.parse(claims.name),
      };
    },
  };
}
