import { Capacitor } from '@capacitor/core'

/*
  True inside the iOS app (Capacitor: the same SPA, loaded from the phone; see SPEC "App vera").
  The device modules in lib/ (push, haptics, wake-lock, share, theme) pick the native plugin here and
  the web API otherwise; pages never check this themselves, except to hide what only the PWA has.
*/
export const isNative = Capacitor.isNativePlatform()
