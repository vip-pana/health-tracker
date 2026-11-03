import type { CapacitorConfig } from '@capacitor/cli'

/*
  The iOS app (see SPEC "App vera" and README). It loads its pages from a server, like the PWA, so a
  release updates the app without Xcode; a new install is only needed when native parts change
  (plugins, icon, permissions).
  - Default: the production server.
  - CAP_DEV_URL (set by `bun run app:dev`): Vite on this Mac, with live reload.
  The bundled copy (webDir, `vite build --mode native`) only provides offline.html, shown when the
  server cannot be reached.
*/
const PRODUCTION = 'https://nunmollapp.com'
const devUrl = process.env.CAP_DEV_URL

const config: CapacitorConfig = {
  appId: 'it.panacciulli.nunmollapp',
  appName: 'NunMollapp',
  webDir: 'dist-native',
  backgroundColor: '#000000',
  server: { url: devUrl || PRODUCTION, errorPath: 'offline.html' },
  ios: {
    // The page draws under the status bar and the home indicator, like the PWA (it uses env(safe-area-inset-*)).
    contentInset: 'never',
  },
  plugins: {
    // The webview shrinks above the keyboard, so the chat's visualViewport sizing keeps working.
    Keyboard: { resize: 'native' },
    // "Continua con Google" (lib/google.ts); only Google's SDK is bundled. Its URL scheme (the reversed iOS
    // client id) is in Info.plist: scripts/ios-google.sh writes it.
    SocialLogin: { providers: { google: true, apple: false, facebook: false, twitter: false } },
  },
}

export default config
