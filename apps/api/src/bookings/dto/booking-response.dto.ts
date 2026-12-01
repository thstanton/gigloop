import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingStatus } from '@prisma/client';
import { ContactResponseDto } from '../../contacts/dto/contact-response.dto';
import { EVENT_TYPES } from '../../common/constants';
import {
  CONTRACT_STATUSES,
  PORTAL_VISIBILITY_REASONS,
  type ContractStatus,
  type PortalVisibilityReason,
} from '../../portal/portal-visibility';
import { BAND_MEMBER_STATUSES, type BandMemberStatus } from '../band-member-status';

// The wire shape of a single booking, as constructed by `BookingsService.mapBooking` — the one
// place every read and write method builds this shape (ADR-0071 / #872). `mapBooking` carries a
// real return type (`MappedBooking`, in bookings.service.ts) rather than `any`, but nothing
// `satisfies`-checks it against this DTO: `MappedBooking`'s dates/Decimal stay as Prisma's native
// `Date`/`Decimal` (JSON-serialised correctly without conversion), while this DTO documents them as
// `string` per the shared-types convention below — so the two are related by convention, not by
// the compiler. **Update this DTO whenever `mapBooking`'s output changes** (#786).
//
// Mirrors `BookingDetail` in apps/web/src/types/api.ts, with one deliberate difference: Prisma
// `Decimal` is documented as `string` and `DateTime` as an ISO `string`, per the shared-types
// convention.
//
// `userId` is omitted, exactly as `ContactResponseDto` omits it — and, since #873 (ADR-0071), it is
// no longer on the wire either: the repository's `bookingDetailSelect` is an explicit `select`
// naming every field below (top-level booking, nested contacts, sets, packages), not an `include`
// that would return every scalar including the tenancy id.
//
// Two decorator traps this file deliberately avoids, both of which produce *wrong* docs silently:
//   • A `string | null` property needs an explicit `type: String`. The reflected design-type of a
//     union is `Object`, so `{ nullable: true }` alone documents the field as `type: object`.
//   • Nullable is not optional. Every field here is always a key in the JSON (`bookingDetailSelect`
//     names every field explicitly, so Prisma always returns it) — so they take `@ApiProperty`, not
//     `@ApiPropertyOptional`, which would mark them `required: false`. The single genuinely
//     optional property is a verdict's `reason`, which the resolvers omit entirely when visible.

export class PortalVisibilityVerdictDto {
  @ApiProperty({ description: 'Whether the relevant portal audience can currently see this concern' })
  visible: boolean;

  // Enum and type both derive from the one declaration in portal-visibility.ts, so Scalar can
  // never drift from what the resolvers emit (the #750 pattern). The booking surface keeps the
  // full union: contract/music-form gates emit lifecycle reasons; projection gates can also emit
  // `not_shared` and the BAND-only `no_players_yet`. The union is the vocabulary, not a per-surface
  // reachability list (see the note on `DocumentPortalVisibilityReason`).
  @ApiPropertyOptional({
    enum: [...PORTAL_VISIBILITY_REASONS],
    description: 'When hidden, the portal gate holding this concern back; absent when visible.',
  })
  reason?: PortalVisibilityReason;
}

// ADR-0054 / #578: the per-concern verdicts for the admin portal-visibility indicator, computed by
// the same authority the portal renderer reads. A null verdict means the concern is not a live
// portal concern at all (no contract created yet / music form switched off) — the frontend then
// renders no indicator rather than a "hidden" one.
export class BookingPortalVisibilityDto {
  @ApiProperty({
    type: PortalVisibilityVerdictDto,
    nullable: true,
    description: 'Contract concern; null when the booking has no contract yet.',
  })
  contract: PortalVisibilityVerdictDto | null;

  @ApiProperty({
    type: PortalVisibilityVerdictDto,
    nullable: true,
    description: 'Music-form concern; null when the music form is switched off for this booking.',
  })
  musicForm: PortalVisibilityVerdictDto | null;
}

// Kept separate from the existing client-portal verdict map: audience is part of the authority,
// and the frontend renders these band verdicts as a distinct axis, never a merged badge.
export class BookingBandPortalVisibilityDto {
  @ApiProperty({
    type: PortalVisibilityVerdictDto,
    description: 'Itinerary visibility to players, including the no-players gate.',
  })
  itinerary: PortalVisibilityVerdictDto;

  @ApiProperty({
    type: PortalVisibilityVerdictDto,
    nullable: true,
    description: 'Venue visibility to players; null when there is no venue concern.',
  })
  venue: PortalVisibilityVerdictDto | null;

  @ApiProperty({
    type: Object,
    description: 'Per-logistics-row BAND visibility verdicts, keyed by logistics field name.',
  })
  logistics: Record<string, PortalVisibilityVerdictDto>;
}

