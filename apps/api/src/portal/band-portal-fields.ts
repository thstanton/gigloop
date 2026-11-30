// The band portal's declared field projection (#891, ADR-0073 §1/§2). A dep who opens
// `/band/:token` sees the whole gig day, but only through this table — never a spread of the
// booking, its chairs or its members. Private by default: a field added to `Booking` (or to a
// chair/member row) is invisible to the band until someone adds a row here and states why (the
// #805 lesson made structural).
//
// `roster` = what every dep sees about everyone on the gig. `self` = what the token's own member
// sees about themselves. The decisive structural guarantee lives in `BandPortalMapperInput`, not
// just in this table: roster member status is a mapper-only decision input and is never copied into
// output; the token member's status becomes plain-language response copy plus a boolean affordance.
// No member fee or portal token is selected for roster rows. Branding (the musician's business
// identity) is deliberately NOT a row here: it is baseline portal chrome, always returned regardless
// of the cancelled gate, exactly as the client portal always returns `publicProfile` (portal.service.ts).
//
// This module is dependency-free (no NestJS, no Prisma) — a pure function file, matching
// portal-visibility.ts. It is imported by band-portal.service.ts and unit-tested directly here.

import { deriveCallTimes, deriveLineupCallTimes, type ChairCallTime } from '../bookings/call-times';
import { canRespondToBandInvite, type BandMemberStatus } from '../bookings/band-member-status';
import { resolveProjectionVisibility, type PortalAudience, type PortalVisibilityVerdict } from './portal-visibility';

export type BandFieldScope = 'roster' | 'self';

export interface BandPortalRunningOrderSet {
  order: number;
  label: string | null;
  startTime: string | null;
  duration: number;
  packageId: string | null;
}

export interface BandPortalSegment {
  id: string;
  label: string;
  icon: string;
  order: number;
}

// A seat in the roster (ADR-0072 §2, ADR-0084 §3). `memberName` is null for an unfilled part or a
// player who has not confirmed — only a confirmed player's name crosses. `id` is the chair's own id
// (needed for React keys and for `self.ownChairIds` to reference), never the filling member's id.
export interface BandPortalRosterChair {
  id: string;
  role: string;
  memberName: string | null;
  callTimes: ChairCallTime[];
}

export interface BandPortalRosterLineup {
  id: string;
  label: string | null;
  packageLabels: string[];
  chairIds: string[];
}

// One band-facing logistics entry (ADR-0072 §4, ADR-0073 §2). Built-ins carry their portal label
// from the ordered projection table; custom entries carry their stored label.
export interface BandPortalLogisticsEntry {
  key: string;
  value: string;
  label?: string;
}

export interface BandPortalVenueAddress {
  line1: string | null;
  line2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  country: string | null;
}

export interface BandPortalRosterView {
  bookingTitle: string | null;
  bookingDate: string;
  venueName: string | null;
  venueAddress: BandPortalVenueAddress | null;
  venueLatitude: number | null;
  venueLongitude: number | null;
  venueParkingInfo: string | null;
  venueAccessInfo: string | null;
  sets: BandPortalRunningOrderSet[];
  segments: BandPortalSegment[];
  lineups: BandPortalRosterLineup[];
  chairs: BandPortalRosterChair[];
  logistics: BandPortalLogisticsEntry[];
}

export type BandPortalResponseMessage =
  | 'Can you play this gig?'
  | "You're confirmed for this gig."
  | "You said you can't make this one.";

export interface BandPortalSelfPart {
  role: string;
  packageLabels: string[];
}

// What the token's own member sees about themselves. Persisted status is converted to plain-language
// copy and a response affordance; the lifecycle value itself never reaches the projection.
export interface BandPortalSelfView {
  responseMessage: BandPortalResponseMessage;
  canRespond: boolean;
  /** `sessionFee` here is the ONLY place a fee can reach the wire — no roster field carries one. */
  sessionFee: string | null;
  /** This member's own chair ids, for portal highlighting — never a member/contact id. */
  ownChairIds: string[];
  /** The parts this player is assigned to, with the packages each part plays. */
  parts: BandPortalSelfPart[];
  /** Earliest timed set across the packages this player's lineups play. */
  firstPlayingTime: string | null;
}

