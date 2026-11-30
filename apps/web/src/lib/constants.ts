import {
  Music, Mic2, Guitar, Piano, Drum, Church, Cake, Wine, Star, Heart,
  GlassWater, Utensils, Moon, Briefcase, Music2, Sparkles, Radio, Headphones,
  Volume2, Users, Clock, Shirt, Sofa, Car, type LucideIcon,
  LayoutDashboard, CalendarDays, FileText, Settings, Package,
  CalendarPlus, UserPlus, SunMoon,
} from 'lucide-react';
import type { BookingBandMemberStatus, BookingStatus, ChecklistStepState, EventType, InvoiceStatus, PortalTheme, PortalVisibilityReason, ReminderConcern, SongGenre } from '@/types/api';
import trumpeterFigure from '@/assets/musicians/trumpeter.png';
import violinistFigure from '@/assets/musicians/violinist.png';

export type ContactPrimaryRole = 'CUSTOMER' | 'VENUE' | 'BOOKING_AGENT' | 'BAND_MEMBER';

export const APPEARANCE_PREFERENCES = [
  { value: 'system', label: 'System', description: 'Follow your device setting' },
  { value: 'light', label: 'Light', description: 'Always use the light appearance' },
  { value: 'dark', label: 'Dark', description: 'Always use the dark appearance' },
] as const satisfies readonly {
  value: 'system' | 'light' | 'dark';
  label: string;
  description: string;
}[];

export type AppearancePreference = (typeof APPEARANCE_PREFERENCES)[number]['value'];

/** Env flag gating per-device light/dark appearance (ADR-0085); default-off. */
export const APPEARANCE_FLAG = 'VITE_FEATURE_APPEARANCE';

const PRIMARY_ROLES = [
  { value: 'CUSTOMER',      label: 'Customer'      },
  { value: 'VENUE',         label: 'Venue'         },
  { value: 'BOOKING_AGENT', label: 'Booking agent' },
  { value: 'BAND_MEMBER',   label: 'Band member'   },
] as const satisfies readonly { value: ContactPrimaryRole; label: string }[];

export type _PrimaryRoleCoverage = AssertNever<
  Exclude<ContactPrimaryRole, (typeof PRIMARY_ROLES)[number]['value']>
>;

export const PRIMARY_ROLE_LABELS = column(PRIMARY_ROLES, 'label');

export const PRIMARY_ROLE_ORDER: ContactPrimaryRole[] = PRIMARY_ROLES.map((row) => row.value);

// The four freeform dep-notes fields on a band-member Contact (#886, ADR-0072 §4). All four are
// shared-with-band — organiser-private commentary belongs in `Contact.notes`, never here. They are
// declared together because they are identical in every dimension: same type, same edit control
// (Textarea), same read rendering. `primaryBandRole` and `instruments` are deliberately NOT in this
// table — they differ in type, control and rendering, so folding them in would only relocate the
// special-casing into a switch with one branch per row.
export type BandNotesField = 'travelNotes' | 'equipmentNotes' | 'outfitNotes' | 'availabilityNotes';

const BAND_NOTES = [
  { value: 'travelNotes',       label: 'Travel notes'       },
  { value: 'equipmentNotes',    label: 'Equipment notes'    },
  { value: 'outfitNotes',       label: 'Outfit notes'       },
  { value: 'availabilityNotes', label: 'Availability notes' },
] as const satisfies readonly { value: BandNotesField; label: string }[];

export type _BandNotesCoverage = AssertNever<
  Exclude<BandNotesField, (typeof BAND_NOTES)[number]['value']>
>;

/** Both the contact form (write) and the contact detail page (read) derive their rows from this —
 *  neither re-lists the labels. */
export const BAND_NOTES_FIELDS: readonly { value: BandNotesField; label: string }[] = BAND_NOTES;

export const GENRE_LABELS: Record<SongGenre, string> = {
  CONTEMPORARY:    'Contemporary',
  CLASSICAL:       'Classical',
  JAZZ:            'Jazz',
  FILM_TV_MUSICALS:'Film, TV & Musicals',
  BOLLYWOOD:       'Bollywood',
  CHRISTMAS:       'Christmas',
};

export const ALL_GENRES = Object.keys(GENRE_LABELS) as SongGenre[];

// Seeded into a booking's MusicFormConfig.enabledGenres when the music form is turned on
// without a package to copy format defaults from (#535). Mirrors a typical
// PackageTemplate.defaultGenreSelection so the client's song list has genre tabs from the
// off — turning on with `[]` left the portal with no tabs (dead on arrival). Making this
// musician-configurable and library-aware is deferred (#530).
export const DEFAULT_ENABLED_GENRES: SongGenre[] = [
  'CONTEMPORARY',
  'CLASSICAL',
  'JAZZ',
  'FILM_TV_MUSICALS',
];

// ─── Event type ──────────────────────────────────────────────────────────────
// One vocabulary, two label registers (CONTEXT: [[Package Template]] → category).
// A booking's event type is the noun the musician is naming, so it reads "Private event".
// A package's category is a section heading over a grid, where that suffix is noise, so it
// reads "Private". These are NOT two lists that happen to match — PACKAGE_CATEGORY_LABELS
// used to be a separate hand-written map, and the registers drifted apart unnoticed.
export interface EventTypeRow {
  value: EventType;
  /** Booking register — the full noun. */
  label: string;
  /** Package-category register — bare, for grouping headers. */
  shortLabel: string;
}