// The booking's most recent contract, normalised by `BookingsService.normaliseContract` (dates to
// ISO strings). Only the latest is returned — superseded/void contracts are not in this payload.
export class BookingActiveContractDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) createdAt: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) updatedAt: string;

  @ApiProperty({ enum: [...CONTRACT_STATUSES] }) status: ContractStatus;

  @ApiProperty({
    type: Object,
    description: 'Tiptap JSON document — the contract body. Opaque to the API.',
  })
  content: unknown;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'ISO 8601 timestamp of signature; null until signed.',
  })
  signedAt: string | null;
}

export class BookingPerformanceSetDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) createdAt: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) updatedAt: string;
  @ApiProperty() bookingId: string;

  @ApiProperty({ description: 'Position within the booking itinerary (ascending).' }) order: number;
  @ApiProperty({ description: 'Length in minutes.' }) duration: number;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Wall-clock start time (HH:mm); null when the set is duration-only.',
  })
  startTime: string | null;

  @ApiProperty({ nullable: true, type: String }) label: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Owning booking-level Package; null for an ungrouped set.',
  })
  packageId: string | null;
}

// A booking-owned Package — the snapshot created when a PackageTemplate is applied. It is
// independent of its source template from that moment on.
export class BookingPackageDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) createdAt: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) updatedAt: string;
  @ApiProperty() bookingId: string;

  @ApiProperty() label: string;
  @ApiProperty({ description: 'Lucide icon name.' }) icon: string;
  @ApiProperty({ description: 'Position within the booking itinerary (ascending).' }) order: number;
}

export class BookingSeriesRefDto {
  @ApiProperty() id: string;
  @ApiProperty() label: string;
}

// The booking-owned instance a LineupTemplate becomes when applied (ADR-0081 §2), mirroring
// PackageTemplate -> Package (ADR-0046). `packageIds` is derived from the Lineup <-> Package join
// table, never a stored column — empty means package-less/whole-day (ADR-0081 §4), the same rule
// as a linked segment, not a nullable sentinel.
export class BookingLineupDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) createdAt: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) updatedAt: string;
  @ApiProperty() bookingId: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Snapshotted from the source LineupTemplate; null for a Lineup built one chair at a time.',
  })
  label: string | null;

  @ApiProperty({
    type: [String],
    description: 'Segments (booking-level Package ids) this Lineup plays; empty for package-less/whole-day.',
  })
  packageIds: string[];
}

// One segment a chair is called to, and when (#983/#991). `segmentId`/`segmentLabel` are null for
// the package-less bucket — on a booking with no packages that is the whole gig, on one with
// packages a Lineup parked with nothing to play yet (ADR-0081 §4); the reader tells them apart the
// same way `segmentsLine` does, from whether the booking has packages at all.
export class BookingChairCallTimeDto {
  @ApiProperty({ nullable: true, type: String, description: 'The booking-level Package, or null for the package-less bucket.' })
  segmentId: string | null;

  @ApiProperty({ nullable: true, type: String, description: 'That Package\'s label, e.g. "Drinks Reception"; null for the package-less bucket.' })
  segmentLabel: string | null;

  @ApiProperty({ description: "The segment's earliest PerformanceSet.startTime (HH:mm)." })
  startTime: string;
}

// A seat in a Lineup (ADR-0072 §2 / #884, re-pointed by ADR-0081 §3). `memberId` is nullable
// throughout Band members v1's first slice — a vacancy is `memberId = null`, a first-class thing
// the musician looks at, not an absence. `callTimes` is derived (never stored): one entry per
// segment the chair's Lineup plays that has a timed set, in the booking's package order. A part
// called to two segments carries two entries — the collapse to a single earliest time hid from the
// reader that the band plays twice. A segment with no timed set contributes no entry, so an
// absence stays absent rather than becoming zero or a placeholder.
export class BookingBandChairDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) createdAt: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) updatedAt: string;
  @ApiProperty() bookingId: string;

  @ApiProperty() role: string;
  @ApiProperty({ description: "Position within this chair's Lineup (ascending)." }) order: number;

  @ApiProperty({ description: 'Owning Lineup — every chair belongs to exactly one (ADR-0081).' })
  lineupId: string;

  @ApiProperty({ nullable: true, type: String, description: 'Null = vacant.' })
  memberId: string | null;

  @ApiProperty({
    type: () => [BookingChairCallTimeDto],
    description: "One entry per segment the chair's Lineup plays that has a timed set, in the booking's package order.",
  })
  callTimes: BookingChairCallTimeDto[];
}

// The narrow contact shape a band member row nests (#885) — id/name/email only, mirroring the
// inline shape the booking-list select already uses for customer/venue/bookingAgent. Not the full
// `ContactResponseDto`: a member row shows who someone is, not their address or notes.
export class BookingBandMemberContactDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
}

