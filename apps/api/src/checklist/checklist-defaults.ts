import { isEnabled } from '../common/featureFlags';

export interface DueDateRule {
  basis: 'bookingDate' | 'bookingCreation';
  offsetDays: number;
}

// A milestone step of a multi-step goal (ADR-0057). The goal (the user-facing row)
// owns ordered steps along the deliverable spine; each step carries the predicate
// that auto-completes it. v1 ships `kind: 'MILESTONE'` only. The step `key` is the
// goal's *unique* flat-template key (e.g. `send_contract`), NOT a bare `send`, so the
// flat predicate registry (a `Record<stepKey, …>`) can never collide — the locked
// precedent for #608's deposit/balance steps.
export interface ChecklistDefaultStep {
  key: string;
  label: string;
  kind: 'MILESTONE' | 'PRECONDITION' | 'FOLLOWUP';
  // How the step reaches COMPLETE — the musician acting now (ACTION) or awaiting an
  // external event (AWAITED). Orthogonal to `completedBy`: a CUSTOMER-completed step
  // is AWAITED. Drives the surfacing omission (passive client waits never nag).
  completeMode: 'ACTION' | 'AWAITED';
  completedBy: 'USER' | 'CUSTOMER' | 'BAND_MEMBER';
  autoCompleteRule: Record<string, unknown> | null;
  // Carried for FOLLOWUP-step anchoring (a later increment); v1 steps have no
  // materialised dueDate column — the surfaced deadline lives on the goal.
  dueDateRule?: DueDateRule | null;
  // A template-only step repeated for each eligible band member; the repository
  // materialises its rows with a member id instead of seeding one null-id row.
  perBandMember?: boolean;
  // Per-member row label, `{name}` substituted with the member's name (e.g. `Brief {name}`).
  memberLabel?: string;
  // Whether a member who declines keeps this row as honest history (the confirmation ratchet,
  // ADR-0074 §5) or loses it (a briefing for someone who is not coming is simply dropped).
  keepsDeclinedHistory?: boolean;
}

export interface ChecklistDefaultItem {
  key: string;
  label: string;
  completedBy: 'USER' | 'CUSTOMER' | 'BAND_MEMBER';
  dependsOn: string[];
  autoCompleteRule: Record<string, unknown> | null;
  requiredForStatus: 'PROVISIONAL' | 'CONFIRMED' | 'READY' | 'COMPLETE' | null;
  dueDateRule: DueDateRule | null;
  enabled?: boolean;
  // Per-concern grouping (ADR-0052). System defaults resolve their concern from the
  // static concern map, so this is left unset for them; a custom global-template item
  // carries its user-chosen concern here so it appears in that section on every booking.
  concern?: string | null;
  // ADR-0057: a multi-step goal owns ordered steps and has `autoCompleteRule: null`
  // (its state rolls up from its steps). An atomic goal has no `steps` and carries its
  // own rule. Present on the contract goal (v1); deposit/balance/song-requests follow.
  steps?: ChecklistDefaultStep[];
}

export const BAND_CHECKLIST_GOAL_KEY = 'get_the_band_confirmed';
export const BAND_BRIEFED_GOAL_KEY = 'get_the_band_briefed';
// Every goal whose per-member steps are materialised from the roster (ADR-0074 §5).
export const BAND_GOAL_KEYS: readonly string[] = [BAND_CHECKLIST_GOAL_KEY, BAND_BRIEFED_GOAL_KEY];
export const BAND_CHECKLIST_FEATURE_FLAG = 'FEATURE_BAND_MEMBERS';

export function isBandGoalKey(key: string | null | undefined): boolean {
  return key != null && BAND_GOAL_KEYS.includes(key);
}

export function isChecklistDefaultAvailable(key: string | null | undefined): boolean {
  return !isBandGoalKey(key) || isEnabled(BAND_CHECKLIST_FEATURE_FLAG);
}