const EVENT_TYPE_ROWS = [
  { value: 'WEDDING',   label: 'Wedding',       shortLabel: 'Wedding'   },
  { value: 'CORPORATE', label: 'Corporate',     shortLabel: 'Corporate' },
  { value: 'PRIVATE',   label: 'Private event', shortLabel: 'Private'   },
  { value: 'RESIDENCY', label: 'Residency',     shortLabel: 'Residency' },
  { value: 'FESTIVAL',  label: 'Festival',      shortLabel: 'Festival'  },
  { value: 'OUTDOOR',   label: 'Outdoor event', shortLabel: 'Outdoor'   },
  { value: 'FUNCTION',  label: 'Function',      shortLabel: 'Function'  },
  { value: 'OTHER',     label: 'Other',         shortLabel: 'Other'     },
] as const satisfies readonly EventTypeRow[];

export type _EventTypeCoverage = AssertNever<
  Exclude<EventType, (typeof EVENT_TYPE_ROWS)[number]['value']>
>;

export const EVENT_TYPE_LABELS = column(EVENT_TYPE_ROWS, 'label');

// ─── Booking lifecycle ───────────────────────────────────────────────────────
// The booking status vocabulary, declared ONCE (CLAUDE.md: one declaration per
// vocabulary). Row order IS the lifecycle order — statusGte/statusBefore index into it,
// and CANCELLED sits last as the off-ramp rather than a sixth forward stage. Every list
// and Record below this table is DERIVED: never hand-write a second list of statuses,
// even one that currently matches. (This table replaced 13 hand-written declarations,
// one of which had silently lost PROVISIONAL.)
//
// Colour columns carry LITERAL Tailwind classes off the `status-<slug>` stem — they
// cannot be templated, as the Tailwind scanner never sees a constructed class name.
//   accent  — solid fill (stage headers, active pills)
//   tint    — /15 wash behind a panel or pill. The opacity modifier must be a value in
//             Tailwind's opacity scale (multiples of 5); an off-scale one like the /12 this
//             table shipped with matches nothing, so NO utility is emitted and the wash is
//             silently absent. 15 is the floor of the 15–20% band ADR-0011 specifies. (#752)
//   text    — foreground on a tinted ground
//   borderL — left rule on a pill
export interface BookingStatusRow {
  value: BookingStatus;
  label: string;
  /** Point-of-use distillation of the CONTEXT lifecycle canon — what the status *means*,
   *  not how often it is chosen. The single source for status-meaning copy. ADR-0053. */
  description: string;
  /** Offered when creating a booking. Cancelled is not — you don't create a cancelled
   *  booking. Ready and Complete are legitimate (a no-prep series gig; backfilling an
   *  already-played gig). Distinct from "forward": a future non-creatable forward stage
   *  would set this false. ADR-0053. */
  creatable: boolean;
  accent: string;
  tint: string;
  text: string;
  borderL: string;
}

const BOOKING_STATUSES = [
  {
    value: 'ENQUIRY',
    label: 'Enquiry',
    description: 'Initial interest. You haven’t sent a quote yet, or it’s not been accepted.',
    creatable: true,
    accent: 'bg-status-enquiry',
    tint: 'bg-status-enquiry/15',
    text: 'text-status-enquiry',
    borderL: 'border-l-status-enquiry',
  },
  {
    value: 'PROVISIONAL',
    label: 'Provisional',
    description: 'The client has agreed your quote in principle. Contract and deposit are still to come.',
    creatable: true,
    accent: 'bg-status-provisional',
    tint: 'bg-status-provisional/15',
    text: 'text-status-provisional',
    borderL: 'border-l-status-provisional',
  },
  {
    value: 'CONFIRMED',
    label: 'Confirmed',
    description: 'Locked in — contract signed and deposit received.',
    creatable: true,
    accent: 'bg-status-confirmed',
    tint: 'bg-status-confirmed/15',
    text: 'text-status-confirmed',
    borderL: 'border-l-status-confirmed',
  },
  {
    value: 'READY',
    label: 'Ready',
    description: 'Fully prepped — balance invoiced, music form in, logistics resolved.',
    creatable: true,
    accent: 'bg-status-ready',
    tint: 'bg-status-ready/15',
    text: 'text-status-ready',
    borderL: 'border-l-status-ready',
  },
  {
    value: 'COMPLETE',
    label: 'Complete',
    description: 'Played and wrapped up — thank-you sent, post-gig admin done.',
    creatable: true,
    accent: 'bg-status-complete',
    tint: 'bg-status-complete/15',
    text: 'text-status-complete',
    borderL: 'border-l-status-complete',
  },
  {
    value: 'CANCELLED',
    label: 'Cancelled',
    description: 'Cancelled at any point in the lifecycle.',
    creatable: false,
    accent: 'bg-status-cancelled',
    tint: 'bg-status-cancelled/15',
    text: 'text-status-cancelled',
    borderL: 'border-l-status-cancelled',
  },
] as const satisfies readonly BookingStatusRow[];

// Compile-time coverage guard. If a status is added to the BookingStatus union and not to
// the table above, Exclude<> resolves to that member, which fails the `extends never`
// constraint here — so a status cannot be half-added. This is also what makes the casts in
// statusColumn() sound: coverage is proven, so the Record is total.
type AssertNever<T extends never> = T;
export type _BookingStatusCoverage = AssertNever<
  Exclude<BookingStatus, (typeof BOOKING_STATUSES)[number]['value']>
>;

/**
 * Lifts one column out of a vocabulary table into the `Record<Member, …>` shape call sites
 * expect. This is how every label/token map below is produced instead of being written out
 * a second time. The cast is sound because each table carries a coverage guard proving it
 * holds every member of its union, so the Record is total by construction.
 */
