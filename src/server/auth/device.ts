/*
  A short name for what signed in ("iPhone · App", "Mac · Safari", "Windows · Chrome"), read from the
  User-Agent: shown in Impostazioni → Account → Dispositivi and in the new sign-in email. Only this label
  is stored with the session, never the header itself. The same in both languages (proper names, and
  "App" reads the same); null when nothing could be told.
*/
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Macintosh|Mac OS X/, 'Mac'],
  [/Windows/, 'Windows'],
  [/Linux/, 'Linux'],
]

const BROWSERS: [RegExp, string][] = [
  [/Edg(A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/CriOS\/|Chrome\//, 'Chrome'],
  [/FxiOS\/|Firefox\//, 'Firefox'],
  [/Safari\//, 'Safari'],
]

export function deviceLabel(userAgent: string | undefined) {
  const ua = userAgent?.slice(0, 500) ?? ''
  const system = SYSTEMS.find(([re]) => re.test(ua))?.[1]
  // On iPhone and iPad, a WebKit page without a browser's name is the iOS app or the Home-screen app.
  const app = (system === 'iPhone' || system === 'iPad') && /AppleWebKit/.test(ua) && !/Safari\/|CriOS|FxiOS|EdgiOS/.test(ua)
  const client = app ? 'App' : BROWSERS.find(([re]) => re.test(ua))?.[1]
  return [system, client].filter(Boolean).join(' · ') || null
}
