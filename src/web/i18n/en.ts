import type { Messages } from './it'

// English texts of the web app: the same keys as it.ts.
export const en: Messages = {
  app: {
    crashed: 'Something went wrong',
    reload: 'Reload',
  },
  errors: {
    status: (status: number) => `Error ${status}`,
    codes: {
      barcode_exists: 'A product with this barcode already exists',
      label_reader_disabled: 'Label reading not set up (REGOLO_API_KEY missing)',
      image_too_large: 'Image too large',
      not_found: 'Not found',
      exercise_exists: 'An exercise with this name already exists',
      exercise_not_found: 'Exercise not found',
      profile_invalid: 'Some profile details are not valid: go back and check them',
      coach_disabled: 'Coach not set up (REGOLO_API_KEY missing)',
      coach_busy: 'The coach is already preparing a proposal: wait for it to finish',
      coach_daily_limit: 'Daily limit of coach proposals reached: try again tomorrow',
      coach_app_limit: 'The coach has reached the app’s daily limit: try again tomorrow',
      too_large: 'Request too large',
      coach_chat_limit: 'Daily limit of messages to the coach reached: try again tomorrow',
      not_a_draft: 'The proposal is no longer a draft',
      not_failed: 'This proposal has not failed',
      empty_measurements: 'Enter at least one measurement',
      profile_incomplete: 'Complete your profile and log at least one weigh-in',
      unauthorized: 'Session expired: sign in again',
      too_many_attempts: 'Too many attempts: try again in fifteen minutes',
      invite_invalid: 'Invalid invite: it has already been used or has expired',
      email_taken: 'An account with this email already exists',
      already_set_up: 'The main account already exists: sign in',
      forbidden: 'You are not allowed to do this',
      code_invalid: 'Wrong or expired code: check the most recent email, or ask for a new one',
      too_many_emails: 'We have already sent you several emails: try again in an hour',
      owner_cannot_delete: 'The main account cannot be deleted from here',
      google_invalid: 'Google sign-in failed: try again',
      google_not_registered: 'No account with this Google account: sign up with an invite, or sign in by email and link Google in Settings',
      google_taken: 'This Google account is already linked to another user',
      setup_tailnet_only: 'The main account can only be created from the home network (Tailscale)',
    },
  },
  install: {
    title: 'Add to Home Screen',
    intro:
      'NunMollapp works best as an app: it opens full screen from its own icon, without the browser bars, and can send you reminders and the end-of-rest notification.',
    button: 'Install the app',
    installed: 'Done: NunMollapp is now among your apps.',
    steps: {
      iosSafari: [
        { icon: 'share', text: 'Tap Share, the square with the arrow pointing up. On iOS 26 it is in the ··· menu next to the address.' },
        { icon: 'add', text: 'Scroll the list and choose “Add to Home Screen”.' },
        { icon: '', text: 'Leave “Open as Web App” on and tap Add.' },
      ],
      iosOther: [
        {
          icon: 'share',
          text: 'Tap Share, the square with the arrow pointing up (in Chrome it is next to the address; if you cannot see it, look in the browser menu).',
        },
        { icon: 'add', text: 'Choose “Add to Home Screen” and tap Add.' },
        { icon: '', text: 'If the option is missing, open nunmollapp.com in Safari and do the same there.' },
      ],
      inApp: [
        { icon: 'menu', text: 'You are in another app’s built-in browser: open its menu (··· or ⋮) and choose “Open in browser”.' },
        { icon: '', text: 'From there the app shows you again how to add it to your Home Screen.' },
      ],
      android: [
        { icon: 'menu', text: 'Open the browser menu: the three dots ⋮ at the top right.' },
        { icon: 'add', text: 'Choose “Install app” or “Add to Home screen”.' },
        { icon: '', text: 'Confirm: the NunMollapp icon appears among your apps.' },
      ],
      desktop: [
        { icon: '', text: 'Chrome or Edge: click the install icon in the address bar, or choose “Install NunMollapp” from the ⋮ menu.' },
        { icon: '', text: 'Safari on Mac: File menu → “Add to Dock”.' },
      ],
    },
    iosLogin: 'Then open the app from its icon and sign in again with the emailed code: Safari and the app do not share the sign-in.',
    later: 'You can find this again in Settings → Add to Home Screen.',
    row: 'Add to Home Screen',
    rowHint: 'Use NunMollapp like an app, with reminders',
  },
  whatsNew: {
    title: 'What’s new',
    items: {
      reminders: {
        title: 'Reminders',
        body: 'The app can now remind you to weigh in, log your meals, train on your program’s days and do the Sunday review. They only arrive if the thing is still to do, at the time you choose.',
        action: 'Turn on reminders',
      },
    },
  },
  reminders: {
    title: 'Reminders',
    kinds: {
      weigh: { label: 'Weigh-in', hint: 'If you have not weighed in today' },
      meals: { label: 'Meals to log', hint: 'If meals of the plan are missing from the diary' },
      workout: { label: 'Workout', hint: 'On the program’s days, if not done yet' },
      review: { label: 'Weekly review', hint: 'On Sundays, if you have not done it yet' },
    },
    time: (label: string) => `Reminder time: ${label}`,
    homeOnly: 'They only reach the app added to the Home screen',
    nativeOnly: 'Not in the iOS app yet: switch them on from the web app added to the Home screen',
    denied: 'Permission denied: allow notifications in the phone settings',
    failed: 'Did not work: try again',
  },
  settings: {
    language: 'Language',
    languages: { it: 'Italiano', en: 'English', auto: 'System' },
  },
}