export const CHECKLIST_DEFAULTS: ChecklistDefaultItem[] = [
  {
    // ADR-0057 / #616: the quote deliverable as one multi-step goal — send the quote → the
    // client accepts it. Mirrors the contract goal: the goal carries no rule (its state rolls
    // up from its steps), `completedBy: USER` so it passes the findActionItems USER filter
    // (surfacing then refines to the active step), and a goal-level dueDate of bookingCreation+2
    // (the send deadline, the quote's binding deadline). `quote_accepted` is AWAITED with no
    // system signal (a quote acceptance has no portal event), so it completes by the musician
    // marking the goal done — the locked precedent for a USER-awaited step with no rule. It is
    // USER-completedBy, so per the chase-the-money policy the goal keeps surfacing (chase the
    // sale) until the booking advances past PROVISIONAL.
    key: 'get_the_quote_accepted',
    label: 'Get the quote accepted',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'PROVISIONAL',
    dueDateRule: { basis: 'bookingCreation', offsetDays: 2 },
    steps: [
      // PRECONDITIONS (#618), ordered before the first send — surfaced one at a time, each folds the
      // moment its predicate holds (same predicate across goals ⇒ all co-resolve once satisfied).
      {
        key: 'set_fee_quote',
        label: 'Set the booking fee',
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'bookingField', field: 'fee', operator: 'notNull' },
      },
      {
        key: 'add_email_quote',
        label: "Add the client's email",
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'customerEmail' },
      },
      {
        key: 'send_quote',
        label: 'Send the quote',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'communicationSent', templateTypes: ['quote'] },
        dueDateRule: { basis: 'bookingCreation', offsetDays: 2 },
      },
      {
        key: 'quote_accepted',
        label: 'Client accepts the quote',
        kind: 'MILESTONE',
        completeMode: 'AWAITED',
        completedBy: 'USER',
        autoCompleteRule: null,
      },
    ],
  },
  {
    // ADR-0057 / #608 / #617: the deposit billing deliverable as one multi-step goal — create the
    // invoice → issue it → send it to the client → the deposit lands. Mirrors the contract goal:
    // the goal carries no rule (state rolls up from its steps), `completedBy: USER` so it passes
    // the findActionItems USER filter (surfacing then refines to the active step), and a goal-level
    // dueDate of -30 (the received deadline — the latest the cluster dates against, so the goal
    // keeps surfacing through the awaited deposit). #617 splits create from issue: a saved draft
    // completes `create_deposit_invoice` (includeDraft) and surfaces `issue_deposit_invoice` as the
    // active step (the #585 fix made explicit); the draft → issue hop itself is owned by the
    // invoice sheet (ADR-0056 / dec.11), which the checklist shadows as two distinct steps.
    key: 'get_deposit_paid',
    label: 'Get the deposit paid',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'CONFIRMED',
    dueDateRule: { basis: 'bookingDate', offsetDays: -30 },
    steps: [
      // PRECONDITIONS (#618), ordered before the first action.
      {
        key: 'set_fee_deposit',
        label: 'Set the booking fee',
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'bookingField', field: 'fee', operator: 'notNull' },
      },
      {
        key: 'add_email_deposit',
        label: "Add the client's email",
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'customerEmail' },
      },
      {
        // ADR-0057 / #617: the create milestone — satisfied by a draft-or-beyond invoice
        // (includeDraft), so saving a draft advances the goal and surfaces "Issue" as what's left
        // rather than leaving the musician dangling. The draft → issue hop is owned by the invoice
        // sheet (ADR-0056 / dec.11); the checklist shadows both as distinct steps.
        key: 'create_deposit_invoice',
        label: 'Create deposit invoice',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'invoiceExists', isDeposit: true, includeDraft: true },
      },
      {
        // The issue milestone — invoiceExists WITHOUT includeDraft, so a DRAFT does not satisfy it
        // (the #585 fix: a created-but-unissued draft keeps "Issue the invoice" surfaced).
        key: 'issue_deposit_invoice',
        label: 'Issue deposit invoice',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'invoiceExists', isDeposit: true },
      },
      {
        // The outbound send. The deposit usually ships on the contract email
        // (`contract_and_deposit_cover`), so sending that one email completes both this and
        // the contract goal's send step; a standalone `deposit_invoice_cover` also satisfies it.
        key: 'send_deposit_invoice',
        label: 'Send deposit invoice',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: {
          type: 'communicationSent',
          templateTypes: ['deposit_invoice_cover', 'contract_and_deposit_cover'],
        },
      },
      {
        // AWAITED, USER-completedBy — the musician records the payment; it still surfaces (chase /
        // record). Auto-completes when the deposit invoice is PAID (TIM-47 / ADR-0068), reading the
        // live invoice status exactly as `balance_received` does — the `depositReceivedAt` column is
        // retired, so the deposit no longer has a non-invoice payment path the balance never had.
        // Its "Mark as paid" action marks the sent deposit invoice paid.
        key: 'deposit_received',
        label: 'Deposit received',
        kind: 'MILESTONE',
        completeMode: 'AWAITED',
        completedBy: 'USER',
        autoCompleteRule: { type: 'invoicePaid', isDeposit: true },
        dueDateRule: { basis: 'bookingDate', offsetDays: -30 },
      },
    ],
  },
  {
    // Structural setup item (PRD #511 Module D): auto-completes when a venue is chosen.
    // Binds to the venue completeness predicate (Module A) via the `completeness` rule —
    // never re-checks `venueId` independently. A disablable default, like every seeded item.
    //
    // #759: CONFIRMED-staged and ordered *ahead of* the contract goal. Contract variables are
    // substituted at creation and the variable node is replaced by plain text
    // (mail/tiptap-substitute.ts), so a contract created before the venue is set permanently
    // reads "Venue: the venue" — setting the venue later never updates it. Putting venue first
    // in the stage is the light-touch prompt that gets it set while it is still free to fix.
    // A booking confirmed without a venue is shaky in its own right.
    key: 'add_venue',
    label: 'Add venue',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: { type: 'completeness', concern: 'venue' },
    requiredForStatus: 'CONFIRMED',
    dueDateRule: null,
  },
  {
    // ADR-0057 / #607: the first multi-step goal. "Get the contract signed" is the
    // outcome; the system sequences create → send → signed beneath it. The goal carries
    // no rule (its state rolls up from the steps) and a goal-level dueDate of -60 days —
    // the *send* deadline, the first hard musician deadline, which is what surfacing
    // dates against while create/send is the active step (the signing step is CUSTOMER /
    // AWAITED, so never surfaces to the musician). `completedBy: USER` so the goal passes
    // the findActionItems USER filter; surfacing then refines by the active step.
    key: 'get_contract_signed',
    label: 'Get the contract signed',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'CONFIRMED',
    dueDateRule: { basis: 'bookingDate', offsetDays: -60 },
    steps: [
      // PRECONDITIONS (#618), ordered before drafting/sending.
      {
        key: 'set_fee_contract',
        label: 'Set the booking fee',
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'bookingField', field: 'fee', operator: 'notNull' },
      },
      {
        key: 'add_email_contract',
        label: "Add the client's email",
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'customerEmail' },
      },
      {
        key: 'create_contract',
        label: 'Draft the contract',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'bookingField', field: 'activeContract', operator: 'notNull' },
      },
      {
        key: 'send_contract',
        label: 'Send it to the client',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'communicationSent', templateTypes: ['contract_cover', 'contract_and_deposit_cover'] },
        dueDateRule: { basis: 'bookingDate', offsetDays: -60 },
      },
      {
        key: 'contract_signed',
        label: 'Client signs the contract',
        kind: 'MILESTONE',
        completeMode: 'AWAITED',
        completedBy: 'CUSTOMER',
        autoCompleteRule: { type: 'contractSigned' },
        dueDateRule: { basis: 'bookingDate', offsetDays: -45 },
      },
    ],
  },
  {
    // Structural setup item (PRD #511 Module D / #523): auto-completes when sets exist.
    // Binds to the itinerary completeness predicate (Module A) — isConcernComplete returns
    // true for any non-empty state (partial or set), so a booking with template-seeded sets
    // never sees this as a PENDING nag (Story 21: never nag work already done).
    key: 'build_itinerary',
    label: 'Build itinerary',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: { type: 'completeness', concern: 'itinerary' },
    requiredForStatus: 'READY',
    dueDateRule: null,
  },
  {
    // ADR-0057 / #608 / #617: the balance billing deliverable as one multi-step goal, now
    // outcome-framed as "Get the balance paid" (symmetry with get_deposit_paid): create → issue →
    // send → balance received. Goal carries no rule (rolls up), dates against -14 (the send
    // deadline). #617 splits create from issue (the #585 fix, mirrors the deposit) and adds a
    // USER-awaited `balance_received` step. There is no `balanceReceivedAt` field (out of scope —
    // the analytics cash-received lens), so `balance_received` reads the balance invoice's PAID
    // status directly (#653 `invoicePaid`); being USER-awaited it keeps surfacing (chase the money)
    // until paid, and its "Mark as paid" action marks the sent balance invoice paid.
    key: 'get_the_balance_paid',
    label: 'Get the balance paid',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'READY',
    dueDateRule: { basis: 'bookingDate', offsetDays: -14 },
    steps: [
      // PRECONDITIONS (#618), ordered before the first action.
      {
        key: 'set_fee_balance',
        label: 'Set the booking fee',
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'bookingField', field: 'fee', operator: 'notNull' },
      },
      {
        key: 'add_email_balance',
        label: "Add the client's email",
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'customerEmail' },
      },
      {
        // Create milestone — a draft-or-beyond invoice (includeDraft).
        key: 'create_balance_invoice',
        label: 'Create balance invoice',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'invoiceExists', isDeposit: false, includeDraft: true },
      },
      {
        // Issue milestone — a non-DRAFT invoice (the #585 fix).
        key: 'issue_balance_invoice',
        label: 'Issue balance invoice',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'invoiceExists', isDeposit: false },
      },
      {
        // The outbound send that pairs with the issue step (#586). Auto-completes when a
        // balance_invoice_cover email is sent.
        key: 'send_balance_invoice',
        label: 'Send balance invoice',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'communicationSent', templateTypes: ['balance_invoice_cover'] },
        dueDateRule: { basis: 'bookingDate', offsetDays: -14 },
      },
      {
        // AWAITED, USER-completedBy — the musician records the payment. Auto-completes when the
        // balance invoice is PAID (#653); its "Mark as paid" CTA marks the sent balance invoice paid.
        key: 'balance_received',
        label: 'Balance received',
        kind: 'MILESTONE',
        completeMode: 'AWAITED',
        completedBy: 'USER',
        autoCompleteRule: { type: 'invoicePaid', isDeposit: false },
      },
    ],
  },
  {
    // ADR-0057 / #608: the song-requests deliverable as one multi-step goal — invite the client
    // to the music form → they respond with their requests. Goal carries no rule (rolls up),
    // `completedBy: USER` so the goal passes the findActionItems filter while the invite is the
    // active step; once invited, the goal goes quiet — the response step is CUSTOMER/AWAITED, a
    // legitimate passive client wait (never nags). Dates against -30 (the invite, the earliest
    // musician-actionable deadline in the cluster).
    key: 'gather_song_requests',
    label: 'Gather song requests',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'READY',
    dueDateRule: { basis: 'bookingDate', offsetDays: -30 },
    steps: [
      // #533 / #630: set up and publish the form first — this makes it client-visible and mirrors
      // the invoice create → issue → send shape. Ordered before `add_email_music` because
      // publishing needs no client email (only *sending the invite* does), so the precondition
      // gates the invite, not the whole goal. Auto-completes on publish; reverts on un-publish.
      {
        key: 'set_up_and_publish',
        label: 'Set up and publish the music form',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'musicFormPublished' },
      },
      // PRECONDITION (#618): emailing the music-form invite needs the client's email. Ordered
      // immediately before the invite (after publish) so it gates the send, not publication. No fee
      // precondition — the music form is not part of the deal/billing spine.
      {
        key: 'add_email_music',
        label: "Add the client's email",
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'customerEmail' },
      },
      {
        key: 'music_form_invite',
        label: 'Send music form invite',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'communicationSent', templateTypes: ['music_form_invite'] },
      },
      {
        key: 'song_requests',
        label: 'Song requests received',
        kind: 'MILESTONE',
        completeMode: 'AWAITED',
        completedBy: 'CUSTOMER',
        autoCompleteRule: { type: 'musicFormResponse' },
        dueDateRule: { basis: 'bookingDate', offsetDays: -14 },
      },
    ],
  },
  {
    // ADR-0057 / ADR-0074 §5 / #900: the band readiness outcome. The two
    // PRECONDITION steps lead; the per-member invite/confirmation templates are
    // materialised by ChecklistRepository for the booking's active roster.
    key: BAND_CHECKLIST_GOAL_KEY,
    label: 'Get the band confirmed',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'READY',
    dueDateRule: { basis: 'bookingDate', offsetDays: -60 },
    steps: [
      {
        key: 'choose_a_lineup',
        label: 'Choose a lineup',
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'bandHasChairs' },
      },
      {
        key: 'fill_every_chair',
        label: 'Fill every chair',
        kind: 'PRECONDITION',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: { type: 'bandChairsFilled' },
      },
      {
        key: 'invite_band_member',
        label: 'Invite band member',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: {
          type: 'bandMemberStatus',
          completeWhen: ['INVITED', 'CONFIRMED', 'DECLINED'],
        },
        perBandMember: true,
        memberLabel: 'Invite {name}',
        keepsDeclinedHistory: true,
      },
      {
        key: 'band_member_confirmed',
        label: 'Band member confirms',
        kind: 'MILESTONE',
        completeMode: 'AWAITED',
        completedBy: 'BAND_MEMBER',
        autoCompleteRule: {
          type: 'bandMemberStatus',
          completeWhen: ['CONFIRMED'],
          declinedWhen: ['DECLINED'],
        },
        perBandMember: true,
        memberLabel: '{name} confirms',
        keepsDeclinedHistory: true,
      },
    ],
  },
  {
    // ADR-0074 §5 / #901: "does everyone know where to be?" — asked two days out, so it is a
    // COMPLETE-stage goal and renders in a different section from the READY-stage confirmation.
    // One `Brief {name}` step per eligible member, satisfied by the final-details comm reaching
    // that member's contact by email or by `Mark as sent`. The call sheet deliberately has no
    // step: it is a push, not something to chase (ADR-0073).
    key: BAND_BRIEFED_GOAL_KEY,
    label: 'Get the band briefed',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'COMPLETE',
    dueDateRule: { basis: 'bookingDate', offsetDays: -2 },
    steps: [
      {
        key: 'brief_band_member',
        label: 'Brief band member',
        kind: 'MILESTONE',
        completeMode: 'ACTION',
        completedBy: 'USER',
        autoCompleteRule: {
          type: 'bandMemberCommunicationSent',
          templateTypes: ['band_final_details', 'band_final_details_message'],
        },
        perBandMember: true,
        memberLabel: 'Brief {name}',
        keepsDeclinedHistory: false,
      },
    ],
  },
  {
    key: 'play_the_gig',
    label: 'Play the gig',
    completedBy: 'USER',
    dependsOn: [],
    autoCompleteRule: null,
    requiredForStatus: 'COMPLETE',
    dueDateRule: { basis: 'bookingDate', offsetDays: 0 },
  },
  {
    key: 'send_thank_you',
    label: 'Send thank you',
    completedBy: 'USER',
    dependsOn: ['play_the_gig'],
    autoCompleteRule: { type: 'communicationSent', templateTypes: ['thank_you'] },
    requiredForStatus: 'COMPLETE',
    dueDateRule: { basis: 'bookingDate', offsetDays: 7 },
  },
];

