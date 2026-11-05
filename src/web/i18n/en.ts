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
  settings: {
    language: 'Language',
    languages: { it: 'Italiano', en: 'English', auto: 'System' },
  },
}
