export const SPECIALTIES = ["anxiety", "depression", "stress", "relationships", "family", "trauma", "grief", "other"] as const;
export type Specialty = (typeof SPECIALTIES)[number];
export const LANGUAGES = ["ar", "en"] as const;
export type Language = (typeof LANGUAGES)[number];
export type Gender = "female" | "male";
export type Role = "PATIENT" | "THERAPIST" | "ADMIN";
export type Track = "ANONYMOUS" | "VERIFIED";

export type BookingStatus =
  "LOCKED" | "PAID_ESCROW" | "IN_PROGRESS" | "COMPLETED" | "NO_SHOW_PATIENT" | "NO_SHOW_DOCTOR" | "REFUNDED" | "EXPIRED";
export type VerificationStatus = "PENDING" | "UNDER_REVIEW" | "VERIFIED" | "REJECTED" | "DECLINED" | "SUSPENDED";
export const DISPUTE_REASONS = ["session_not_held", "technical_failure", "conduct", "billing_error", "other"] as const;
/** What a client can choose. A session that was cut short, or with someone under 18, is dealt with by the team itself. */
export type DisputeReason = (typeof DISPUTE_REASONS)[number] | "short_session" | "under_age";
export type DisputeStatus = "OPEN" | "REFUND_APPROVED" | "REJECTED" | "REFUNDED";

export const PROFESSIONS = ["psychiatrist", "psychologist", "counsellor"] as const;
export type Profession = (typeof PROFESSIONS)[number];

/** Which version of the points before a first session this site shows. Goes up when their meaning changes, on the server too. */
export const CONSENT_VERSION = 2;

export type TokenPair = { access_token: string; refresh_token: string; alias: string; track: Track };
export type Account = {
  alias: string;
  track: Track;
  role: Role;
  consented: boolean;
  /** They went on without keeping their recovery words, and have not made new ones since. */
  words_missing: boolean;
  /** When the recovery words were last replaced. Empty while the first ones still work. */
  recovery_changed_at?: string | null;
  second_factor: boolean;
  second_factor_required: boolean;
};
export type Device = { id: string; kind: "phone" | "computer" | ""; since: number; seen: number; current: boolean };
export type TeamMessage = { id: string; text: string; sent_at: string };
export type SavedNote = { id: string; saved_at: string };

export type Therapist = {
  id: string;
  /** When the team last checked the licence. */
  checked_at?: string | null;
  display_name: string;
  bio: string;
  specialties: Specialty[];
  languages: Language[];
  gender: Gender | null;
  profession: Profession | null;
  years_experience: number;
  session_price_piasters: number;
};
export type DirectoryEntry = Therapist & { next_slot: string | null };
export type Match = { therapist: Therapist; score: number; next_slot: string };
export type Slot = { id: string; starts_at: string; ends_at: string };
export type CancelledBy = "patient" | "therapist" | "platform";
export type Booking = Slot & {
  status: BookingStatus;
  therapist_id: string;
  therapist_name: string;
  price_piasters: number;
  lock_expires_at: string;
  closes_at: string;
  can_join: boolean;
  can_cancel: boolean;
  /** Not started yet, but too late to get the money back. */
  can_cancel_late: boolean;
  can_dispute: boolean;
  can_report: boolean;
  reported_at: string | null;
  report_closed_at: string | null;
  dispute_status: DisputeStatus | null;
  refund_requested: boolean;
  cancelled_by: CancelledBy | null;
  attended: boolean;
  /** The two were together too briefly, so the team is looking at it without having been asked. */
  short_session: boolean;
  /** Late, but refunded all the same, because this client has reported this therapist. */
  refund_as_reported: boolean;
  /** What the therapist left for them to keep. */
  takeaway: string | null;
  takeaway_at: string | null;
};
export type Quiz = {
  struggles: Specialty[];
  gender_pref: "any" | Gender;
  language: "any" | Language;
  priority: "experience" | "affordability" | "availability";
};

export type ProfileInput = {
  display_name: string;
  profession: Profession;
  licence_number: string;
  bio: string;
  specialties: Specialty[];
  languages: Language[];
  gender: Gender | null;
  years_experience: number;
  session_price_egp: number;
};
export type Profile = Omit<ProfileInput, "profession" | "licence_number"> & {
  id: string;
  profession: Profession | null;
  licence_number: string | null;
  verification_status: VerificationStatus;
  rejection_reason: string | null;
  submitted_at: string | null;
  pending_changes: string[];
  /** The new values that the team has not checked yet. */
  pending_values: Partial<Pick<ProfileInput, "display_name" | "profession" | "licence_number" | "gender" | "years_experience">>;
  has_syndicate_doc: boolean;
  has_license_doc: boolean;
  on_call_phone: string;
};
export type OwnSlot = Slot & { status: "OPEN" | "HELD" | "BOOKED" | "CANCELLED" };
export type PracticeBooking = Slot & {
  patient_alias: string;
  status: BookingStatus;
  closes_at: string;
  can_join: boolean;
  can_cancel: boolean;
  refund_requested: boolean;
  cancelled_by: CancelledBy | null;
  /** After this the therapist may leave, and is paid, if the client has not come. */
  wait_until: string;
  can_leave_note: boolean;
  note_left_at: string | null;
  can_raise_concern: boolean;
  concern_at: string | null;
};
export type DocKind = "syndicate_id" | "license";
export type EarningState = "held" | "over" | "refunded";
export type Earnings = {
  available_piasters: number;
  held_piasters: number;
  sessions: {
    booking_id: string;
    starts_at: string;
    price_piasters: number;
    fee_piasters: number;
    share_piasters: number;
    state: EarningState;
    free_at: string;
    missed: boolean;
    cancelled_late: boolean;
  }[];
  payouts: { amount_piasters: number; requested_at: string; status: string }[];
};