function column<V extends string, R extends { value: V }, K extends keyof R>(
  rows: readonly R[],
  key: K,
): Record<V, R[K]> {
  return Object.fromEntries(rows.map((row) => [row.value, row[key]])) as Record<V, R[K]>;
}

const statusColumn = <K extends keyof BookingStatusRow>(key: K) =>
  column(BOOKING_STATUSES, key);

export const STATUS_ORDER: BookingStatus[] = BOOKING_STATUSES.map((row) => row.value);

// System checklist goals that only apply when the musician's song-request form is enabled.
// Gated in the Settings configurator (locked off when the form is disabled). Kept as a single
// key reference — not a duplicate of the backend goal catalogue (the #615 single-source rule):
// the catalogue carries no music-gating flag, so the one gated goal is named here. If a second
// gated goal ever appears, prefer surfacing the flag on the defaults contract (a #620 concern).
export const MUSIC_FORM_GATED_CHECKLIST_KEYS: readonly string[] = ['gather_song_requests'];

export function statusGte(current: BookingStatus, threshold: BookingStatus): boolean {
  return STATUS_ORDER.indexOf(current) >= STATUS_ORDER.indexOf(threshold);
}

// The five forward lifecycle stages, in order — STATUS_ORDER minus the CANCELLED off-ramp.
// COMPLETE is terminal: no goals are worked on during it.
export const FORWARD_STATUSES: BookingStatus[] = STATUS_ORDER.filter((s) => s !== 'CANCELLED');

// A goal is worked on — and reminded about — during the stage BEFORE its requiredForStatus
// (e.g. a goal required FOR Confirmed is chased while still Provisional). Derived from the
// forward order so it cannot drift if a stage is ever added.
export function statusBefore(status: BookingStatus): BookingStatus | null {
  const i = FORWARD_STATUSES.indexOf(status);
  return i > 0 ? FORWARD_STATUSES[i - 1] : null;
}

export const BOOKING_STATUS_LABELS = statusColumn('label');

export const STATUS_DESCRIPTIONS = statusColumn('description');

export const CREATABLE_BOOKING_STATUSES: BookingStatus[] = BOOKING_STATUSES
  .filter((row) => row.creatable)
  .map((row) => row.value);

// Per-status accent background class. Used as a small status marker where a full pill would be
// too heavy — e.g. the onboarding "How GigLoop runs your bookings" stage headers (#661).
export const STATUS_ACCENT_BG = statusColumn('accent');

// The full lifecycle colour set for a status. Consumers pick the columns they need:
// BookingStatusPill takes tint+text+borderL, StatusCoachingField takes accent+tint+text,
// RemindMeAbout takes text alone. Before this existed each of them kept its own copy.
export interface StatusTokens {
  accent: string;
  tint: string;
  text: string;
  borderL: string;
}

export const STATUS_TOKENS: Record<BookingStatus, StatusTokens> = Object.fromEntries(
  BOOKING_STATUSES.map(({ value, accent, tint, text, borderL }) => [
    value,
    { accent, tint, text, borderL },
  ]),
) as Record<BookingStatus, StatusTokens>;

// Plain-English overview of what each default checklist goal's journey includes (distilled from
// its steps), shown in the onboarding "How GigLoop runs your bookings" orientation step (#661).
// Keyed by the goal's catalogue key. A goal with no entry here simply shows no summary line.
export const GOAL_SUMMARIES: Record<string, string> = {
  get_the_quote_accepted: 'Set your fee and email the quote — GigLoop nudges you to chase the client until they say yes.',
  get_deposit_paid:       'Create, issue and send the deposit invoice, then GigLoop tracks the payment landing.',
  get_contract_signed:    'Draft the contract and send it over — the client signs it online.',
  add_venue:              'Pop in the venue once it’s booked so travel and logistics are ready.',
  build_itinerary:        'Set out your sets and running order for the day.',
  get_the_balance_paid:   'Send the balance invoice as the gig nears, then GigLoop tracks it paid.',
  gather_song_requests:   'Publish your music form and invite the client — they add requests when ready.',
  play_the_gig:           'The big day — mark it played when you’re done.',
  send_thank_you:         'A week after, GigLoop reminds you to send a thank-you.',
};

// A package's category is drawn from the event-type vocabulary above, in its short register.
export const PACKAGE_CATEGORY_LABELS = column(EVENT_TYPE_ROWS, 'shortLabel');

export const PACKAGE_CATEGORY_ORDER: EventType[] = EVENT_TYPE_ROWS.map((row) => row.value);

// ─── Invoice lifecycle ───────────────────────────────────────────────────────
// The invoice status vocabulary, declared ONCE (CLAUDE.md: one declaration per
// vocabulary) — previously hand-written a second time inside InvoiceStatusPill,
// with no compile-time proof every status was covered. Mirrors the booking-status
// table's shape; see its header comment above for the colour-column contract.
// VOID is the one row off the `status-<slug>` stem (bg-muted/text-void/border-l-muted)
// — a deliberately neutral, not-a-lifecycle-colour treatment. (#916). Text uses the
// VOID-specific `text-void` token, not `text-muted` — text-muted on its own bg-muted
// wash fails AA contrast (see ADR-0039's "Amended by #977"; fixed by #1004).
export interface InvoiceStatusRow {
  value: InvoiceStatus;
  label: string;
  tint: string;
  text: string;
  borderL: string;
}

