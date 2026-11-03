import { createLocalJWKSet, createRemoteJWKSet, jwtVerify, type JSONWebKeySet } from 'jose'

/*
  "Continua con Google": the app gets an ID token from Google (redirect on the web, the native SDK in the
  iOS app) and sends it here. We check it with Google's public keys: signature, issuer, audience (one of
  our client ids) and a verified email. Client ids are public, so no secret lives on the server.
  GOOGLE_WEB_CLIENT_ID enables it; GOOGLE_IOS_CLIENT_ID adds the iOS app.
*/
export const googleConfig = () => {
  const webClientId = process.env.GOOGLE_WEB_CLIENT_ID?.trim()
  return webClientId ? { webClientId, iosClientId: process.env.GOOGLE_IOS_CLIENT_ID?.trim() || null } : null
}

let keys: ReturnType<typeof createRemoteJWKSet> | ReturnType<typeof createLocalJWKSet> = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
)

/** Tests sign their own tokens: they swap Google's keys for theirs. */
export const useGoogleKeysForTests = (jwks: JSONWebKeySet) => (keys = createLocalJWKSet(jwks))

export type GoogleIdentity = { subject: string; email: string }

/** The Google account behind an ID token, or null when it is not valid for us. `nonce`, when given, must match the token's. */
export async function verifyGoogle(idToken: string, nonce?: string | null): Promise<GoogleIdentity | null> {
  const cfg = googleConfig()
  if (!cfg) return null
  try {
    const { payload } = await jwtVerify(idToken, keys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: [cfg.webClientId, cfg.iosClientId].filter((a): a is string => !!a),
    })
    if (nonce && payload.nonce !== nonce) return null
    if (payload.email_verified !== true || typeof payload.email !== 'string' || !payload.sub) return null
    return { subject: payload.sub, email: payload.email.toLowerCase() }
  } catch {
    return null
  }
}