// `notBefore` floors a rule-derived date so it never lands in the past (#1106): a short-notice
// booking makes an item due *now*, not N days overdue. Callers pass *now* at seeding, and
// min(now, currentDueDate) on a booking-date recompute so a genuinely overdue item stays overdue.
// Omitted only by the dev seed script, which keeps raw rule dates.
export function computeDueDate(
  rule: DueDateRule | null,
  bookingDate: Date,
  bookingCreatedAt: Date,
  notBefore?: Date,
): Date | null {
  if (!rule) return null;
  const base = new Date(rule.basis === 'bookingDate' ? bookingDate : bookingCreatedAt);
  base.setDate(base.getDate() + rule.offsetDays);
  if (notBefore && base < notBefore) return new Date(notBefore);
  return base;
}

// The floor for a booking-date recompute: the earlier of now and the item's current dueDate,
// so moving the booking date can pull an item forward to now but never launders one that was
// already overdue (#1106).
export function recomputeFloor(now: Date, currentDueDate: Date | null): Date {
  return currentDueDate && currentDueDate < now ? currentDueDate : now;
}

// The `order` to assign an on-demand-seeded reminder (ADR-0052 / PRD #538 Module 4)
// so it lands in template (workflow) position rather than appended. The caller shifts
// every existing item with `order >= this value` by +1 before inserting, so the new
// item slots exactly after the last existing item that precedes it in the template
// (or first, if none precede it). Custom items (no template index) never count as
// "preceding" but are carried along by the shift, preserving their relative order.
export function computeReminderInsertOrder(
  key: string,
  existingItems: Array<{ key: string | null; order: number }>,
): number {
  const templateIndex = (k: string | null): number =>
    k === null ? -1 : CHECKLIST_DEFAULTS.findIndex((d) => d.key === k);
  const newIdx = templateIndex(key);
  const precedingOrders = existingItems
    .filter((i) => {
      const idx = templateIndex(i.key);
      return idx !== -1 && idx < newIdx;
    })
    .map((i) => i.order);
  return precedingOrders.length ? Math.max(...precedingOrders) + 1 : 1;
}