const INVOICE_STATUSES = [
  { value: 'DRAFT',  label: 'Draft',  tint: 'bg-status-complete/15',    text: 'text-status-complete',    borderL: 'border-l-status-complete'    },
  { value: 'ISSUED', label: 'Issued', tint: 'bg-status-enquiry/15',     text: 'text-status-enquiry',     borderL: 'border-l-status-enquiry'     },
  { value: 'SENT',   label: 'Sent',   tint: 'bg-status-provisional/15', text: 'text-status-provisional', borderL: 'border-l-status-provisional' },
  { value: 'PAID',   label: 'Paid',   tint: 'bg-status-confirmed/15',   text: 'text-status-confirmed',   borderL: 'border-l-status-confirmed'   },
  { value: 'VOID',   label: 'Void',   tint: 'bg-muted/40',              text: 'text-void',               borderL: 'border-l-muted'              },
] as const satisfies readonly InvoiceStatusRow[];

export type _InvoiceStatusCoverage = AssertNever<
  Exclude<InvoiceStatus, (typeof INVOICE_STATUSES)[number]['value']>
>;

export const INVOICE_STATUS_ORDER: InvoiceStatus[] = INVOICE_STATUSES.map((row) => row.value);

export const INVOICE_STATUS_LABELS = column(INVOICE_STATUSES, 'label');

export interface InvoiceStatusTokens {
  tint: string;
  text: string;
  borderL: string;
}

export const INVOICE_STATUS_TOKENS: Record<InvoiceStatus, InvoiceStatusTokens> = Object.fromEntries(
  INVOICE_STATUSES.map(({ value, tint, text, borderL }) => [value, { tint, text, borderL }]),
) as Record<InvoiceStatus, InvoiceStatusTokens>;

// Not a member of InvoiceStatus — an overdue invoice keeps its real status but is
// visually overridden in the pill. Named here so the component carries no inline
// Tailwind literals, without corrupting the coverage-guarded table with a fake row.
export const INVOICE_OVERDUE_TOKENS: { label: string } & InvoiceStatusTokens = {
  label: 'Overdue',
  tint: 'bg-status-cancelled/15',
  text: 'text-status-cancelled',
  borderL: 'border-l-status-cancelled',
};

// ─── Band member lifecycle (ADR-0072 §5) ────────────────────────────────────
// ADDED -> INVITED -> CONFIRMED | DECLINED, declared once (CLAUDE.md: one declaration per
// vocabulary) — mirrors the booking/invoice status tables' shape. Every transition is
// organiser-driven from the Band sheet in this slice (no portal actor until #880), so there is no
// separate "legal next status" list here — ADDED -> CONFIRMED is deliberately reachable directly.
// The Band card's directory grouping (#887, ADR-0072 §6) — "who has answered" bucketed into
// Confirmed / Waiting on / Still to sort. ADDED and DECLINED both still need the organiser's
// attention (invite, or find a replacement), so both land under "Still to sort".
export type BandMemberAnswerGroup = 'Confirmed' | 'Waiting on' | 'Still to sort';

export interface BandMemberStatusRow {
  value: BookingBandMemberStatus;
  label: string;
  tint: string;
  text: string;
  borderL: string;
  answerGroup: BandMemberAnswerGroup;
}

const BAND_MEMBER_STATUSES = [
  { value: 'ADDED',     label: 'Added',     tint: 'bg-status-enquiry/15',     text: 'text-status-enquiry',     borderL: 'border-l-status-enquiry',     answerGroup: 'Still to sort' },
  { value: 'INVITED',   label: 'Invited',   tint: 'bg-status-provisional/15', text: 'text-status-provisional', borderL: 'border-l-status-provisional', answerGroup: 'Waiting on'    },
  { value: 'CONFIRMED', label: 'Confirmed', tint: 'bg-status-confirmed/15',   text: 'text-status-confirmed',   borderL: 'border-l-status-confirmed',   answerGroup: 'Confirmed'     },
  { value: 'DECLINED',  label: 'Declined',  tint: 'bg-status-cancelled/15',   text: 'text-status-cancelled',   borderL: 'border-l-status-cancelled',   answerGroup: 'Still to sort' },
] as const satisfies readonly BandMemberStatusRow[];

export type _BandMemberStatusCoverage = AssertNever<
  Exclude<BookingBandMemberStatus, (typeof BAND_MEMBER_STATUSES)[number]['value']>
>;

export const BAND_MEMBER_STATUS_ORDER: BookingBandMemberStatus[] = BAND_MEMBER_STATUSES.map((row) => row.value);

export const BAND_MEMBER_STATUS_LABELS = column(BAND_MEMBER_STATUSES, 'label');

export const BAND_MEMBER_ANSWER_GROUP = column(BAND_MEMBER_STATUSES, 'answerGroup');

// The Players card puts the most settled group first. Reverse the status table's first-seen group
// order (Added → Invited → Confirmed), deduplicating the shared "Still to sort" group.
export const BAND_MEMBER_ANSWER_GROUP_ORDER = [
  ...new Set(BAND_MEMBER_STATUSES.map((row) => row.answerGroup)),
].reverse();

export type _BandMemberAnswerGroupCoverage = AssertNever<
  Exclude<BandMemberAnswerGroup, (typeof BAND_MEMBER_ANSWER_GROUP_ORDER)[number]>
>;

export interface BandMemberStatusTokens {
  tint: string;
  text: string;
  borderL: string;
}

export const BAND_MEMBER_STATUS_TOKENS: Record<BookingBandMemberStatus, BandMemberStatusTokens> = Object.fromEntries(
  BAND_MEMBER_STATUSES.map(({ value, tint, text, borderL }) => [value, { tint, text, borderL }]),
) as Record<BookingBandMemberStatus, BandMemberStatusTokens>;