export interface BandPortalView {
  roster: BandPortalRosterView;
  self: BandPortalSelfView;
}

export interface BandPortalFieldRow {
  key: string;
  scope: BandFieldScope;
  surface: 'identity' | 'venue' | 'itinerary' | 'details' | 'self';
  reason: string;
}

// The field-by-field declaration itself (ADR-0073 §1): every row names its scope and why that
// information crosses. Keep this table as the single source for the projection inventory.
export const BAND_PORTAL_FIELDS = [
  { key: 'bookingTitle', scope: 'roster', surface: 'identity', reason: 'Identifies the engagement without exposing the customer.' },
  { key: 'bookingDate', scope: 'roster', surface: 'identity', reason: 'Tells players when the engagement takes place.' },
  { key: 'venueName', scope: 'roster', surface: 'venue', reason: 'Identifies where the players are performing.' },
  { key: 'venueAddress', scope: 'roster', surface: 'venue', reason: 'Provides the venue address for arrival.' },
  { key: 'venueLatitude', scope: 'roster', surface: 'venue', reason: 'Positions the venue map north to south.' },
  { key: 'venueLongitude', scope: 'roster', surface: 'venue', reason: 'Positions the venue map east to west.' },
  { key: 'venueParkingInfo', scope: 'roster', surface: 'venue', reason: 'Gives players the organiser-provided parking instructions.' },
  { key: 'venueAccessInfo', scope: 'roster', surface: 'venue', reason: 'Gives players the organiser-provided access instructions.' },
  { key: 'sets', scope: 'roster', surface: 'itinerary', reason: 'Shows the performance running order.' },
  { key: 'segments', scope: 'roster', surface: 'itinerary', reason: 'Names the package groupings used by the running order.' },
  { key: 'lineups', scope: 'roster', surface: 'itinerary', reason: 'Shows which parts play each package grouping.' },
  { key: 'chairs', scope: 'roster', surface: 'itinerary', reason: 'Shows the parts and confirmed player names for the gig.' },
  { key: 'logistics', scope: 'roster', surface: 'details', reason: 'Shares booking logistics explicitly marked for the band.' },
  { key: 'responseMessage', scope: 'self', surface: 'self', reason: 'Tells the token holder their response in plain language.' },
  { key: 'canRespond', scope: 'self', surface: 'self', reason: 'Indicates whether the token holder can answer the invitation.' },
  { key: 'sessionFee', scope: 'self', surface: 'self', reason: 'Shows only the token holder their own agreed fee.' },
  { key: 'ownChairIds', scope: 'self', surface: 'self', reason: 'Marks the token holder’s own parts in the roster.' },
  { key: 'parts', scope: 'self', surface: 'self', reason: 'Summarises the token holder’s own assigned parts.' },
  { key: 'firstPlayingTime', scope: 'self', surface: 'self', reason: 'Shows the token holder their earliest playing time.' },
] as const satisfies readonly BandPortalFieldRow[];

export type BandPortalRosterSurface = Extract<
  (typeof BAND_PORTAL_FIELDS)[number],
  { scope: 'roster' }
>['surface'];

/** Visibility for a complete declared roster surface, shared by its renderer and admin indicator. */
export function resolveBandPortalSurfaceVisibility(
  audience: PortalAudience,
  surface: BandPortalRosterSurface,
  hasBandPlayers: boolean,
): PortalVisibilityVerdict {
  const projected = BAND_PORTAL_FIELDS.some(
    (field) => field.scope === 'roster' && field.surface === surface,
  );
  return resolveProjectionVisibility(audience, projected, hasBandPlayers);
}