// Stage order (ADR-0057). Used both for the seeding-inclusion rule and for read-merge
// custom-item placement — a custom item files under its own requiredForStatus stage.
const STAGE_ORDER: Array<ChecklistDefaultItem['requiredForStatus']> = [
  null,
  'PROVISIONAL',
  'CONFIRMED',
  'READY',
  'COMPLETE',
];

// ADR-0060: a musician's stored checklist config is an OVERRIDES object, not a snapshot of
// the catalogue. The effective template is derived by merging these overrides onto the
// CURRENT CHECKLIST_DEFAULTS at read time, so catalogue improvements auto-inherit.
export interface ChecklistSystemOverride {
  key: string;
  enabled?: boolean;
  dueDateRule?: DueDateRule | null;
}

export interface ChecklistDefaultsOverrides {
  systemItemOverrides: ChecklistSystemOverride[];
  customItems: ChecklistDefaultItem[];
}

// Structural equality for a due-date rule (ADR-0060 §3 — the sparse-delta compare).
export function dueDateRuleEqual(
  a: DueDateRule | null | undefined,
  b: DueDateRule | null | undefined,
): boolean {
  const an = a ?? null;
  const bn = b ?? null;
  if (an === null || bn === null) return an === bn;
  return an.basis === bn.basis && an.offsetDays === bn.offsetDays;
}

