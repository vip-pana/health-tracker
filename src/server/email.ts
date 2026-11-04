/*
  Email out (password reset, address confirmation), through Resend's API. RESEND_API_KEY and EMAIL_FROM
  (a sender on a domain verified in Resend, e.g. "NunMollapp <noreply@nunmollapp.com>") in .env.
  Without the key nothing is sent: the message is printed to the server log, which is enough in
  development. Sending never breaks the request that triggered it: a failure is logged and reported
  as false.
*/
export type Email = { to: string; subject: string; text: string }

async function viaResend(e: Email) {
  const key = process.env.RESEND_API_KEY
  if (!key) {
    console.log(`email not sent (no RESEND_API_KEY) to ${e.to}: ${e.subject}\n${e.text}`)
    return
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || 'NunMollapp <noreply@nunmollapp.com>', to: [e.to], subject: e.subject, text: e.text }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`)
}

let sender: (e: Email) => Promise<void> = viaResend

/** Tests catch the emails instead of sending them. */
export const useEmailSenderForTests = (fn: (e: Email) => Promise<void>) => (sender = fn)

export async function sendEmail(e: Email) {
  try {
    await sender(e)
    return true
  } catch (err) {
    console.error('email failed', (err as Error).message)
    return false
  }
}
