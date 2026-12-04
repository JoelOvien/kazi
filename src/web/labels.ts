import type { EmailCategory, LessonScope, ManualReason, Outcome, RunKind, Stage } from '../shared/types.ts';

export const STAGE_LABEL: Record<Stage, string> = {
  new: 'Unscored',
  low_fit: 'Low fit',
  matched: 'Matched',
  preparing: 'Preparing',
  ready: 'Awaiting approval',
  approved: 'Approved',
  applying: 'Applying',
  applied: 'Applied',
  needs_manual: 'Needs you',
  dismissed: 'Dismissed',
};

export const OUTCOME_LABEL: Record<Outcome, string> = {
  none: 'No response',
  acknowledged: 'Acknowledged',
  assessment: 'Assessment',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
};

export const MANUAL_REASON_TEXT: Record<ManualReason, string> = {
  captcha: 'Blocked by a CAPTCHA',
  login_required: 'Needs me to log in',
  account_required: "Needs an account on the employer's system",
  site_terms: "This site doesn't allow automated applications",
  email_application: 'Applications go by email, not a web form',
  unanswerable_question: 'Asked a question I had no answer for',
  unsupported_form: "The application form isn't supported",
  agent_error: 'The agent ran into an error',
  other: 'Needs a manual look',
};

export const SCOPE_LABEL: Record<LessonScope, string> = {
  targeting: 'Targeting',
  resume: 'Resume',
  cover_letter: 'Cover letter',
  review: 'Review',
};

export const RUN_LABEL: Record<RunKind | 'all', string> = {
  import: 'Profile import',
  discover: 'Find jobs',
  prepare: 'Prepare applications',
  apply: 'Submit approved',
  email: 'Sync email',
  analyze: 'Analyze outcomes',
  suggest: 'Suggest companies',
  all: 'Run everything',
};

export const EMAIL_CATEGORY_LABEL: Record<EmailCategory, string> = {
  confirmation: 'Confirmation',
  rejection: 'Rejection',
  interview: 'Interview',
  assessment: 'Assessment',
  offer: 'Offer',
  follow_up: 'Follow-up',
  unrelated: 'Unrelated',
};

