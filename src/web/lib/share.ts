import { Share } from '@capacitor/share'
import { isNative } from './native'

/**
 * Text for a note or a message: the share sheet (native app, or a browser that has one), the clipboard
 * otherwise. 'copied' tells the caller to say so; a share sheet closed without choosing is 'done' too.
 */
export async function shareText(title: string, text: string): Promise<'done' | 'copied'> {
  if (isNative) {
    await Share.share({ title, text }).catch(() => {})
    return 'done'
  }
  if (navigator.share) {
    try {
      await navigator.share({ title, text })
      return 'done'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'done'
    }
  }
  await navigator.clipboard?.writeText(text)
  return 'copied'
}

/** A file for the user to keep (the data export): a download on the web, the share sheet in the iOS app. */
export async function saveFile(name: string, text: string, type = 'application/json') {
  if (isNative) {
    await Share.share({ title: name, text }).catch(() => {})
    return
  }
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