// ─── Checklist step state (ADR-0057, amended by ADR-0074 §5) ────────────────────────────────
// PENDING -> COMPLETE | FAILED | DECLINED, declared once (CLAUDE.md: one declaration per
// vocabulary). DECLINED is general — any step can reach it, never gated to band steps — and is
// terminal + non-contributing: excluded from GoalRow's milestone progress exactly like a step
// that never existed, and it never renders red (only FAILED means "unexpected"; a decline is an
// ordinary, expected outcome, so it shares COMPLETE's muted tone rather than FAILED's).
const CHECKLIST_STEP_STATES = [
  { value: 'PENDING',  label: 'Pending',  textClass: 'text-border' },
  { value: 'COMPLETE', label: 'Complete', textClass: 'text-muted'  },
  { value: 'FAILED',   label: 'Failed',   textClass: 'text-status-cancelled' },
  { value: 'DECLINED', label: 'Declined', textClass: 'text-muted'  },
] as const satisfies readonly { value: ChecklistStepState; label: string; textClass: string }[];

export type _ChecklistStepStateCoverage = AssertNever<
  Exclude<ChecklistStepState, (typeof CHECKLIST_STEP_STATES)[number]['value']>
>;

export const CHECKLIST_STEP_STATE_TEXT_CLASS = column(CHECKLIST_STEP_STATES, 'textClass');

// ─── Logistics fields ────────────────────────────────────────────────────────
// The system fields inside a booking's free-form `logistics` blob, declared once. The
// `group` column carries a real structural split, not a display grouping: ANCHORS are
// Itinerary-owned time anchors, DETAILS are Details-owned. A Details save must preserve the
// anchors or a wholesale logistics write wipes the Itinerary. Anything in `logistics` that
// is NOT in this table is a user-defined custom field — which is why the key list has to be
// exact, and why four components each keeping their own copy of it was a hazard.
export interface LogisticsFieldRow {
  value: string;
  label: string;
  /** Key into PACKAGE_ICON_MAP. */
  icon: string;
  group: 'anchor' | 'detail';
  control: 'input' | 'select' | 'textarea';
  /** Whether this built-in field type is fixed as band-facing by domain default (ADR-0072 §4/§6).
   *  Custom logistics entries use their own `BookingLogisticsEntry.shareWithBand` flag instead.
   *  No sharing badge is shown (ADR-0073 §7). */
  shareWithBand: boolean;
  /** Present (true) only on a field gated behind Band members v1 (#888) — absent means always on,
   *  flag or no flag. */
  bandOnly?: true;
  /** The dep-profile Contact field paired with this logistics field (ADR-0072 §4) — declared as
   *  data so a future field can never be added half-paired. No prefill wiring exists yet; #880
   *  is what reads this pairing. */
  profileField?: 'travelNotes' | 'outfitNotes';
}

const LOGISTICS_FIELDS = [
  { value: 'arrivalTime',       label: 'Arrival time',       icon: 'clock',    group: 'anchor', control: 'input',    shareWithBand: true  },
  { value: 'soundCheckTime',    label: 'Soundcheck time',    icon: 'music',    group: 'anchor', control: 'input',    shareWithBand: true  },
  { value: 'finishTime',        label: 'Finish time',        icon: 'moon',     group: 'anchor', control: 'input',    shareWithBand: true  },
  // The client's dress-code SPEC — not shared with the band as-is; `outfits` below is the
  // leader's own IMPLEMENTATION of it, in the leader's words (ADR-0072 §4).
  { value: 'dressCode',         label: 'Dress code',         icon: 'shirt',    group: 'detail', control: 'select',   shareWithBand: false },
  { value: 'performanceSpace',  label: 'Performance space',  icon: 'mic-2',    group: 'detail', control: 'textarea', shareWithBand: true  },
  { value: 'foodProvided',      label: 'Food provided',      icon: 'utensils', group: 'detail', control: 'textarea', shareWithBand: true  },
  { value: 'greenRoom',         label: 'Green room',         icon: 'sofa',     group: 'detail', control: 'textarea', shareWithBand: true  },
  { value: 'equipmentRequired', label: 'Equipment required', icon: 'volume-2', group: 'detail', control: 'textarea', shareWithBand: true  },
  {
    value: 'travelPlan', label: 'Travel plan', icon: 'car', group: 'detail', control: 'textarea',
    shareWithBand: true, bandOnly: true, profileField: 'travelNotes',
  },
  {
    value: 'outfits', label: 'Outfits', icon: 'shirt', group: 'detail', control: 'textarea',
    shareWithBand: true, bandOnly: true, profileField: 'outfitNotes',
  },
] as const satisfies readonly LogisticsFieldRow[];

type LogisticsRow = (typeof LOGISTICS_FIELDS)[number];
type AnchorRow = Extract<LogisticsRow, { group: 'anchor' }>;
type DetailRow = Extract<LogisticsRow, { group: 'detail' }>;

// Unlike BookingStatus/EventType these keys have no union type to be checked against — the
// table IS the definition, so the key types derive from it rather than guarding it.
export type LogisticsAnchorKey = AnchorRow['value'];
export type LogisticsDetailKey = DetailRow['value'];

export const LOGISTICS_ANCHOR_FIELDS: ReadonlyArray<{ key: LogisticsAnchorKey; label: string }> =
  LOGISTICS_FIELDS.filter((row): row is AnchorRow => row.group === 'anchor')
    .map(({ value, label }) => ({ key: value, label }));

export const LOGISTICS_DETAIL_FIELDS: ReadonlyArray<{
  key: LogisticsDetailKey;
  label: string;
  control: LogisticsFieldRow['control'];
}> = LOGISTICS_FIELDS.filter((row): row is DetailRow => row.group === 'detail')
  .map(({ value, label, control }) => ({ key: value, label, control }));