// Parse the stored blob defensively (ADR-0060 §7 — clean start): only the new overrides
// object is honoured. A legacy full-snapshot array or any malformed value is treated as
// "no overrides" so a stale blob reads as the pure current catalogue and never throws.
function parseStoredOverrides(stored: unknown): ChecklistDefaultsOverrides | null {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
  const s = stored as Record<string, unknown>;
  return {
    systemItemOverrides: Array.isArray(s.systemItemOverrides)
      ? (s.systemItemOverrides as ChecklistSystemOverride[])
      : [],
    customItems: Array.isArray(s.customItems) ? (s.customItems as ChecklistDefaultItem[]) : [],
  };
}

// Reduce raw system overrides to genuine deltas from the current catalogue (ADR-0060 §3):
// an override equal to the catalogue default is dropped (so retuned catalogue defaults keep
// reaching the user), and an override for a key the catalogue no longer has is dropped
// (symmetric with drop-on-read). This is what the writer persists.
// The delta for one override against its catalogue default, or null if it matches the default.
function overrideDelta(
  def: ChecklistDefaultItem,
  override: { key: string; enabled?: boolean; dueDateRule?: DueDateRule | null },
): ChecklistSystemOverride | null {
  const delta: ChecklistSystemOverride = { key: override.key };
  let hasDelta = false;
  if (override.enabled !== undefined && override.enabled !== (def.enabled !== false)) {
    delta.enabled = override.enabled;
    hasDelta = true;
  }
  if (
    override.dueDateRule !== undefined &&
    !dueDateRuleEqual(override.dueDateRule, def.dueDateRule)
  ) {
    delta.dueDateRule = override.dueDateRule;
    hasDelta = true;
  }
  return hasDelta ? delta : null;
}

