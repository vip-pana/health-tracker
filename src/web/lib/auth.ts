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

// The two boxes of every new account (consent to health data, 18 or older).
const boxes = { consent: true, adult: true } as const

// Sign-in and sign-up by email: step 1 sends the code, step 2 (the code, or the link) starts the session.
export const useSetup = () => useStart(async (email: string) => unwrap(await a.setup.$post({ json: { email, ...boxes } })))
export const useSendLoginCode = () => useMutation({ mutationFn: async (email: string) => unwrap(await a.email.start.$post({ json: { email } })) })
export const useLoginWithCode = () => useStart(async (json: { email: string; code: string }) => unwrap(await a.email.verify.$post({ json })))
export const useSendSignUpCode = () =>
  useMutation({ mutationFn: async (json: { code: string; email: string }) => unwrap(await a.signup.start.$post({ json: { ...json, ...boxes } })) })
export const useSignUpWithCode = () => useStart(async (json: { email: string; code: string }) => unwrap(await a.signup.verify.$post({ json })))
export const useSignInWithLink = () => useStart(async (token: string) => unwrap(await a.email.link.$post({ json: { token } })))

type GoogleToken = { idToken: string; nonce: string }

export const useGoogleLogin = () => useStart(async (json: GoogleToken) => unwrap(await a.google.$post({ json })))
export const useGoogleSignUp = () =>
  useStart(async (json: GoogleToken & { code: string }) => unwrap(await a.google.signup.$post({ json: { ...json, ...boxes } })))

// Link or unlink Google on the signed-in account (Impostazioni → Account).
export function useGoogleLink() {
  const qc = useQueryClient()
  const done = (me: unknown) => qc.setQueryData(['auth', 'me'], me)
  return {
    link: useMutation({ mutationFn: async (json: GoogleToken) => unwrap(await a.google.link.$post({ json })), onSuccess: done }),
    unlink: useMutation({ mutationFn: async () => unwrap(await a.google.link.$delete()), onSuccess: done }),
  }
}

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

// "Elimina account e dati": a confirmation code by email, then the code; on success the session is gone with the account.
export const useSendDeleteCode = () => useMutation({ mutationFn: async () => unwrap(await a['delete-account'].start.$post()) })
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async (code: string) => unwrap(await a['delete-account'].$post({ json: { code } })),
    onSuccess: () => {
      disablePush()
      forgetSession()
    },
  })
}

// "Cambia email": a code to the new address, then the code; the server signs out every other device.
export const useSendEmailChangeCode = () =>
  useMutation({ mutationFn: async (email: string) => unwrap(await a['email-change'].start.$post({ json: { email } })) })
export function useChangeEmail() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (json: { email: string; code: string }) => unwrap(await a['email-change'].$post({ json })),
    onSuccess: (me) => qc.setQueryData(['auth', 'me'], me),
  })
}

// "Dispositivi": where the account is signed in; sign out one of them, or all the others.
export const useSessions = (enabled = true) => useQuery({ queryKey: ['auth', 'sessions'], queryFn: async () => unwrap(await a.sessions.$get()), enabled })

export function useEndSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => unwrap(await a.sessions[':id'].$delete({ param: { id: String(id) } })),
    onSettled: () => qc.invalidateQueries({ queryKey: ['auth', 'sessions'] }),
  })
}

export function useLogoutOthers() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => unwrap(await a['logout-others'].$post()),
    onSettled: () => qc.invalidateQueries({ queryKey: ['auth', 'sessions'] }),
  })
}

/** Ends the session on the server and forgets it here; the caller then goes to /accedi. */
export async function logout() {
  await a.logout.$post().catch(() => {})
  disablePush()
  forgetSession()
}