/** The Itinerary-owned time anchors. The Details atom must NOT touch or re-emit these. */
export const LOGISTICS_TIME_KEYS: readonly LogisticsAnchorKey[] =
  LOGISTICS_ANCHOR_FIELDS.map((field) => field.key);

export const LOGISTICS_DETAIL_KEYS: readonly LogisticsDetailKey[] =
  LOGISTICS_DETAIL_FIELDS.map((field) => field.key);

/** Every system key. Whatever remains in `logistics` is a genuine user custom field. */
export const LOGISTICS_SYSTEM_KEYS: readonly string[] = LOGISTICS_FIELDS.map((row) => row.value);

export const LOGISTICS_FIELD_LABELS = column(LOGISTICS_FIELDS, 'label');

/** Whether a system field is fixed as band-facing by domain default (#888). */
export const LOGISTICS_FIELD_SHARE_WITH_BAND = column(LOGISTICS_FIELDS, 'shareWithBand');

/** Fields gone entirely with VITE_FEATURE_BAND_MEMBERS off (#888) — derived from the table so no
 *  consuming component hardcodes 'travelPlan'/'outfits' itself. */
export const LOGISTICS_BAND_ONLY_KEYS: readonly LogisticsDetailKey[] = LOGISTICS_FIELDS
  .filter((row): row is DetailRow & { bandOnly: true } => 'bandOnly' in row && row.bandOnly === true)
  .map((row) => row.value);

/** The dep-profile Contact field paired with each logistics field (ADR-0072 §4) — declared as data
 *  so a future field can never be added half-paired. No prefill wiring reads this yet (#880 does).
 *  Absent (not `undefined`-valued) for an unpaired field, since `profileField` isn't a common key
 *  across every row. */
export const LOGISTICS_PROFILE_FIELD_PAIRING: Partial<Record<LogisticsDetailKey, 'travelNotes' | 'outfitNotes'>> =
  Object.fromEntries(
    LOGISTICS_FIELDS
      .filter((row): row is DetailRow & { profileField: 'travelNotes' | 'outfitNotes' } => 'profileField' in row)
      .map((row) => [row.value, row.profileField]),
  );

export const PACKAGE_ICON_MAP: Record<string, LucideIcon> = {
  clock: Clock,
  music: Music,
  'mic-2': Mic2,
  guitar: Guitar,
  piano: Piano,
  drum: Drum,
  church: Church,
  cake: Cake,
  wine: Wine,
  star: Star,
  heart: Heart,
  'glass-water': GlassWater,
  utensils: Utensils,
  moon: Moon,
  briefcase: Briefcase,
  'music-2': Music2,
  sparkles: Sparkles,
  radio: Radio,
  headphones: Headphones,
  'volume-2': Volume2,
  users: Users,
  shirt: Shirt,
  sofa: Sofa,
  car: Car,
};

export const PACKAGE_ICON_OPTIONS = Object.keys(PACKAGE_ICON_MAP);

export const LOGISTICS_FIELD_ICONS = column(LOGISTICS_FIELDS, 'icon');

export const DRESS_CODE_OPTIONS = [
  'Smart Casual',
  'Formal',
  'Black Tie',
  'Morning Dress',
  'Casual',
  'Cocktail',
];

// The reminder concerns, in Builder spine order — the order the New Booking form (#560) renders
// the per-concern "Remind me about" controls so the create surface matches the Builder.
const REMINDER_CONCERNS = [
  { value: 'overview',  label: 'Overview'  },
  { value: 'people',    label: 'People'    },
  { value: 'venue',     label: 'Venue'     },
  { value: 'itinerary', label: 'Itinerary' },
  { value: 'music',     label: 'Music'     },
] as const satisfies readonly { value: ReminderConcern; label: string }[];

export type _ReminderConcernCoverage = AssertNever<
  Exclude<ReminderConcern, (typeof REMINDER_CONCERNS)[number]['value']>
>;

export const REMINDER_CONCERN_ORDER: ReminderConcern[] = REMINDER_CONCERNS.map((row) => row.value);

export const REMINDER_CONCERN_LABELS = column(REMINDER_CONCERNS, 'label');

// The muted "Not visible …" hint copy for each portal-visibility ReasonCode (ADR-0054). The API
// returns the stable ReasonCode; this ordered table is the only place the English lives, and both
// audience maps are derived from it.
const PORTAL_VISIBILITY_REASON_COPY_ROWS = [
  { value: 'until_sent', client: 'Not visible until sent', band: 'Not visible until sent' },
  { value: 'until_published', client: 'Not visible until published', band: 'Not visible until published' },
  { value: 'voided', client: 'Not visible — voided', band: 'Not visible — voided' },
  { value: 'not_shared', client: 'Not visible to client', band: 'Not visible to players' },
  { value: 'cancelled', client: 'Not visible — cancelled', band: 'Not visible — cancelled' },
  { value: 'other_booking', client: 'Not visible — belongs to the series', band: 'Not visible — belongs to another booking' },
  { value: 'no_players_yet', client: 'Not visible — no players yet', band: 'Not visible — no players yet' },
] as const satisfies readonly {
  value: PortalVisibilityReason;
  client: string;
  band: string;
}[];

export type _PortalVisibilityReasonCoverage = AssertNever<
  Exclude<PortalVisibilityReason, (typeof PORTAL_VISIBILITY_REASON_COPY_ROWS)[number]['value']>
>;

export const PORTAL_VISIBILITY_REASON_COPY = column(PORTAL_VISIBILITY_REASON_COPY_ROWS, 'client');
export const BAND_PORTAL_VISIBILITY_REASON_COPY = column(PORTAL_VISIBILITY_REASON_COPY_ROWS, 'band');

