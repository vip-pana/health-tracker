import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './api'
import { disablePush } from './push'
import { forgetSession, saveSession } from './session'

const a = api.auth

export const useAuthStatus = () => useQuery({ queryKey: ['auth', 'status'], queryFn: async () => unwrap(await a.status.$get()) })

export const useMe = () => useQuery({ queryKey: ['auth', 'me'], queryFn: async () => unwrap(await a.me.$get()), staleTime: Infinity })

export const useInviteCheck = (code: string) =>
  useQuery({ queryKey: ['auth', 'invite', code], queryFn: async () => unwrap(await a.invite[':code'].$get({ param: { code } })) })

// A new session (login, first account, sign-up): keep the token and drop anything cached for the previous one.
function useStart<V>(fn: (v: V) => Promise<{ token: string }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: V) => {
      const { token } = await fn(v)
      forgetSession()
      saveSession(token)
      qc.clear()
    },
  })
}

type Credentials = { email: string; password: string }
// New accounts: the two boxes of the sign-up form (consent to health data, 18 or older).
type NewAccount = Credentials & { consent: true; adult: true }

export const useLogin = () => useStart(async (json: Credentials) => unwrap(await a.login.$post({ json })))
export const useSetup = () => useStart(async (json: NewAccount) => unwrap(await a.setup.$post({ json })))
export const useSignUp = () => useStart(async (json: NewAccount & { code: string }) => unwrap(await a.signup.$post({ json })))

type GoogleToken = { idToken: string; nonce: string }

export const useGoogleLogin = () => useStart(async (json: GoogleToken) => unwrap(await a.google.$post({ json })))
export const useGoogleSignUp = () =>
  useStart(async (json: GoogleToken & { code: string }) => unwrap(await a.google.signup.$post({ json: { ...json, consent: true, adult: true } })))

// Link or unlink Google on the signed-in account (Impostazioni → Account).
export function useGoogleLink() {
  const qc = useQueryClient()
  const done = (me: unknown) => qc.setQueryData(['auth', 'me'], me)
  return {
    link: useMutation({ mutationFn: async (json: GoogleToken) => unwrap(await a.google.link.$post({ json })), onSuccess: done }),
    unlink: useMutation({ mutationFn: async () => unwrap(await a.google.link.$delete()), onSuccess: done }),
  }
}

// "Password dimenticata?" and the emailed links.
export const useForgotPassword = () => useMutation({ mutationFn: async (email: string) => unwrap(await a.forgot.$post({ json: { email } })) })
export const useResetCheck = (token: string) =>
  useQuery({ queryKey: ['auth', 'reset', token], queryFn: async () => unwrap(await a.reset[':token'].$get({ param: { token } })), retry: false })
export const useResetPassword = () => useStart(async (json: { token: string; password: string }) => unwrap(await a.reset.$post({ json })))
export function useConfirmEmail() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (token: string) => unwrap(await a['verify-email'].$post({ json: { token } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'me'] }),
  })
}
export const useResendVerification = () => useMutation({ mutationFn: async () => unwrap(await a['verify-email'].send.$post()) })

export const useInvites = (enabled: boolean) => useQuery({ queryKey: ['auth', 'invites'], queryFn: async () => unwrap(await a.invites.$get()), enabled })

export function useCreateInvite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => unwrap(await a.invites.$post()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'invites'] }),
  })
}

export function useGiveConsent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => unwrap(await a.consent.$post({ json: { consent: true, adult: true } })),
    onSuccess: (me) => qc.setQueryData(['auth', 'me'], me),
  })
}

// "Scarica i miei dati": the whole export, as a JSON string (saved or shared by lib/share.ts).
export const exportMyData = async () => JSON.stringify(unwrap(await a.export.$get()) as unknown, null, 2)

/** "Elimina account e dati": needs the password; on success the session is gone with the account. */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async (password: string) => unwrap(await a['delete-account'].$post({ json: { password } })),
    onSuccess: () => {
      disablePush()
      forgetSession()
    },
  })
}

export const useChangePassword = () => useMutation({ mutationFn: async (json: { current: string; next: string }) => unwrap(await a.password.$post({ json })) })
export const useLogoutOthers = () => useMutation({ mutationFn: async () => unwrap(await a['logout-others'].$post()) })

/** Ends the session on the server and forgets it here; the caller then goes to /accedi. */
export async function logout() {
  await a.logout.$post().catch(() => {})
  disablePush()
  forgetSession()
}