// Compile-time coverage in both directions and per scope: no view field can appear without a
// reasoned row, and no row can declare a field absent from its view.
type AssertNever<T extends never> = T;
type RosterFieldKey = Extract<(typeof BAND_PORTAL_FIELDS)[number], { scope: 'roster' }>['key'];
type SelfFieldKey = Extract<(typeof BAND_PORTAL_FIELDS)[number], { scope: 'self' }>['key'];
type _RosterFieldsCoverage = AssertNever<Exclude<keyof BandPortalRosterView, RosterFieldKey>>;
type _RosterFieldsNoExtraRows = AssertNever<Exclude<RosterFieldKey, keyof BandPortalRosterView>>;
type _SelfFieldsCoverage = AssertNever<Exclude<keyof BandPortalSelfView, SelfFieldKey>>;
type _SelfFieldsNoExtraRows = AssertNever<Exclude<SelfFieldKey, keyof BandPortalSelfView>>;

// A local mirror of the *static, per-field-type* `LOGISTICS_FIELDS.shareWithBand` column
// (apps/web/src/lib/constants.ts). Built-ins stay fixed by this table; custom fields are appended
// only when their own logistics entry has `shareWithBand: true`. The API can't import the frontend's
// table (no shared package exists between the two workspaces — the same boundary
// `DocumentTypeValue` crosses in portal-visibility.ts), so this remains a disclosed second
// declaration. `dressCode` is deliberately absent — the client's dress-code spec does not cross,
// only the leader's own `outfits` implementation of it (ADR-0072 §4). This list determines built-in
// display order; shared custom entries follow in their stored order.
const BAND_SHARED_LOGISTICS_FIELDS = [
  { key: 'arrivalTime', label: 'Arrival time' },
  { key: 'soundCheckTime', label: 'Soundcheck time' },
  { key: 'finishTime', label: 'Finish time' },
  { key: 'performanceSpace', label: 'Performance space' },
  { key: 'foodProvided', label: 'Food provided' },
  { key: 'greenRoom', label: 'Green room' },
  { key: 'equipmentRequired', label: 'Equipment required' },
  { key: 'travelPlan', label: 'Travel plan' },
  { key: 'outfits', label: 'Outfits' },
] as const;

export interface BandPortalMapperInput {
  /** Whether at least one non-organiser player can receive the BAND projection. */
  hasBandPlayers: boolean;
  booking: {
    title: string | null;
    date: Date;
    logistics: unknown;
  };
  venue: {
    name: string;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    county: string | null;
    postcode: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    parkingInfo: string | null;
    accessInfo: string | null;
  } | null;
  sets: BandPortalRunningOrderSet[];
  packages: BandPortalSegment[];
  lineups: Array<{ id: string; label: string | null; packageIds: string[] }>;
  // `memberStatus` is an internal decision input only: the mapper uses it to suppress names before
  // projection. It is never copied to a roster chair or any other output field.
  chairs: Array<{
    id: string;
    role: string;
    lineupId: string;
    memberId: string | null;
    memberName: string | null;
    memberStatus: BandMemberStatus | null;
  }>;
  // The token's own member — the only source `self.sessionFee` and answer copy may read from.
  self: {
    memberId: string;
    status: BandMemberStatus;
    sessionFee: string | null;
  };
}

function buildVenueAddress(venue: BandPortalMapperInput['venue']): BandPortalVenueAddress | null {
  if (!venue) return null;
  return {
    line1: venue.addressLine1,
    line2: venue.addressLine2,
    city: venue.city,
    county: venue.county,
    postcode: venue.postcode,
    country: venue.country,
  };
}

function buildRosterChairs(
  chairs: BandPortalMapperInput['chairs'],
  callTimesByLineup: Map<string, ChairCallTime[]>,
): BandPortalRosterChair[] {
  return chairs.map((chair) => ({
    id: chair.id,
    role: chair.role,
    memberName: chair.memberStatus === 'CONFIRMED' ? chair.memberName : null,
    callTimes: callTimesByLineup.get(chair.lineupId) ?? [],
  }));
}