// Portal theme choices, in display order. Consumed by the shared branding controls
// (features/portal/BrandingControls) and anywhere a theme needs labelling.
export const PORTAL_THEME_OPTIONS: { value: PortalTheme; label: string; description: string }[] = [
  { value: 'LIGHT_MODERN',   label: 'Light Modern',   description: 'Clean, sans-serif' },
  { value: 'LIGHT_ROMANTIC', label: 'Light Romantic', description: 'Soft, script font' },
  { value: 'BOLD_MODERN',    label: 'Bold Modern',    description: 'Dark, contemporary' },
  { value: 'BOLD_ROMANTIC',  label: 'Bold Romantic',  description: 'Dark, elegant script' },
];

// Onboarding wizard steps (PRD #478 — 5-step guided activation). The single source of
// truth for the wizard order, progress-indicator labels, and each step's route. Step
// pages derive their prev/next targets from this order via stepNav() (features/onboarding/steps),
// so the sequence can never drift between the indicator and the pages. Step 1 is required;
// steps 2–5 are skippable. The `label` is the short pill caption; the full step title lives
// on each page's PageHeader.
export interface OnboardingStep {
  path: string;
  label: string;
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  { path: '/onboarding/profile',   label: 'Business' },
  { path: '/onboarding/checklist', label: 'Bookings' },
  { path: '/onboarding/packages',  label: 'Packages' },
  { path: '/onboarding/portal',    label: 'Portal' },
  { path: '/onboarding/songs',     label: 'Songs' },
];

// ─── Nav destinations & quick-action creates (ADR-0067 §6) ──────────────────
// Canonical registry behind AppShell's nav (sidebar + mobile tab bar + More
// sheet) AND the future command palette's quick-actions mode — declared once
// per the "one declaration per vocabulary" rule so AppShell no longer hand-
// writes a second `primaryNav`/`secondaryNav` copy. The palette itself is a
// later slice (#796+); this table is a pure prefactor with no behaviour change.
//
// Unlike BookingStatus/EventType there is no pre-existing external union to
// guard coverage against — same situation as LOGISTICS_FIELDS above — so
// `id`/`group` types are derived from the table rather than checked against
// an enum. `keywords` has no consumer yet; it exists for the palette's future
// cmdk synonym search (e.g. "add gig" → New Booking, "songs"/"setlist" →
// Repertoire — ADR-0067 §6).
export interface NavDestinationRow {
  id: string;
  label: string;
  route: string;
  icon: LucideIcon;
  group: 'primary' | 'secondary';
  keywords: readonly string[];
}

const NAV_DESTINATIONS_TABLE = [
  { id: 'dashboard',   label: 'Dashboard',         route: '/admin',            icon: LayoutDashboard, group: 'primary',   keywords: ['dashboard', 'home'] },
  { id: 'bookings',    label: 'Bookings',          route: '/admin/bookings',   icon: CalendarDays,    group: 'primary',   keywords: ['bookings', 'gigs', 'calendar'] },
  { id: 'contacts',    label: 'Contacts',          route: '/admin/contacts',   icon: Users,           group: 'primary',   keywords: ['contacts', 'clients', 'customers'] },
  { id: 'repertoire',  label: 'Repertoire',        route: '/admin/repertoire', icon: Music2,          group: 'primary',   keywords: ['repertoire', 'songs', 'setlist'] },
  { id: 'packages',    label: 'Package Templates', route: '/admin/packages',  icon: Package,          group: 'secondary', keywords: ['packages', 'package templates'] },
  { id: 'templates',   label: 'Templates',         route: '/admin/templates', icon: FileText,         group: 'secondary', keywords: ['templates', 'email templates', 'communication templates'] },
  { id: 'settings',    label: 'Settings',          route: '/admin/settings',  icon: Settings,         group: 'secondary', keywords: ['settings', 'preferences'] },
] as const satisfies readonly NavDestinationRow[];

export type NavDestinationId = (typeof NAV_DESTINATIONS_TABLE)[number]['id'];

export const NAV_DESTINATIONS: readonly NavDestinationRow[] = NAV_DESTINATIONS_TABLE;

// Derived views AppShell renders from — never a second hand-written list.
export const PRIMARY_NAV_DESTINATIONS: readonly NavDestinationRow[] =
  NAV_DESTINATIONS.filter((row) => row.group === 'primary');

export const SECONDARY_NAV_DESTINATIONS: readonly NavDestinationRow[] =
  NAV_DESTINATIONS.filter((row) => row.group === 'secondary');

// The two route-based creates from ADR-0067 §6 — pure navigations to a form,
// same as the nav destinations above (no in-place create, no mutation).
export interface QuickActionCreateRow {
  id: string;
  label: string;
  route: string;
  icon: LucideIcon;
  keywords: readonly string[];
}

export const QUICK_ACTION_CREATES = [
  { id: 'new-booking', label: 'New Booking', route: '/admin/bookings/new', icon: CalendarPlus, keywords: ['new booking', 'add gig', 'create booking'] },
  { id: 'new-contact', label: 'New Contact', route: '/admin/contacts/new', icon: UserPlus,      keywords: ['new contact', 'add contact', 'add client'] },
] as const satisfies readonly QuickActionCreateRow[];

// The command palette's Actions section (ADR-0067 §6). A row is either a navigation (`route`) or
// an in-place command the palette's container performs (`command`) — the `kind` column
// discriminates, so the palette never special-cases a command by id. Navigations are derived from
// the two tables above; commands are declared once in QUICK_ACTION_COMMANDS and may be gated
// behind a feature flag (`flag`).
interface QuickActionBase {
  id: string;
  label: string;
  icon: LucideIcon;
  keywords: readonly string[];
}

