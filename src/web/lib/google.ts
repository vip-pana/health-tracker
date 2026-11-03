import { SocialLogin } from '@capgo/capacitor-social-login'
import { isNative } from './native'

/*
  "Continua con Google", the device side: get an ID token from Google for the server to check.
  - Web (PWA, browser): Google's redirect flow (response_type=id_token). The page goes to Google and
    comes back to /accedi/google with the token in the URL fragment; what it was for (login, sign-up
    with an invite, linking) waits in sessionStorage. No popups: they break in the Home-screen PWA.
  - iOS app: Google refuses sign-in inside a webview, so the native SDK (@capgo/capacitor-social-login).
  A random nonce goes into the token and back to the server, which checks it.
*/
export type GoogleConfig = { webClientId: string; iosClientId: string | null }
export type GooglePurpose = { kind: 'login' } | { kind: 'signup'; code: string } | { kind: 'link' }
export type GoogleToken = { idToken: string; nonce: string }

const KEY = 'ht.google'
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

/** The iOS app needs its own client id (and the URL scheme registered at build time): without it, no button. */
export const googleAvailable = (cfg: GoogleConfig | null | undefined): cfg is GoogleConfig => !!cfg && (!isNative || !!cfg.iosClientId)

/** Native: the token. Web: null, because the page is on its way to Google (the result arrives in /accedi/google). */
export async function startGoogle(cfg: GoogleConfig, purpose: GooglePurpose): Promise<GoogleToken | null> {
  const nonce = random()
  if (isNative) {
    await SocialLogin.initialize({
      google: { webClientId: cfg.webClientId, iOSClientId: cfg.iosClientId!, iOSServerClientId: cfg.webClientId, mode: 'online' },
    })
    const { result } = await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'], nonce } })
    const idToken = 'idToken' in result ? result.idToken : null
    if (!idToken) throw new Error('Google non ha restituito l’accesso: riprova')
    return { idToken, nonce }
  }
  const state = random()
  sessionStorage.setItem(KEY, JSON.stringify({ state, nonce, purpose }))
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: cfg.webClientId,
    redirect_uri: `${location.origin}/accedi/google`,
    response_type: 'id_token',
    scope: 'openid email profile',
    nonce,
    state,
    prompt: 'select_account',
  }).toString()
  location.assign(url.toString())
  return null
}

export const forgetGoogle = () => sessionStorage.removeItem(KEY)

/** Back from Google on the web: the token and what it was for, or why it failed. */
export function finishGoogle(hash: string): ({ purpose: GooglePurpose } & GoogleToken) | { error: string } {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  // Read only, so calling it twice (React dev mode) gives the same answer; forgetGoogle() clears it once used.
  let saved: { state: string; nonce: string; purpose: GooglePurpose } | null = null
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
  } catch {
    // Nothing saved: handled below.
  }
  if (params.get('error')) return { error: params.get('error') === 'access_denied' ? 'Accesso con Google annullato' : 'Google ha rifiutato l’accesso' }
  const idToken = params.get('id_token')
  if (!saved || !idToken || params.get('state') !== saved.state) return { error: 'Accesso con Google non valido: riprova' }
  return { idToken, nonce: saved.nonce, purpose: saved.purpose }
}