// ---- the team's area ----
export type QueueName = "safety" | "replies" | "refunds" | "applications" | "changes" | "payments";
/** `licences` are those that have ended or end within a month. */
export type Overview = Record<QueueName | "licences", { count: number; oldest: string | null }>;
export type Decision = { resolved_at: string | null; resolved_by: string | null; resolution: string | null };
export type AuditEntry = { at: string; by: string; action: string; reason: string | null };
export type LogEntry = AuditEntry & {
  id: number;
  target_type: string;
  target_id: string;
  therapist_id?: string;
  therapist_name?: string;
  client_alias?: string;
  amount_piasters?: number;
  /** What a report came to, or whether the money went back. */
  outcome?: Result | null;
  /** What the team wrote, for an entry about a message. */
  message?: string;
};
/** A message the team sent about a session, and what came back. */
export type SentMessage = {
  id: string;
  to: "client" | "therapist";
  text: string;
  sent_at: string;
  read_at: string | null;
  reply: string | null;
  replied_at: string | null;
};
/** Who is in danger from whom, as the therapist understands it. */
export type Danger = "self" | "from_other" | "to_other" | "child";
/** Common reasons for sending an application back or rejecting it. */
export type Preset = "unreadable" | "name" | "number" | "ended" | "notFound" | "notEligible";
/** What the team found out about a report on a therapist. */
export type Outcome = "upheld" | "not_upheld" | "unclear";
export type Result = Outcome | Exclude<DisputeStatus, "OPEN">;
/** `news`: the clinician on call is being told, because this said something new. */
export type Concern = { on_call_phone: string | null; open_until: string | null; news: boolean };
export type AdminTherapist = {
  id: string;
  display_name: string;
  profession: Profession | null;
  licence_number: string | null;
  bio: string;
  specialties: Specialty[];
  languages: Language[];
  gender: Gender | null;
  years_experience: number;
  session_price_piasters: number;
  verification_status: VerificationStatus;
  submitted_at: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  /** The name on the documents. Only on the page about one therapist. */
  legal_name?: string | null;
  licence_checked_at: string | null;
  /** The last day the licence is valid, if it has one. */
  licence_until: string | null;
  rejection_reason: string | null;
  pending_changes: Record<string, string | number | null> | null;
  has_syndicate_doc: boolean;
  has_license_doc: boolean;
  /** Paid for and not started. */
  upcoming_sessions: number;
  /** When the one that is on right now started. */
  running_session: string | null;
  /** Which state of the details this is. A decision names it, so nobody decides on something they have not seen. */
  version: string;
  history?: AuditEntry[];
  reports?: ReportAbout[];
};
export type ReportAbout = Pick<Decision, "resolved_at" | "resolution"> & {
  id: string;
  kind: "conduct" | "refund";
  reason_code: DisputeReason;
  created_at: string;
  session_at: string;
  result: Result | null;
};
export type FoundAccount = {
  id: string;
  alias: string;
  role: Role;
  track: Track;
  second_factor: boolean;
  /** Under 18: they can log in and read, and nothing else. */
  no_booking: boolean;
  created_at: string;
};
/** An answer to something the team wrote. */
export type Reply = Decision & {
  id: string;
  booking_id: string;
  from: "client" | "therapist";
  /** Empty when a therapist answered, so that nobody reads out who the client was. */
  client_alias: string | null;
  therapist_id: string;
  therapist_name: string;
  /** About a session with an open report. */
  urgent: boolean;
  text: string;
  sent_at: string;
  reply: string;
  created_at: string;
};
export type AdminDispute = Decision & {
  id: string;
  booking_id: string;
  reason_code: DisputeReason;
  note: string;
  status: DisputeStatus;
  created_at: string;
  amount_piasters: number;
  therapist_id: string;
  therapist_name: string;
  client_alias: string;
  session_at: string;
  booking_status: BookingStatus;
  client_joined: string | null;
  therapist_joined: string | null;
  /** How long both were in the room at once. */
  together_s: number | null;
  /** There is a safety report about the same session that nobody has dealt with yet. */
  other_open: boolean;
  messages: SentMessage[];
};
export type SafetyReport = Decision & {
  /** What became of the client's request for a refund for this session, if there was one. */
  refund: DisputeStatus | null;
  id: string;
  kind: "conduct" | "urgent_concern";
  /** A threat, or something sexual. */
  severe: boolean;
  /** More than one can be true at once. */
  dangers: Danger[];
  /** This client can no longer book, because a therapist told us they are under 18. */
  client_stopped: boolean;
  outcome: Outcome | null;
  /** Phone or email, for an open urgent concern only. */
  therapist_contact: string | null;
  booking_status: BookingStatus;
  client_joined: string | null;
  therapist_joined: string | null;
  together_s: number | null;
  note: string;
  created_at: string;
  booking_id: string;
  session_at: string;
  therapist_id: string;
  therapist_name: string;
  therapist_status: VerificationStatus;
  client_alias: string;
  messages: SentMessage[];
};
export type PaymentProblem = Decision & {
  id: string;
  kind: string;
  booking_id: string | null;
  amount_piasters: number | null;
  created_at: string;
};

export type ChatMessage = {
  id: string;
  /** The sender's own name for it, so they can tell when it has arrived. */
  cid?: string | null;
  t: "text" | "voice" | "help";
  from: "patient" | "therapist";
  ts: number;
  text?: string | null;
  note_id?: string | null;
  dur?: number | null;
};