export interface NavigateQuickAction extends QuickActionBase {
  kind: 'navigate';
  route: string;
}

export interface CommandQuickActionRow extends QuickActionBase {
  kind: 'command';
  command: 'toggle-appearance';
  /** Env flag that must be on for the command to be offered (default-off flags, ADR-0075). */
  flag?: string;
}

export type QuickAction = NavigateQuickAction | CommandQuickActionRow;

export const QUICK_ACTION_COMMANDS = [
  { id: 'toggle-appearance', kind: 'command', command: 'toggle-appearance', label: 'Toggle appearance', icon: SunMoon, keywords: ['appearance', 'dark mode', 'light mode', 'theme', 'dark', 'light'], flag: APPEARANCE_FLAG },
] as const satisfies readonly CommandQuickActionRow[];

// The nine pure navigations — the seven section destinations then the two creates. The nav rows
// carry an extra `group` column the palette ignores, so each is projected to the shared shape.
function toNavigateAction({ id, label, route, icon, keywords }: QuickActionCreateRow): NavigateQuickAction {
  return { id, label, route, icon, keywords, kind: 'navigate' };
}

export const QUICK_ACTIONS: readonly NavigateQuickAction[] = [...NAV_DESTINATIONS, ...QUICK_ACTION_CREATES].map(toNavigateAction);

/** The creates, pinned above Recent on cold open (New Booking first). */
export const PINNED_QUICK_ACTIONS: readonly NavigateQuickAction[] = QUICK_ACTION_CREATES.map(toNavigateAction);

// ─── Musician decorations (#858, docs/musician-decorations-grill.md) ────────
// The woodcut score-cover ornament pool. Declared once here per the "one
// declaration per vocabulary" rule — MusicianDecoration derives its asset map
// and its random pick from this table, and nothing hand-writes a second list.
//
// Unlike BookingStatus/EventType there is no pre-existing external union to
// guard coverage against — same situation as LOGISTICS_FIELDS and
// NAV_DESTINATIONS above — so MusicianFigure is derived from the table rather
// than checked against an enum, and a coverage guard would be vacuous.
//
// Assets are statically imported (not a `public/` URL string) so Vite
// content-hashes and optimises them. Every figure shares one square crop, which
// is what makes a random draw safe: any figure is interchangeable in the slot.
export interface MusicianFigureRow {
  value: string;
  asset: string;
  /** Human-readable, for the story's caption only — never announced to assistive tech. */
  description: string;
  /**
   * The explicit dark-mode decision (ADR-0085 §4). Required, so a new figure cannot
   * be added without being judged on the dark surface: `keep` renders it unchanged,
   * `invert` flips the ink to light, `hide` doesn't render it at all.
   */
  dark: MusicianFigureDarkTreatment;
}

export type MusicianFigureDarkTreatment = 'keep' | 'invert' | 'hide';

// Literal Tailwind strings — a built `dark:${x}` is invisible to the scanner and purged.
export const MUSICIAN_DARK_CLASSES = {
  keep: '',
  invert: 'dark:invert',
  hide: 'dark:hidden',
} as const satisfies Record<MusicianFigureDarkTreatment, string>;

const MUSICIAN_FIGURES = [
  { value: 'trumpeter', asset: trumpeterFigure, description: 'Trumpeter, standing, horn raised', dark: 'keep' },
  { value: 'violinist', asset: violinistFigure, description: 'Violinist, standing, bow drawn', dark: 'keep' },
] as const satisfies readonly MusicianFigureRow[];

export type MusicianFigure = (typeof MUSICIAN_FIGURES)[number]['value'];

export const MUSICIAN_FIGURE_ORDER: MusicianFigure[] = MUSICIAN_FIGURES.map((row) => row.value);

export const MUSICIAN_FIGURE_ASSETS = column(MUSICIAN_FIGURES, 'asset');

export const MUSICIAN_FIGURE_DESCRIPTIONS = column(MUSICIAN_FIGURES, 'description');

export const MUSICIAN_FIGURE_DARK = column(MUSICIAN_FIGURES, 'dark');

/** The literal Tailwind class each figure takes in dark mode — one lookup for the component. */
export const MUSICIAN_FIGURE_DARK_CLASSES = Object.fromEntries(
  MUSICIAN_FIGURE_ORDER.map((figure) => [figure, MUSICIAN_DARK_CLASSES[MUSICIAN_FIGURE_DARK[figure]]]),
) as Record<MusicianFigure, string>;

// Tailpiece — the ornament that closes a movement. The stage-advance dialog is a
// bottom sheet on mobile, so this stays small enough to keep the actions above the
// fold. A starting point, tuned by eye in the story (the grill left it deliberately
// unspecified); the floor is set by the hatching, which muddies at icon size.
export const MUSICIAN_TAILPIECE_PX = 96;

// ─── Lineup size names (ADR-0084 §2, #1056) ─────────────────────────────────
// An unnamed lineup reads as its size wherever a lineup name is shown — never "Band", which names
// only the Band sheet and the band portal. One row per size the musician has a word for; anything
// larger falls through to "{n}-piece" (`lineupSizeName` in features/bookings/bandParts.ts).
export interface LineupSizeNameRow {
  parts: number;
  name: string;
}

export const LINEUP_SIZE_NAMES = [
  { parts: 1, name: 'Solo' },
  { parts: 2, name: 'Duo' },
  { parts: 3, name: 'Trio' },
] as const satisfies readonly LineupSizeNameRow[];