function buildRosterLineups(
  lineups: BandPortalMapperInput['lineups'],
  packages: BandPortalMapperInput['packages'],
  chairs: BandPortalMapperInput['chairs'],
): BandPortalRosterLineup[] {
  return lineups.map((lineup) => ({
    id: lineup.id,
    label: lineup.label,
    packageLabels: packages
      .filter((pkg) => lineup.packageIds.includes(pkg.id))
      .sort((a, b) => a.order - b.order)
      .map((pkg) => pkg.label),
    chairIds: chairs.filter((chair) => chair.lineupId === lineup.id).map((chair) => chair.id),
  }));
}

function buildResponseMessage(status: BandMemberStatus): BandPortalResponseMessage {
  if (status === 'CONFIRMED') return "You're confirmed for this gig.";
  if (status === 'DECLINED') return "You said you can't make this one.";
  return 'Can you play this gig?';
}

interface RawLogisticsEntry {
  value?: unknown;
  label?: unknown;
  shareWithBand?: unknown;
}

type RawLogisticsMap = Record<string, RawLogisticsEntry | undefined>;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function readLogisticsMap(raw: unknown): RawLogisticsMap | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as RawLogisticsMap;
}

function isSharedCustomLogisticsEntry(
  key: string,
  entry: RawLogisticsEntry | undefined,
): entry is RawLogisticsEntry & { label: string; value: string; shareWithBand: true } {
  return /^customField\d+$/.test(key) &&
    entry?.shareWithBand === true &&
    isNonEmptyString(entry.label) &&
    isNonEmptyString(entry.value);
}

/**
 * The band logistics projection and the booking-detail indicators share this resolver, so an
 * indicator cannot claim a field crosses when `buildBandLogistics` omits it from the portal.
 */
export function resolveBandLogisticsVisibility(
  audience: 'BAND',
  key: string,
  rawEntry: unknown,
  hasBandPlayers: boolean,
): PortalVisibilityVerdict {
  const entry =
    rawEntry && typeof rawEntry === 'object' && !Array.isArray(rawEntry)
      ? rawEntry as RawLogisticsEntry
      : undefined;
  const isBuiltInBandField =
    BAND_SHARED_LOGISTICS_FIELDS.some((field) => field.key === key) &&
    isNonEmptyString(entry?.value);
  const isSharedCustomField = isSharedCustomLogisticsEntry(key, entry);
  return resolveProjectionVisibility(
    audience,
    resolveBandPortalSurfaceVisibility('BAND', 'details', hasBandPlayers).visible &&
      (isBuiltInBandField || isSharedCustomField),
    hasBandPlayers,
  );
}

function buildBandLogistics(raw: unknown, hasBandPlayers: boolean): BandPortalLogisticsEntry[] {
  const map = readLogisticsMap(raw);
  if (!map) return [];
  const builtInEntries = BAND_SHARED_LOGISTICS_FIELDS.flatMap(({ key, label }) => {
    const entry = map[key];
    if (!resolveBandLogisticsVisibility('BAND', key, entry, hasBandPlayers).visible) return [];
    return isNonEmptyString(entry?.value) ? [{ key, label, value: entry.value }] : [];
  });
  const customEntries = Object.entries(map).flatMap(([key, entry]) => {
    if (!resolveBandLogisticsVisibility('BAND', key, entry, hasBandPlayers).visible) return [];
    return isSharedCustomLogisticsEntry(key, entry)
      ? [{ key, label: entry.label, value: entry.value }]
      : [];
  });
  return [...builtInEntries, ...customEntries];
}

function buildOwnChairIds(chairs: BandPortalMapperInput['chairs'], selfMemberId: string): string[] {
  return chairs.filter((chair) => chair.memberId === selfMemberId).map((chair) => chair.id);
}

function buildSelfParts(input: BandPortalMapperInput): BandPortalSelfPart[] {
  const ownMemberChairs = input.chairs.filter((chair) => chair.memberId === input.self.memberId);
  return ownMemberChairs.map((chair) => {
    const lineup = input.lineups.find((candidate) => candidate.id === chair.lineupId);
    const packageIds = lineup?.packageIds ?? [];
    return {
      role: chair.role,
      packageLabels: input.packages
        .filter((pkg) => packageIds.includes(pkg.id))
        .sort((a, b) => a.order - b.order)
        .map((pkg) => pkg.label),
    };
  });
}

function timeInMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function buildFirstPlayingTime(input: BandPortalMapperInput): string | null {
  const ownLineupIds = new Set(
    input.chairs
      .filter((chair) => chair.memberId === input.self.memberId)
      .map((chair) => chair.lineupId),
  );
  const ownPackageIds = new Set(
    input.lineups
      .filter((lineup) => ownLineupIds.has(lineup.id))
      .flatMap((lineup) => lineup.packageIds),
  );
  const startsByPackage = deriveCallTimes(input.sets);
  const ownSetTimes = [...startsByPackage]
    .filter(([packageId]) =>
      input.packages.length === 0
        ? packageId === null
        : packageId !== null && ownPackageIds.has(packageId),
    )
    .map(([, startTime]) => ({ startTime, minutes: timeInMinutes(startTime) }))
    .filter((entry): entry is { startTime: string; minutes: number } => entry.minutes !== null);

  ownSetTimes.sort((a, b) => a.minutes - b.minutes);
  return ownSetTimes[0]?.startTime ?? null;
}

// The roster half of the mapper, exported on its own (#893) so the call-sheet PDF — ADR-0073 §1's
// second declared consumer of `BAND_PORTAL_FIELDS` — can render the identical projection without
// fabricating a `self` member to satisfy `mapBandPortalView`'s full input. `mapBandPortalView`
// below is now a thin wrapper adding `self` for the portal's own response shape.
export function buildRosterView(input: Omit<BandPortalMapperInput, 'self'>): BandPortalRosterView {
  const itineraryVisible = resolveBandPortalSurfaceVisibility('BAND', 'itinerary', input.hasBandPlayers).visible;
  const venueVisible = resolveBandPortalSurfaceVisibility('BAND', 'venue', input.hasBandPlayers).visible;
  const callTimesByPackage = deriveCallTimes(input.sets);
  const callTimesByLineup = deriveLineupCallTimes(input.lineups, callTimesByPackage, input.packages);

  return {
    bookingTitle: input.booking.title,
    bookingDate: input.booking.date.toISOString(),
    venueName: venueVisible ? input.venue?.name ?? null : null,
    venueAddress: venueVisible ? buildVenueAddress(input.venue) : null,
    venueLatitude: venueVisible ? input.venue?.latitude ?? null : null,
    venueLongitude: venueVisible ? input.venue?.longitude ?? null : null,
    venueParkingInfo: venueVisible ? input.venue?.parkingInfo ?? null : null,
    venueAccessInfo: venueVisible ? input.venue?.accessInfo ?? null : null,
    sets: itineraryVisible ? input.sets.map((s) => ({
      order: s.order,
      label: s.label,
      startTime: s.startTime,
      duration: s.duration,
      packageId: s.packageId,
    })) : [],
    segments: itineraryVisible
      ? input.packages.map((p) => ({ id: p.id, label: p.label, icon: p.icon, order: p.order }))
      : [],
    lineups: itineraryVisible ? buildRosterLineups(input.lineups, input.packages, input.chairs) : [],
    chairs: itineraryVisible ? buildRosterChairs(input.chairs, callTimesByLineup) : [],
    logistics: buildBandLogistics(input.booking.logistics, input.hasBandPlayers),
  };
}

// The field-by-field mapper (ADR-0073 §1) — every output key is assigned individually below. No
// `...` spread anywhere, so a field silently added to `BandPortalMapperInput`'s shape (or to a
// Prisma select feeding it) cannot cross just by existing on the input object.
export function mapBandPortalView(input: BandPortalMapperInput): BandPortalView {
  return {
    roster: buildRosterView(input),
    self: {
      responseMessage: buildResponseMessage(input.self.status),
      canRespond: canRespondToBandInvite(input.self.status),
      sessionFee: input.self.sessionFee,
      ownChairIds: buildOwnChairIds(input.chairs, input.self.memberId),
      parts: buildSelfParts(input),
      firstPlayingTime: buildFirstPlayingTime(input),
    },
  };
}
