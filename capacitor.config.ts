import type { CapacitorConfig } from '@capacitor/cli'

// The iOS app: the same SPA, built with `vite build --mode native` (see SPEC "App vera" and README).
const config: CapacitorConfig = {
  appId: 'it.panacciulli.nunmollapp',
  appName: 'NunMollapp',
  webDir: 'dist-native',
  backgroundColor: '#000000',
  ios: {
    // The page draws under the status bar and the home indicator, like the PWA (it uses env(safe-area-inset-*)).
    contentInset: 'never',
  },
  plugins: {
    // The webview shrinks above the keyboard, so the chat's visualViewport sizing keeps working.
    Keyboard: { resize: 'native' },
  },
}

export default config