// A person on this gig (ADR-0072 §2/§5, #885) — reused across every chair the same contact fills,
// so one member row carries one token, one fee, one confirmation however many segments they play.
// Only non-removed rows are ever selected (`bandMemberSelect`'s query filters `removedAt: null`),
// so `removedAt` itself is never on the wire — a removed member simply never appears here.
export class BookingBandMemberDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) createdAt: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) updatedAt: string;
  @ApiProperty() bookingId: string;

  @ApiProperty() contactId: string;
  @ApiProperty({ type: BookingBandMemberContactDto }) contact: BookingBandMemberContactDto;

  @ApiProperty({
    description: 'Opaque token for the (#880) band-member portal link. Treat as a secret.',
  })
  bandPortalToken: string;

  @ApiProperty({ enum: [...BAND_MEMBER_STATUSES] }) status: BandMemberStatus;

  @ApiProperty({
    description: 'Marks this member as the musician themself (ADR-0072 §3) — optional, does not fill a chair on its own.',
  })
  isSelf: boolean;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Prisma Decimal(10,2) — serialises as a string over JSON.',
  })
  sessionFee: string | null;

  @ApiProperty({ nullable: true, type: String, description: 'ISO 8601 timestamp; null until invited.' })
  invitedAt: string | null;

  @ApiProperty({ nullable: true, type: String, description: 'ISO 8601 timestamp; null until answered.' })
  respondedAt: string | null;
}

// ADR-0073 §6: the organiser read path. Removed members are excluded — "replaced" is derived from
// a fresh member row on the same chair, never stored (ADR-0072 §5).
export class BookingBandDto {
  @ApiProperty({ type: [BookingLineupDto] })
  lineups: BookingLineupDto[];

  @ApiProperty({ type: [BookingBandChairDto] })
  chairs: BookingBandChairDto[];

  @ApiProperty({ type: [BookingBandMemberDto] })
  members: BookingBandMemberDto[];
}

export class BookingResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) createdAt: string;
  @ApiProperty({ description: 'ISO 8601 timestamp' }) updatedAt: string;

  @ApiProperty({ enum: BookingStatus }) status: BookingStatus;
  @ApiProperty({ enum: EVENT_TYPES }) eventType: string;

  @ApiProperty({ description: 'Event date, ISO 8601.' }) date: string;

  @ApiProperty({ nullable: true, type: String }) title: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Prisma Decimal(10,2) — serialises as a string over JSON.',
    example: '850.00',
  })
  fee: string | null;

  @ApiProperty({ nullable: true, type: String }) notes: string | null;

  @ApiProperty({
    description:
      'Opaque token for the unauthenticated client portal route (/booking/:token). Treat as a secret.',
  })
  portalToken: string;

  @ApiProperty({ nullable: true, type: String }) travelMode: string | null;

  // Per ADR-0057's sibling convention for JSON columns: documented as an opaque object rather than
  // modelled, since the shape is a free-keyed map the frontend owns.
  @ApiProperty({
    nullable: true,
    type: Object,
    description:
      'On-the-day logistics (#170) — a map of concern key → { value, icon?, notes?, label?, ' +
      'shareWithBand, shareWithClient }. See BookingLogisticsEntry in apps/web/src/types/api.ts.',
  })
  logistics: Record<string, unknown> | null;

  @ApiProperty() customerId: string;
  @ApiProperty({ type: ContactResponseDto }) customer: ContactResponseDto;

  @ApiProperty({ nullable: true, type: String }) venueId: string | null;
  @ApiProperty({ type: ContactResponseDto, nullable: true }) venue: ContactResponseDto | null;

  @ApiProperty({ nullable: true, type: String }) bookingAgentId: string | null;
  @ApiProperty({ type: ContactResponseDto, nullable: true })
  bookingAgent: ContactResponseDto | null;

  @ApiProperty({ nullable: true, type: String }) seriesId: string | null;
  @ApiProperty({ type: BookingSeriesRefDto, nullable: true })
  series: BookingSeriesRefDto | null;

  @ApiProperty({ type: [BookingPerformanceSetDto], description: 'Ordered by `order` ascending.' })
  sets: BookingPerformanceSetDto[];

  @ApiProperty({ type: [BookingPackageDto], description: 'Ordered by `order` ascending.' })
  packages: BookingPackageDto[];

  // The music form config and response are collapsed to presence flags: the booking payload never
  // carries them in full (they have their own endpoints).
  @ApiProperty({ description: 'Whether the music form is switched on for this booking (ADR-0046).' })
  hasMusicFormConfig: boolean;

  @ApiProperty({ description: 'Whether the client has submitted the music form.' })
  hasMusicFormResponse: boolean;

  @ApiProperty({
    type: BookingActiveContractDto,
    nullable: true,
    description: 'Most recent contract; null when none has been created.',
  })
  activeContract: BookingActiveContractDto | null;

  @ApiProperty({
    type: BookingPortalVisibilityDto,
    description: 'Per-concern portal-visibility verdicts (ADR-0054).',
  })
  portalVisibility: BookingPortalVisibilityDto;

  @ApiProperty({
    type: BookingBandPortalVisibilityDto,
    description: 'Band-portal visibility verdicts for the booking-day surfaces (ADR-0084 / #1070).',
  })
  bandPortalVisibility: BookingBandPortalVisibilityDto;

  @ApiProperty({
    type: BookingBandDto,
    description: 'The band roster (ADR-0072/0073 §6): chairs (seats) and members (people), removed members excluded.',
  })
  band: BookingBandDto;
}