export function sparsifySystemOverrides(
  raw: Array<{ key: string; enabled?: boolean; dueDateRule?: DueDateRule | null }>,
): ChecklistSystemOverride[] {
  const catalogue = new Map(CHECKLIST_DEFAULTS.map((d) => [d.key, d]));
  const sparse: ChecklistSystemOverride[] = [];
  for (const override of raw) {
    const def = catalogue.get(override.key);
    if (!def) continue; // retired key — drop
    const delta = overrideDelta(def, override);
    if (delta) sparse.push(delta);
  }
  return sparse;
}

/** Disable both band goals in the musician's existing sparse defaults, preserving all other
 * checklist preferences and custom items. The same helper backs every "no band" entry point. */
export function disableBandChecklistGoals(
  preferences: Record<string, unknown> | null | undefined,
): ChecklistDefaultsOverrides {
  const stored = (preferences as { checklistDefaults?: unknown } | null | undefined)?.checklistDefaults;
  const current = parseStoredOverrides(stored) ?? { systemItemOverrides: [], customItems: [] };
  const overridesByKey = new Map(current.systemItemOverrides.map((override) => [override.key, override]));

  for (const key of BAND_GOAL_KEYS) {
    overridesByKey.set(key, { ...overridesByKey.get(key), key, enabled: false });
  }

  return {
    systemItemOverrides: sparsifySystemOverrides([...overridesByKey.values()]),
    customItems: current.customItems,
  };
}

/** Apply the shared "no band" answer: persist both goal overrides and clear an earlier skip tip. */
export function applyBandSoloOptOut(
  preferences: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const current = preferences ?? {};
  return {
    ...current,
    checklistDefaults: disableBandChecklistGoals(current),
    onboardingSkippedBandSetup: false,
  };
}

// Slot custom items into their requiredForStatus stage (ADR-0060 §5): within each stage the
// catalogue goals come first (catalogue order), then that stage's custom items (stored order).
// `order` is derived here, never stored.
function mergeCustomItemsByStage(
  systemItems: ChecklistDefaultItem[],
  customItems: ChecklistDefaultItem[],
): ChecklistDefaultItem[] {
  if (customItems.length === 0) return systemItems;
  const groupByStage = (items: ChecklistDefaultItem[]) => {
    const map = new Map<ChecklistDefaultItem['requiredForStatus'], ChecklistDefaultItem[]>();
    for (const item of items) {
      const stage = item.requiredForStatus ?? null;
      const bucket = map.get(stage);
      if (bucket) bucket.push(item);
      else map.set(stage, [item]);
    }
    return map;
  };
  const systemsByStage = groupByStage(systemItems);
  const customsByStage = groupByStage(customItems);
  const result: ChecklistDefaultItem[] = [];
  for (const stage of STAGE_ORDER) {
    result.push(...(systemsByStage.get(stage) ?? []), ...(customsByStage.get(stage) ?? []));
  }
  return result;
}

// ADR-0060: derive the effective checklist template by merging the musician's stored sparse
// overrides onto the CURRENT catalogue. Iterating the catalogue (not the stored list) is what
// makes a retired-key override a non-event — it is simply never looked up (drop-on-read).
export function getChecklistDefaults(
  preferences: Record<string, unknown> | null | undefined,
): ChecklistDefaultItem[] {
  const stored = (preferences as { checklistDefaults?: unknown } | null | undefined)
    ?.checklistDefaults;
  const overrides = parseStoredOverrides(stored);
  const availableDefaults = CHECKLIST_DEFAULTS.filter((item) => isChecklistDefaultAvailable(item.key));
  if (!overrides) return availableDefaults;

  const overrideMap = new Map(overrides.systemItemOverrides.map((o) => [o.key, o]));
  const systemItems = availableDefaults.map((item) => {
    const ov = overrideMap.get(item.key);
    if (!ov) return item;
    const merged: ChecklistDefaultItem = { ...item };
    if (ov.dueDateRule !== undefined) merged.dueDateRule = ov.dueDateRule ?? null;
    if (ov.enabled !== undefined) merged.enabled = ov.enabled;
    return merged;
  });

  return mergeCustomItemsByStage(systemItems, overrides.customItems);
}

// Map BookingStatus to its checklist stage equivalent
const BOOKING_STATUS_TO_STAGE: Record<string, ChecklistDefaultItem['requiredForStatus']> = {
  ENQUIRY: null,
  PROVISIONAL: 'PROVISIONAL',
  CONFIRMED: 'CONFIRMED',
  READY: 'READY',
  COMPLETE: 'COMPLETE',
  CANCELLED: 'COMPLETE',
};

export function filterItemsByStartingStatus(
  items: ChecklistDefaultItem[],
  startingStatus: string,
): ChecklistDefaultItem[] {
  const startingStage = BOOKING_STATUS_TO_STAGE[startingStatus] ?? null;
  const startingIndex = STAGE_ORDER.indexOf(startingStage);

  return items.filter((item) => {
    if (item.enabled === false) return false;
    const itemStageIndex = STAGE_ORDER.indexOf(item.requiredForStatus);
    return itemStageIndex > startingIndex;
  });
}
