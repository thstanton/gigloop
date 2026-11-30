import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { BookingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  BookingsRepository,
  type BookingDetailRow,
  type LineupSelection,
  type PackageLineupSelection,
} from './bookings.repository';
import { ContractRepository } from './contract.repository';
import { INITIAL_BAND_MEMBER_STATUS } from './band-member-status';
import { MusicFormConfigRepository } from './music-form-config.repository';
import { ChecklistRepository, ChecklistItemSeed } from '../checklist/checklist.repository';
import { SeriesRepository } from '../series/series.repository';
import { ContactsService } from '../contacts/contacts.service';
import { SeriesService, MemberBookingForSync } from '../series/series.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { CopyBookingDto } from './dto/copy-booking.dto';
import { UpdateContractDto } from './dto/update-contract.dto';
import { CreateSetDto } from './dto/create-set.dto';
import { UpdateSetDto } from './dto/update-set.dto';
import { UpdateBookingPackageDto } from './dto/update-booking-package.dto';
import { CreateChairDto } from './dto/create-chair.dto';
import { UpdateChairDto } from './dto/update-chair.dto';
import { AssignChairDto } from './dto/assign-chair.dto';
import { UpdateBandMemberDto } from './dto/update-band-member.dto';
import { ApplyLineupTemplateDto } from './dto/apply-lineup-template.dto';
import { UpdateLineupSegmentsDto } from './dto/update-lineup-segments.dto';
import { SetPackageLineupDto } from './dto/set-package-lineup.dto';
import { UpsertMusicFormConfigDto } from './dto/upsert-music-form-config.dto';
import { MailService } from '../mail/mail.service';
import { substituteTiptapVariables } from '../mail/tiptap-substitute';
import { ChecklistReevaluator } from '../checklist/checklist-reevaluator.service';
import {
  BAND_GOAL_KEYS,
  getChecklistDefaults,
  isBandGoalKey,
  isChecklistDefaultAvailable,
} from '../checklist/checklist-defaults';
import {
  selectApplicableReminders,
  previewApplicableReminders,
  ReminderItemInput,
  ReminderPreview,
} from '../checklist/checklist-reminders';
import { ReminderConcern } from '../checklist/checklist-concerns';
import {
  resolveContractVisibility,
  resolveMusicFormVisibility,
  type ContractStatus,
  type PortalVisibilityVerdict,
} from '../portal/portal-visibility';
import {
  resolveBandLogisticsVisibility,
  resolveBandPortalSurfaceVisibility,
} from '../portal/band-portal-fields';
import { LineupsService } from '../lineups/lineups.service';
import { deriveCallTimes, deriveLineupCallTimes, type ChairCallTime } from './call-times';

// The single mapped shape every booking read and write returns (ADR-0071): `bookingDetailSelect`'
// relations collapsed to `has*` flags / `activeContract` / `portalVisibility`. Derived from
// `BookingDetailRow` rather than hand-declared, so the mapper's actual output can never drift
// from what it destructures out of.
export type NormalisedContract = {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: string;
  content: unknown;
  signedAt: string | null;
};

export type BookingPortalVisibility = {
  contract: ReturnType<typeof resolveContractVisibility>;
  musicForm: ReturnType<typeof resolveMusicFormVisibility>;
};

export type BookingBandPortalVisibility = {
  itinerary: PortalVisibilityVerdict;
  venue: PortalVisibilityVerdict | null;
  logistics: Record<string, PortalVisibilityVerdict>;
};

// A chair with its derived `callTimes` folded in (ADR-0072 §2 / #884, re-pointed by ADR-0081 §3) —
// never selected from the DB, computed in `mapBooking` from the chair's Lineup's segments against
// the booking's `sets` and `packages`.
export type BandChair = BookingDetailRow['bandChairs'][number] & { callTimes: ChairCallTime[] };

// A person on this gig (ADR-0072 §2/§5 / #885) — the row shape the query's `bandMembers` filter
// (`removedAt: null`) already guarantees is never a removed one.
export type BandMember = BookingDetailRow['bandMembers'][number];

// The booking-owned instance a LineupTemplate becomes when applied (ADR-0081 §2), with its segment
// links collapsed to `packageIds` — the wire never carries the `LineupPackage` join-row shape.
export type BandLineup = Omit<BookingDetailRow['lineups'][number], 'packages'> & { packageIds: string[] };

export type BookingBand = {
  lineups: BandLineup[];
  chairs: BandChair[];
  members: BandMember[];
};

export type MappedBooking = Omit<
  BookingDetailRow,
  'musicFormConfig' | 'musicFormResponse' | 'contracts' | 'bandChairs' | 'bandMembers' | 'lineups'
> & {
  hasMusicFormConfig: boolean;
  hasMusicFormResponse: boolean;
  activeContract: NormalisedContract | null;
  portalVisibility: BookingPortalVisibility;
  bandPortalVisibility: BookingBandPortalVisibility;
  band: BookingBand;
};

const VALID_STATUSES = new Set<string>(Object.values(BookingStatus));

const BOOKING_FIELD_SHORTCUT: Readonly<Record<string, string>> = {
  activeContract: 'create_contract',
  // TIM-47 flipped `deposit_received`'s catalog rule to invoicePaid, but pre-existing step rows keep
  // their stored `bookingField depositReceivedAt` rule (deriveShortcut reads the row's rule, not the
  // catalog) — this entry keeps their "Mark as paid" CTA resolving. New rows route via invoicePaid.
  depositReceivedAt: 'mark_deposit_received',
  fee: 'set_fee', // #618 fee precondition → routes to the booking's Overview
};

// The booking fields a checklist auto-complete rule binds to: changing any of them must re-run the
// evaluator so the dependent goal/step auto-completes. Add a field here when a new rule binds to it.
const RULE_BOUND_FIELDS = ['status', 'venueId', 'fee'] as const satisfies ReadonlyArray<
  keyof UpdateBookingDto
>;

function touchesRuleBoundField(dto: UpdateBookingDto): boolean {
  return RULE_BOUND_FIELDS.some((field) => dto[field] !== undefined);
}

function checklistSeedsForEnabledFeatures(items: ChecklistItemSeed[]): ChecklistItemSeed[] {
  return items.filter((item) => isChecklistDefaultAvailable(item.key));
}

type DepositInvoiceStatus = { status: string };

function resolveContractTemplate(depositInvoices: DepositInvoiceStatus[]): string {
  // Checklist completion can lag behind "Mark as sent"; only the persisted invoice status tells
  // whether bundling it would resend an already-delivered artifact (#1000).
  const hasEligibleDeposit = depositInvoices.some(
    ({ status }) => status === 'DRAFT' || status === 'ISSUED',
  );
  return hasEligibleDeposit ? 'contract_and_deposit_cover' : 'contract_cover';
}

// The shortcut for an invoiceExists step (ADR-0057 / #617). The create step (includeDraft) routes
// to "Create"; the issue step routes to "Issue" (which opens the saved draft on the invoice sheet
// to issue it). Kept out of deriveShortcut so its switch stays flat.
function invoiceShortcutType(rule: Record<string, unknown>): string {
  const noun = rule['isDeposit'] === true ? 'deposit' : 'balance';
  const verb = rule['includeDraft'] === true ? 'create' : 'issue';
  return `${verb}_${noun}_invoice`;
}

export function deriveShortcut(
  rule: Record<string, unknown> | null,
  depositInvoices: DepositInvoiceStatus[],
): { shortcutType?: string; shortcutTemplateType?: string } {
  if (!rule) return {};
  const type = rule['type'] as string | undefined;
  switch (type) {
    case 'communicationSent': {
      const templateTypes = (rule['templateTypes'] as string[] | undefined) ?? [];
      const isContractEmail =
        templateTypes.includes('contract_cover') || templateTypes.includes('contract_and_deposit_cover');
      return {
        shortcutType: 'send_email',
        shortcutTemplateType: isContractEmail ? resolveContractTemplate(depositInvoices) : templateTypes[0],
      };
    }
    case 'invoiceExists':
      return { shortcutType: invoiceShortcutType(rule) };
    case 'invoicePaid':
      // #653: the received step's "Mark as paid" action. Balance reads the invoice status (it has
      // no received-field); deposit keeps its bookingField rule, so this branch is balance in
      // practice, but handle both for symmetry.
      return { shortcutType: rule['isDeposit'] === true ? 'mark_deposit_received' : 'mark_balance_received' };
    case 'bookingField':
      return { shortcutType: BOOKING_FIELD_SHORTCUT[rule['field'] as string] };
    case 'contractSigned':
      return { shortcutType: 'mark_contract_signed' };
    case 'customerEmail':
      return { shortcutType: 'add_email' }; // #618 → routes to the booking's People
    case 'musicFormPublished':
      return { shortcutType: 'set_up_and_publish_music' }; // #533/#630 → opens the music form editor
    case 'bandHasChairs':
    case 'bandChairsFilled':
      return { shortcutType: 'open_band' };
    case 'bandMemberStatus':
      return { shortcutType: 'band_member' };
    case 'bandMemberCommunicationSent':
      return { shortcutType: 'brief_band_member' }; // #901 → the Band sheet, where final details are sent
    default:
      return {};
  }
}

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private repo: BookingsRepository,
    private seriesRepo: SeriesRepository,
    private seriesService: SeriesService,
    private mail: MailService,
    private reeval: ChecklistReevaluator,
    private checklistRepo: ChecklistRepository,
    private contractRepo: ContractRepository,
    private musicFormRepo: MusicFormConfigRepository,
    private contacts: ContactsService,
    private lineups: LineupsService,
    // Injected solely to open the atomic-create transaction (bounded exception
    // to the repository-pattern rule — see ADR-0047).
    private prisma: PrismaService,
  ) {}

  findAll(userId: string, status?: string | string[], q?: string, eventType?: string, from?: string, to?: string) {
    let statuses: string[];
    if (!status) {
      statuses = [];
    } else if (Array.isArray(status)) {
      statuses = status;
    } else {
      statuses = [status];
    }
    for (const s of statuses) {
      if (!VALID_STATUSES.has(s)) throw new BadRequestException(`Invalid status: ${s}`);
    }
    return this.repo.findAll(userId, statuses as BookingStatus[], q, eventType, from, to);
  }

  async findOne(userId: string, id: string): Promise<MappedBooking> {
    const booking = await this.repo.findOne(userId, id);
    if (!booking) throw new NotFoundException('Booking not found');
    return this.mapBooking(booking);
  }

  // The per-concern portal-visibility map for the admin indicator (ADR-0054 / #578), computed by
  // the same authority the portal renderer reads — so the indicator can never disagree with the
  // portal. A null verdict means the concern is not a live portal concern (no contract yet /
  // music form off), and the frontend renders no indicator. A CANCELLED booking hides the whole
  // contract concern → "Not visible — cancelled" (#579), matching the portal.
  private buildPortalVisibility(
    contractStatus: string | null | undefined,
    hasMusicFormConfig: boolean,
    bookingStatus: string,
    musicFormPublished: boolean,
  ): BookingPortalVisibility {
    return {
      contract: resolveContractVisibility(
        (contractStatus ?? null) as ContractStatus | null,
        'CLIENT',
        bookingStatus === 'CANCELLED',
      ),
      musicForm: resolveMusicFormVisibility(hasMusicFormConfig, 'CLIENT', musicFormPublished),
    };
  }

  private buildBandPortalVisibility(
    logistics: unknown,
    hasVenue: boolean,
    hasBandPlayers: boolean,
  ): BookingBandPortalVisibility {
    const logisticsEntries =
      logistics && typeof logistics === 'object' && !Array.isArray(logistics)
        ? Object.entries(logistics)
        : [];
    const logisticsVisibility = Object.fromEntries(
      logisticsEntries
        .filter(([, entry]) => {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
          const value = (entry as { value?: unknown }).value;
          return typeof value === 'string' && value.length > 0;
        })
        .map(([key, entry]) => [
          key,
          resolveBandLogisticsVisibility('BAND', key, entry, hasBandPlayers),
        ]),
    );

    return {
      itinerary: resolveBandPortalSurfaceVisibility('BAND', 'itinerary', hasBandPlayers),
      venue: hasVenue
        ? resolveBandPortalSurfaceVisibility('BAND', 'venue', hasBandPlayers)
        : null,
      logistics: logisticsVisibility,
    };
  }

  // Multi-tenancy hard rule: every booking mutation confirms the row belongs to this user
  // before touching it. Backed by a lightweight select (#589) rather than the deep findOne,
  // since these callsites discard the booking and only need the ownership verdict. The probe
  // still round-trips the DB, so the Neon cold-start warm-up findOne used to provide is intact
  // (#612). Callsites that actually read booking fields keep calling findOne.
  private async assertOwnership(userId: string, id: string): Promise<void> {
    const owned = await this.repo.findForOwnership(userId, id);
    if (!owned) throw new NotFoundException('Booking not found');
  }

  private async resolveSeriesId(userId: string, dto: CreateBookingDto): Promise<string | undefined> {
    if (dto.seriesId && dto.newSeries) {
      throw new BadRequestException('Provide either seriesId or newSeries, not both');
    }
    if (dto.newSeries) {
      const series = await this.seriesRepo.create(userId, dto.newSeries.label, dto.customerId);
      return series.id;
    }
    if (dto.seriesId) {
      const exists = await this.seriesRepo.findExists(userId, dto.seriesId);
      if (!exists) throw new NotFoundException('Series not found');
      return dto.seriesId;
    }
    return undefined;
  }

  private async resolveOrderedPackageTemplates(
    userId: string,
    dto: CreateBookingDto,
  ): Promise<Awaited<ReturnType<BookingsRepository['findPackageTemplates']>>> {
    if (!dto.packageTemplateIds?.length) return [];
    const templates = await this.repo.findPackageTemplates(userId, dto.packageTemplateIds);
    return dto.packageTemplateIds
      .map((id) => templates.find((t) => t.id === id))
      .filter((t): t is NonNullable<typeof t> => t != null);
  }

  // #989: resolves `dto.lineups` into hydrated selections before the transaction opens (ADR-0047
  // — reads stay outside it), preserving the three-state contract the DTO's own doc comment
  // states. `undefined` here means "fall back to each template's own default" (repo's #988
  // behavior) — it must NOT collapse into `[]`, which instead means "apply nothing".
  private async resolveOrderedLineupSelections(
    userId: string,
    dto: CreateBookingDto,
  ): Promise<LineupSelection[] | undefined> {
    if (dto.lineups === undefined) return undefined;
    if (dto.lineups.length === 0) return [];
    const ids = [...new Set(dto.lineups.map((l) => l.lineupTemplateId))];
    const lineupTemplates = await this.lineups.findByIds(userId, ids);
    const byId = new Map(lineupTemplates.map((t) => [t.id, t]));
    return dto.lineups
      .map((entry) => {
        const lineupTemplate = byId.get(entry.lineupTemplateId);
        if (!lineupTemplate) return null;
        return {
          lineupTemplate: {
            id: lineupTemplate.id,
            label: lineupTemplate.label,
            slots: lineupTemplate.slots.map((s) => ({ role: s.role, order: s.order })),
          },
          packageTemplateIds: entry.packageTemplateIds,
        };
      })
      .filter((s): s is LineupSelection => s != null);
  }

  // The atomic unit (ADR-0047): booking row + checklist seed + series-invoice-line append
  // run inside one transaction, so a throw anywhere rolls back to zero — a retry-on-error
  // yields exactly one booking, closing the duplicate-booking path.
  private async persistBookingAtomically(
    tx: Prisma.TransactionClient,
    userId: string,
    args: {
      dto: CreateBookingDto;
      dtoWithSeries: CreateBookingDto;
      resolvedSeriesId: string | undefined;
      orderedTemplates: Awaited<ReturnType<BookingsRepository['findPackageTemplates']>>;
      lineupSelections: LineupSelection[] | undefined;
    },
  ) {
    const { dto, dtoWithSeries, resolvedSeriesId, orderedTemplates, lineupSelections } = args;
    const enableMusicForm = dto.enableMusicForm ?? false;

    // A package-less booking can still declare a standalone lineup (#989: "several lineups
    // declared with no segments" for the musician who skips packages entirely) — so this must
    // route through createWithPackageTemplates whenever EITHER carries content, not just
    // packages, else a package-less lineup silently drops exactly as #988 fixed for packages.
    const created = dto.packageTemplateIds?.length || lineupSelections?.length
      ? await this.repo.createWithPackageTemplates(userId, dtoWithSeries, orderedTemplates, enableMusicForm, tx, lineupSelections)
      : await this.repo.create(userId, dtoWithSeries, enableMusicForm, tx);

    const checklistItems = checklistSeedsForEnabledFeatures(dto.checklistItems);
    if (checklistItems.length > 0) {
      await this.checklistRepo.seedChecklistItems(userId, created.id, checklistItems, created.date, created.createdAt, tx);
    }

    if (resolvedSeriesId) {
      const syncPayload: MemberBookingForSync = {
        id: created.id,
        date: created.date,
        fee: created.fee as MemberBookingForSync['fee'],
        sets: (created.sets ?? []) as Array<{ label: string | null; duration: number }>,
      };
      await this.seriesService.syncMemberJoin(userId, resolvedSeriesId, syncPayload, tx);
    }

    return created;
  }

  async create(userId: string, dto: CreateBookingDto): Promise<MappedBooking> {
    // Reads (and the optional new-series insert) stay outside the transaction — see ADR-0047.
    // FK-ownership (#709): the customer/venue/agent must belong to the caller before we attach
    // them, else a foreign contact could be read back through the owned booking.
    await this.contacts.assertOwned(userId, [dto.customerId, dto.venueId, dto.bookingAgentId]);
    const resolvedSeriesId = await this.resolveSeriesId(userId, dto);
    if (resolvedSeriesId) {
      await this.seriesService.assertMembershipMutable(userId, resolvedSeriesId);
    }
    const dtoWithSeries = { ...dto, seriesId: resolvedSeriesId };
    const orderedTemplates = await this.resolveOrderedPackageTemplates(userId, dto);
    const lineupSelections = await this.resolveOrderedLineupSelections(userId, dto);

    // Warm the Neon compute (scale-to-zero) *before* opening the transaction so a cold-start
    // wake is absorbed here, not inside the interactive-transaction timeout. The no-template/
    // no-series path has no prior DB read, so this is its only warm-up. maxWait/timeout sit
    // above Prisma's 2s/5s defaults as defence in depth (ADR-0047: cold-start handling).
    await this.prisma.$queryRaw`SELECT 1`;

    const created = await this.prisma.$transaction(
      (tx) =>
        this.persistBookingAtomically(tx, userId, {
          dto,
          dtoWithSeries,
          resolvedSeriesId,
          orderedTemplates,
          lineupSelections,
        }),
      { maxWait: 5000, timeout: 15000 },
    );

    // Auto-complete any structural item whose data already exists at creation — e.g. a
    // booking created with a venue must not seed add_venue as a PENDING nag (PRD #511
    // Story 20: never nag work already done). Post-commit + best-effort, so it never
    // affects the atomic create unit (ADR-0047).
    await this.reeval.onBookingChanged(created.id);

    // ADR-0071: a write returns the same mapped shape a read of the same resource would.
    return this.mapBooking(created);
  }

  // Copy Event (#507 / ADR-0049): clone *this* booking into the same series on a new date.
  // What the gig *is* carries (packages, sets, logistics, music form config, band chairs +
  // members — #889, ADR-0072); lifecycle state resets (status → CONFIRMED — a copied series
  // gig is already committed — fresh portalToken, no invoices/documents/communications/music
  // form response/deposit; band members likewise reset to ADDED with fresh bandPortalTokens, a
  // copy has invited nobody). Checklist items copy but their completion resets to pending and
  // due dates recompute against the new date (reusing seedChecklistItems).
  async copyBooking(userId: string, id: string, dto: CopyBookingDto): Promise<MappedBooking> {
    const source = await this.repo.findOneForClone(userId, id);
    if (!source) throw new NotFoundException('Booking not found');

    // Copying into a series appends a member line to the series invoice, so the same guard
    // create() applies on join applies here — a locked series rejects the copy.
    if (source.seriesId) {
      await this.seriesService.assertMembershipMutable(userId, source.seriesId);
    }

    const newDate = new Date(dto.date);

    // Map source items to seeds: completion + computed due dates are dropped so
    // seedChecklistItems resets every goal to PENDING (ADR-0057: BLOCKED retired) and recomputes
    // due dates against the new booking — a copied COMPLETE item on a brand-new booking would be a bug.
    const checklistSeeds: ChecklistItemSeed[] = checklistSeedsForEnabledFeatures(source.checklistItems.map((item) => ({
      key: item.key,
      label: item.label,
      completedBy: item.completedBy as ChecklistItemSeed['completedBy'],
      dependsOn: item.dependsOn,
      autoCompleteRule: item.autoCompleteRule as ChecklistItemSeed['autoCompleteRule'],
      requiredForStatus: item.requiredForStatus,
      dueDateRule: item.dueDateRule as ChecklistItemSeed['dueDateRule'],
    })));

    // findOneForClone + assertMembershipMutable already warmed the Neon compute, so the
    // transaction opens against a live connection (cf. create()'s explicit SELECT 1).
    const copied = await this.prisma.$transaction(
      async (tx) => {
        const created = await this.repo.cloneBookingCore(userId, source, newDate, tx);

        if (checklistSeeds.length > 0) {
          await this.checklistRepo.seedChecklistItems(userId, created.id, checklistSeeds, created.date, created.createdAt, tx);
        }

        if (source.seriesId) {
          const syncPayload: MemberBookingForSync = {
            id: created.id,
            date: created.date,
            fee: created.fee as MemberBookingForSync['fee'],
            sets: (created.sets ?? []) as Array<{ label: string | null; duration: number }>,
          };
          await this.seriesService.syncMemberJoin(userId, source.seriesId, syncPayload, tx);
        }

        return created;
      },
      { maxWait: 5000, timeout: 15000 },
    );

    // A copied booking carries its source's venue, so add_venue must start COMPLETE rather
    // than re-nag work already done (PRD #511 Story 20). Post-commit + best-effort.
    await this.reeval.onBookingChanged(copied.id);

    return this.mapBooking(copied);
  }

  async update(userId: string, id: string, dto: UpdateBookingDto): Promise<MappedBooking> {
    await this.assertOwnership(userId, id);
    // FK-ownership (#709): validate any contact FK present in the patch. Nullish values (an
    // omitted field, or venue/agent cleared to null) are skipped by assertOwned.
    await this.contacts.assertOwned(userId, [dto.customerId, dto.venueId, dto.bookingAgentId]);
    const updated = await this.repo.update(id, dto);
    if (dto.date !== undefined) {
      await this.checklistRepo.recomputeChecklistDueDates(id, updated.date, updated.createdAt);
    }
    // Re-evaluate auto-complete rules when a field a rule binds to changes (status drives stage
    // gates, venueId the add_venue item, fee the invoice preconditions — ADR-0057).
    if (touchesRuleBoundField(dto)) {
      await this.reeval.onBookingChanged(id);
    }
    // Reconcile the series' DRAFT invoice whenever a member's status changes (ADR-0043's
    // 2026-08-18 amendment, #850): CANCELLED removes its traced line, any other status (re-)adds
    // it. Fires on every status change, not only a genuine CANCELLED transition — both sync
    // methods are idempotent no-ops when there is nothing to do, so a CONFIRMED→COMPLETE update
    // costs one harmless read rather than needing the old status threaded through to detect the
    // boundary crossing.
    if (dto.status !== undefined && updated.seriesId) {
      await this.syncSeriesBillability(userId, updated.seriesId, updated.id, updated.status, {
        id: updated.id,
        date: updated.date,
        fee: updated.fee as MemberBookingForSync['fee'],
        sets: (updated.sets ?? []) as Array<{ label: string | null; duration: number }>,
      });
    }
    // ADR-0071: a write returns the same mapped shape a read of the same resource would.
    return this.mapBooking(updated);
  }

  /**
   * Reconcile a series' DRAFT invoice against one member's billability: CANCELLED removes its
   * traced line, any other status (re-)adds it — both sync methods are idempotent no-ops when
   * there is nothing to do, and DRAFT-only by construction (ADR-0043). `joinPayload` is optional
   * because a CANCELLED transition never needs it — {@link delete}, which always cancels, omits
   * it. Mirrors ChecklistReevaluator's log-and-swallow policy (ADR-0062): a sync failure must
   * never fail the booking's own status update.
   */
  private async syncSeriesBillability(
    userId: string,
    seriesId: string,
    bookingId: string,
    status: BookingStatus,
    joinPayload?: MemberBookingForSync,
  ): Promise<void> {
    try {
      if (status === BookingStatus.CANCELLED) {
        await this.seriesService.syncMemberLeave(userId, seriesId, bookingId);
      } else if (joinPayload) {
        await this.seriesService.syncMemberJoin(userId, seriesId, joinPayload);
      }
    } catch (err) {
      this.logger.warn(
        `Series billability reconcile failed for booking ${bookingId} in series ${seriesId}`,
        err instanceof Error ? err.stack : String(err),
      );
    }
  }

  // Not routed through the shared mapper (ADR-0071 scopes the parity rule to "creating, patching,
  // updating a series, and reading"): the controller returns 204 No Content for a cancel, which by
  // definition carries no body, so there is no client-visible shape to unify. `repo.cancel` also
  // has no `include`, unlike every mapped write — adding one just to feed a discarded body would
  // be an unjustified over-fetch.
  async delete(userId: string, id: string) {
    await this.assertOwnership(userId, id);
    const cancelled = await this.repo.cancel(id);
    // The other status-mutation path to CANCELLED — reconciles the series billability exactly
    // like update() does (#850). Always CANCELLED here, so no joinPayload is needed.
    if (cancelled.seriesId) {
      await this.syncSeriesBillability(userId, cancelled.seriesId, cancelled.id, cancelled.status);
    }
    return cancelled;
  }

  async addSet(userId: string, bookingId: string, dto: CreateSetDto) {
    await this.assertOwnership(userId, bookingId);
    const result = await this.repo.addSet(userId, bookingId, dto);
    // Re-evaluate: the first set satisfies build_itinerary (PRD #511 Story 21). Post-add + best-effort.
    await this.reeval.onBookingChanged(bookingId);
    return result;
  }

  async updateSet(userId: string, bookingId: string, setId: string, dto: UpdateSetDto) {
    await this.assertOwnership(userId, bookingId);
    const set = await this.repo.findSet(userId, bookingId, setId);
    if (!set) throw new NotFoundException('Set not found');
    // Re-parenting: a non-null target package must belong to this booking (null = ungroup).
    if (dto.packageId != null) {
      const pkg = await this.repo.findBookingPackage(userId, bookingId, dto.packageId);
      if (!pkg) throw new NotFoundException('Package not found');
    }
    return this.repo.updateSet(setId, dto);
  }

  async deleteSet(userId: string, bookingId: string, setId: string) {
    await this.assertOwnership(userId, bookingId);
    const set = await this.repo.findSet(userId, bookingId, setId);
    if (!set) throw new NotFoundException('Set not found');
    return this.repo.deleteSet(setId);
  }

  async getMusicFormConfig(userId: string, bookingId: string) {
    await this.assertOwnership(userId, bookingId);
    const config = await this.musicFormRepo.findMusicFormConfig(bookingId);
    if (!config) throw new NotFoundException('Music form config not found');
    return config;
  }

  async upsertMusicFormConfig(userId: string, bookingId: string, dto: UpsertMusicFormConfigDto) {
    await this.assertOwnership(userId, bookingId);
    return this.musicFormRepo.upsertMusicFormConfig(userId, bookingId, dto);
  }

  async deleteMusicFormConfig(userId: string, bookingId: string) {
    await this.assertOwnership(userId, bookingId);
    return this.musicFormRepo.deleteMusicFormConfig(bookingId);
  }

  // #533: publish the music form (save latest config + make it client-visible). Re-evaluates the
  // checklist so the `set_up_and_publish` step (slice #630) auto-completes; best-effort like the
  // other music-form mutations.
  async publishMusicFormConfig(userId: string, bookingId: string, dto: UpsertMusicFormConfigDto) {
    await this.assertOwnership(userId, bookingId);
    const config = await this.musicFormRepo.publishMusicFormConfig(userId, bookingId, dto);
    await this.reeval.onBookingChanged(bookingId);
    return config;
  }

  // #533: un-publish (back to draft/hidden), reversible. The set_up_and_publish step is sticky once
  // COMPLETE, so evaluate() alone won't reopen it — un-stick it first (same reset the invoice-void
  // flow uses), then re-evaluate against the now-false musicFormPublished fact → PENDING.
  async unpublishMusicFormConfig(userId: string, bookingId: string) {
    await this.assertOwnership(userId, bookingId);
    const config = await this.musicFormRepo.unpublishMusicFormConfig(bookingId);
    await this.checklistRepo.resetItemByKey(bookingId, 'set_up_and_publish');
    await this.reeval.onBookingChanged(bookingId);
    return config;
  }

  async applyPackageTemplate(userId: string, bookingId: string, packageTemplateId: string) {
    await this.assertOwnership(userId, bookingId);
    const templates = await this.repo.findPackageTemplates(userId, [packageTemplateId]);
    if (!templates.length) throw new NotFoundException('Package template not found');
    const template = templates[0];
    const booking = await this.repo.applyPackageTemplate(userId, bookingId, template);
    const mapped = this.mapBooking(booking!);

    // Apply-later music-form suggestion (ADR-0046). Provenance is severed, so apply
    // time is the only moment the template's key moments/genres are knowable for this
    // booking. When the form is on we *offer* them — never silently write (the repo
    // does not touch the config; the frontend lets the musician accept or dismiss).
    const suggestion =
      mapped.hasMusicFormConfig &&
      (template.keyMoments.length > 0 || template.defaultGenreSelection.length > 0)
        ? {
            keyMoments: template.keyMoments.map((label) => ({ label, section: template.label })),
            genres: template.defaultGenreSelection,
          }
        : null;

    // Re-evaluate: applying a template seeds sets, satisfying build_itinerary
    // (PRD #511 Story 21: never nag work already done). Post-apply + best-effort.
    if (template.defaultLineupTemplate) await this.reeval.onBandRosterChanged(userId, bookingId);
    else await this.reeval.onBookingChanged(bookingId);

    return { booking: mapped, suggestion };
  }

  async updatePackage(userId: string, bookingId: string, packageId: string, dto: UpdateBookingPackageDto) {
    await this.assertOwnership(userId, bookingId);
    const pkg = await this.repo.findBookingPackage(userId, bookingId, packageId);
    if (!pkg) throw new NotFoundException('Applied package not found');
    const booking = await this.repo.updatePackage(bookingId, packageId, dto);
    return this.mapBooking(booking!);
  }

  async removePackage(userId: string, bookingId: string, packageId: string) {
    await this.assertOwnership(userId, bookingId);
    const pkg = await this.repo.findBookingPackage(userId, bookingId, packageId);
    if (!pkg) throw new NotFoundException('Applied package not found');
    const booking = await this.repo.removePackage(bookingId, packageId, pkg.label);
    return this.mapBooking(booking!);
  }

  // Applies a lineup template as chairs (ADR-0072 §3, #884) — exactly as applyPackageTemplate
  // produces PerformanceSet rows. #987: `packageIds` is the set of segments the resulting Lineup
  // plays, so one band playing the drinks and the reception is one Lineup with two links rather
  // than two Lineups the musician has to de-duplicate by eye. Empty is not "missing": on a
  // package-less booking it is the whole gig, on a packaged one it is a Lineup parked with nothing
  // to play yet (ADR-0081 §4) — the repository tells them apart, not this layer.
  async applyLineupTemplate(userId: string, bookingId: string, dto: ApplyLineupTemplateDto) {
    await this.assertOwnership(userId, bookingId);
    const lineup = await this.lineups.findOne(userId, dto.lineupTemplateId);
    if (!lineup) throw new NotFoundException('Lineup template not found');
    await this.assertPackagesBelongToBooking(userId, bookingId, dto.packageIds);
    const booking = await this.repo.applyLineupTemplate(
      userId,
      bookingId,
      { label: lineup.label, slots: lineup.slots.map((s) => ({ role: s.role, order: s.order })) },
      dto.packageIds,
    );
    await this.reeval.onBandRosterChanged(userId, bookingId);
    // ADR-0071: a write returns the same mapped shape a read of the same resource would.
    return this.mapBooking(booking!);
  }

  // #987 journey ④ — "the drinks set is downgraded". Replaces the Lineup's whole segment set,
  // leaving its chairs (and so its people, their tokens and their confirmations) untouched.
  async setLineupSegments(userId: string, bookingId: string, lineupId: string, dto: UpdateLineupSegmentsDto) {
    await this.assertOwnership(userId, bookingId);
    const lineup = await this.repo.findLineup(userId, bookingId, lineupId);
    if (!lineup) throw new NotFoundException('Lineup not found');
    await this.assertPackagesBelongToBooking(userId, bookingId, dto.packageIds);
    const booking = await this.repo.setLineupSegments(userId, bookingId, lineupId, dto.packageIds);
    return this.mapBooking(booking!);
  }

  async setPackageLineup(userId: string, bookingId: string, packageId: string, dto: SetPackageLineupDto) {
    await this.assertOwnership(userId, bookingId);
    const pkg = await this.repo.findBookingPackage(userId, bookingId, packageId);
    if (!pkg) throw new NotFoundException('Package not found');
    const selection = await this.resolvePackageLineupSelection(userId, bookingId, dto);
    const booking = await this.repo.setPackageLineup(userId, bookingId, packageId, selection);
    await this.reeval.onBandRosterChanged(userId, bookingId);
    return this.mapBooking(booking!);
  }

  private async resolvePackageLineupSelection(
    userId: string,
    bookingId: string,
    dto: SetPackageLineupDto,
  ): Promise<PackageLineupSelection> {
    switch (dto.kind) {
      case 'booking-lineup': {
        const lineup = await this.repo.findLineup(userId, bookingId, dto.lineupId!);
        if (!lineup) throw new NotFoundException('Lineup not found');
        return { kind: 'booking-lineup', lineupId: lineup.id };
      }
      case 'template': {
        const lineup = await this.lineups.findOne(userId, dto.lineupTemplateId!);
        if (!lineup) throw new NotFoundException('Lineup template not found');
        return {
          kind: 'template',
          lineup: { label: lineup.label, slots: lineup.slots.map((slot) => ({ role: slot.role, order: slot.order })) },
        };
      }
      case 'new-lineup':
      case 'decide-later':
        return { kind: dto.kind };
    }
  }

  // "Remove … from this booking" on the Lineups card (#983) — takes the band and its parts off the
  // gig. Booking-scoped member rows survive, as they do when a chair is deleted.
  async removeLineup(userId: string, bookingId: string, lineupId: string) {
    await this.assertOwnership(userId, bookingId);
    const lineup = await this.repo.findLineup(userId, bookingId, lineupId);
    if (!lineup) throw new NotFoundException('Lineup not found');
    const booking = await this.repo.deleteLineup(bookingId, lineupId);
    await this.reeval.onBandRosterChanged(userId, bookingId);
    return this.mapBooking(booking!);
  }

  // Every segment a write names must belong to this booking before any of it is written — a
  // foreign or stale Package id must 404, never silently link (ADR-0061).
  private async assertPackagesBelongToBooking(userId: string, bookingId: string, packageIds: string[]) {
    for (const packageId of packageIds) {
      const pkg = await this.repo.findBookingPackage(userId, bookingId, packageId);
      if (!pkg) throw new NotFoundException('Package not found');
    }
  }

  // #987: a chair names its Lineup, not its segment (ADR-0081 §1). Omitted, the repository starts
  // a fresh unnamed Lineup — the musician with no lineup templates adding one part at a time (#884).
  async addChair(userId: string, bookingId: string, dto: CreateChairDto) {
    await this.assertOwnership(userId, bookingId);
    if (dto.lineupId) {
      const lineup = await this.repo.findLineup(userId, bookingId, dto.lineupId);
      if (!lineup) throw new NotFoundException('Lineup not found');
    }
    const chair = await this.repo.addChair(userId, bookingId, dto);
    await this.reeval.onBandRosterChanged(userId, bookingId);
    return chair;
  }

  async updateChair(userId: string, bookingId: string, chairId: string, dto: UpdateChairDto) {
    await this.assertOwnership(userId, bookingId);
    const chair = await this.repo.findChair(userId, bookingId, chairId);
    if (!chair) throw new NotFoundException('Chair not found');
    if (dto.lineupId) {
      const lineup = await this.repo.findLineup(userId, bookingId, dto.lineupId);
      if (!lineup) throw new NotFoundException('Lineup not found');
    }
    return this.repo.updateChair(chairId, dto, chair.lineupId);
  }

  async deleteChair(userId: string, bookingId: string, chairId: string) {
    await this.assertOwnership(userId, bookingId);
    const chair = await this.repo.findChair(userId, bookingId, chairId);
    if (!chair) throw new NotFoundException('Chair not found');
    const deleted = await this.repo.deleteChair(chairId, chair.lineupId);
    await this.reeval.onBandRosterChanged(userId, bookingId);
    return deleted;
  }

  // Assignment never creates or destroys a chair row, it sets a field (ADR-0072 §2). Filling a
  // chair reuses the contact's existing member row on this booking if one exists — one token, one
  // fee, one status however many chairs they fill — and creates one on first assignment.
  // `contactId: null` vacates the chair without touching the member row it held.
  //
  // `isSelf` is derived here, not sent by the client (#1036, ADR-0083): `findOne` (replacing a
  // bare ownership check) doubles as the contact lookup that tells us whether the assignee is the
  // account-owner Contact, so the member row's `isSelf` is set atomically in the same request —
  // no second PATCH, no race window between "chair assigned" and "isSelf set".
  async assignChair(userId: string, bookingId: string, chairId: string, dto: AssignChairDto) {
    await this.assertOwnership(userId, bookingId);
    const chair = await this.repo.findChair(userId, bookingId, chairId);
    if (!chair) throw new NotFoundException('Chair not found');

    if (dto.contactId == null) {
      const updated = await this.repo.setChairMember(chairId, null);
      await this.reeval.onBandRosterChanged(userId, bookingId);
      return updated;
    }

    const contact = await this.contacts.findOne(userId, dto.contactId);
    const existing = await this.repo.findActiveMemberByContact(userId, bookingId, dto.contactId);
    const member = existing ?? (await this.repo.createMember(userId, bookingId, dto.contactId));
    // Nobody invites themselves (ADR-0084 §7): the account owner's row goes ADDED → CONFIRMED in
    // the same write. No `invitedAt`/`respondedAt` — there was no invitation and no answer.
    const selfUpdate: Prisma.BookingBandMemberUpdateInput = {};
    if (member.isSelf !== contact.isAccountOwner) selfUpdate.isSelf = contact.isAccountOwner;
    if (contact.isAccountOwner && member.status === INITIAL_BAND_MEMBER_STATUS) selfUpdate.status = 'CONFIRMED';
    if (Object.keys(selfUpdate).length > 0) {
      await this.repo.updateMember(member.id, selfUpdate);
    }
    const updated = await this.repo.setChairMember(chairId, member.id);
    await this.reeval.onBandRosterChanged(userId, bookingId);
    return updated;
  }

  // Every transition in this slice is organiser-driven from the Band sheet (ADR-0072 §5) — no
  // transition graph to enforce, just the lifecycle timestamps a status change implies. Stamped
  // unconditionally on each qualifying transition so it always reflects the most recent one (e.g.
  // re-confirming after a decline updates `respondedAt` again).
  async updateBandMember(userId: string, bookingId: string, memberId: string, dto: UpdateBandMemberDto) {
    await this.assertOwnership(userId, bookingId);
    const member = await this.repo.findMember(userId, bookingId, memberId);
    if (!member) throw new NotFoundException('Band member not found');

    const data: Prisma.BookingBandMemberUpdateInput = { ...dto };
    if (dto.status === 'INVITED') data.invitedAt = new Date();
    if (dto.status === 'CONFIRMED' || dto.status === 'DECLINED') data.respondedAt = new Date();

    const updated = dto.status !== undefined
      ? await this.repo.updateMemberAndMaybeClearChairs(userId, bookingId, memberId, data, dto.status === 'DECLINED')
      : await this.repo.updateMember(memberId, data);
    // Roster status/isSelf changes can alter a materialised pair or regress the
    // READY checklist. Reset the sticky goal/preconditions explicitly before the
    // evaluator runs; status changes re-open this member's confirmation so it can
    // become PENDING/DECLINED instead of preserving a stale COMPLETE state.
    if (dto.status !== undefined || dto.isSelf !== undefined) {
      await this.reeval.onBandRosterChanged(userId, bookingId, dto.status !== undefined ? memberId : undefined);
    }
    return updated;
  }

  // Soft removal (ADR-0072 §5): the person's answer and what the organiser did to the roster are
  // separate facts, so there is no REPLACED status — `removeMember` freezes `status` and stamps
  // `removedAt`, vacating every chair this member held. A re-invite is a fresh member row.
  async removeBandMember(userId: string, bookingId: string, memberId: string) {
    await this.assertOwnership(userId, bookingId);
    const member = await this.repo.findMember(userId, bookingId, memberId);
    if (!member) throw new NotFoundException('Band member not found');
    await this.repo.removeMember(memberId);
    await this.reeval.onBandRosterChanged(userId, bookingId);
  }

  // The single place the booking response shape is constructed (ADR-0071). Every read and write
  // method funnels its `bookingDetailSelect`-shaped row through here rather than re-deriving the shape.
  private mapBooking(booking: BookingDetailRow): MappedBooking {
    const { musicFormConfig, musicFormResponse, contracts, bandChairs, bandMembers, lineups, ...rest } = booking;
    const bandLineups = this.mapBandLineups(lineups);
    const callTimesByLineup = deriveLineupCallTimes(
      bandLineups,
      deriveCallTimes(booking.sets ?? []),
      rest.packages ?? [],
    );
    return {
      ...rest,
      hasMusicFormConfig: !!musicFormConfig,
      hasMusicFormResponse: !!musicFormResponse,
      activeContract: this.normaliseContract(contracts?.[0] ?? null),
      portalVisibility: this.buildPortalVisibility(
        contracts?.[0]?.status,
        !!musicFormConfig,
        booking.status,
        musicFormConfig?.publishedAt != null,
      ),
      bandPortalVisibility: this.buildBandPortalVisibility(
        booking.logistics,
        !!booking.venue,
        (bandMembers ?? []).some((member) => !member.isSelf),
      ),
      // ADR-0073 §6: the organiser read path. Removed members are already excluded by the query.
      band: {
        lineups: bandLineups,
        chairs: this.mapBandChairs(bandChairs, callTimesByLineup),
        members: bandMembers ?? [],
      },
    };
  }

  // The `packages` join rows collapse to `packageIds` (ADR-0081 §4) — the wire never carries the
  // LineupPackage join-row shape.
  private mapBandLineups(lineups: BookingDetailRow['lineups']): BandLineup[] {
    return (lineups ?? []).map(({ packages, ...lineup }) => ({
      ...lineup,
      packageIds: packages.map((p) => p.packageId),
    }));
  }

  private mapBandChairs(
    chairs: BookingDetailRow['bandChairs'],
    callTimesByLineup: Map<string, ChairCallTime[]>,
  ): BandChair[] {
    return (chairs ?? []).map((chair) => ({ ...chair, callTimes: callTimesByLineup.get(chair.lineupId) ?? [] }));
  }

  private normaliseContract(
    raw: { id: string; createdAt: Date; updatedAt: Date; status: string; content: unknown; signedAt: Date | null } | null,
  ): NormalisedContract | null {
    if (!raw) return null;
    return {
      id: raw.id,
      createdAt: raw.createdAt.toISOString(),
      updatedAt: raw.updatedAt.toISOString(),
      status: raw.status,
      content: raw.content,
      signedAt: raw.signedAt?.toISOString() ?? null,
    };
  }

  async getMusicFormResponse(userId: string, bookingId: string) {
    await this.assertOwnership(userId, bookingId);
    const response = await this.musicFormRepo.findMusicFormResponse(userId, bookingId);
    if (!response) throw new NotFoundException('Music form response not found');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const requests = (response.specialRequests as any[]) ?? [];
    const allSongIds = [
      ...response.selectedSongIds,
      ...requests.map((r: { songId?: string }) => r.songId).filter((id): id is string => !!id),
    ];
    const songs = await this.musicFormRepo.findSongsByIds(userId, allSongIds);
    const songMap = new Map(songs.map((s) => [s.id, s]));

    return {
      selectedSongs: response.selectedSongIds
        .map((id) => songMap.get(id))
        .filter((s): s is NonNullable<typeof s> => s !== undefined),
      specialRequests: requests.map((r: { key: string; songId?: string; freeText?: string }) => ({
        key: r.key,
        song: r.songId ? (songMap.get(r.songId) ?? null) : null,
        freeText: r.freeText ?? null,
      })),
      notes: response.notes,
      submittedAt: response.submittedAt.toISOString(),
    };
  }

  async createContract(userId: string, bookingId: string) {
    await this.assertOwnership(userId, bookingId);

    const template = await this.contractRepo.findContractTemplate(userId);
    if (!template) throw new NotFoundException('Contract template not found');

    const context = await this.mail.buildContext(userId, bookingId);
    const substituted = substituteTiptapVariables(template.content, context);

    // Void any existing active contract before creating the new one
    const existing = await this.contractRepo.findActiveContract(bookingId);
    if (existing) await this.contractRepo.voidContract(existing.id);

    const contract = await this.contractRepo.createContractRecord(userId, bookingId, substituted);
    await this.reeval.onBookingChanged(bookingId);
    return {
      id: contract.id,
      createdAt: contract.createdAt.toISOString(),
      updatedAt: contract.updatedAt.toISOString(),
      status: contract.status,
      content: contract.content,
      signedAt: null,
    };
  }

  async updateContract(userId: string, bookingId: string, contractId: string, dto: UpdateContractDto) {
    await this.assertOwnership(userId, bookingId);
    const contract = await this.contractRepo.findContractById(userId, bookingId, contractId);
    if (!contract) throw new NotFoundException('Contract not found');
    const updated = await this.contractRepo.updateContract(contractId, dto);
    return {
      id: updated.id,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      status: updated.status,
      content: updated.content,
      signedAt: updated.signedAt?.toISOString() ?? null,
    };
  }

  async sendContract(userId: string, bookingId: string, contractId: string) {
    await this.assertOwnership(userId, bookingId);
    const contract = await this.contractRepo.findContractById(userId, bookingId, contractId);
    if (!contract) throw new NotFoundException('Contract not found');
    if (contract.status !== 'DRAFT') throw new BadRequestException('Only DRAFT contracts can be sent');
    const updated = await this.contractRepo.markContractSent(contractId);
    await this.reeval.onBookingChanged(bookingId);
    return {
      id: updated.id,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      status: updated.status,
      content: updated.content,
      signedAt: null,
    };
  }

  async deleteContract(userId: string, bookingId: string, contractId: string) {
    await this.assertOwnership(userId, bookingId);
    const contract = await this.contractRepo.findContractById(userId, bookingId, contractId);
    if (!contract) throw new NotFoundException('Contract not found');
    if (contract.status !== 'DRAFT') throw new BadRequestException('Only DRAFT contracts can be deleted');
    await this.contractRepo.deleteContract(contractId);
  }

  async voidContract(userId: string, bookingId: string, contractId: string, confirmSignedVoid?: boolean) {
    await this.assertOwnership(userId, bookingId);
    const contract = await this.contractRepo.findContractById(userId, bookingId, contractId);
    if (!contract) throw new NotFoundException('Contract not found');
    if (contract.status === 'VOID') throw new BadRequestException('Contract is already VOID');
    if (contract.status === 'SIGNED' && !confirmSignedVoid) {
      throw new BadRequestException('Voiding a signed contract requires confirmSignedVoid: true');
    }
    await this.contractRepo.voidContract(contractId);
    await this.reeval.onBookingChanged(bookingId);
  }

  async getChecklist(userId: string, bookingId: string) {
    await this.assertOwnership(userId, bookingId);
    const [items, depositInvoices] = await Promise.all([
      this.repo.findChecklistItems(userId, bookingId),
      this.repo.findDepositInvoiceStatuses(userId, bookingId),
    ]);
    return items.map(({ steps, ...item }) => ({
      ...item,
      isBandGoal: isBandGoalKey(item.key),
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
      completedAt: item.completedAt?.toISOString() ?? null,
      dueDate: item.dueDate?.toISOString() ?? null,
      ...deriveShortcut(item.autoCompleteRule as Record<string, unknown> | null, depositInvoices),
      // Multi-step goal steps (ADR-0057). The client derives the active step + fold; the
      // active step's action (#611) routes via the same `deriveShortcut` the goal uses, so
      // both atomic goals and active steps share one shortcut-routing code path on the client.
      steps: (steps ?? []).map((step) => ({
          id: step.id,
          key: step.key,
          bandMemberId: step.bandMemberId ?? null,
          label: step.label,
        order: step.order,
        kind: step.kind,
        completeMode: step.completeMode,
        state: step.state,
        completedBy: step.completedBy,
        completedAt: step.completedAt?.toISOString() ?? null,
        autoCompleteRule: step.autoCompleteRule as Record<string, unknown> | null,
        ...deriveShortcut(step.autoCompleteRule as Record<string, unknown> | null, depositInvoices),
      })),
    }));
  }

  async updateChecklistItem(
    userId: string,
    bookingId: string,
    itemId: string,
    state: 'COMPLETE' | 'PENDING' | 'SKIPPED',
  ) {
    await this.assertOwnership(userId, bookingId);
    const result = await this.checklistRepo.updateChecklistItemState(userId, bookingId, itemId, state);
    if (result.count === 0) throw new NotFoundException('Checklist item not found');
    // deposit_received no longer stamps the booking (TIM-47): it reads its invoice's PAID status
    // exactly as balance_received does. Toggling the step records nothing — a payment taken without
    // an invoice is not money as far as GigLoop is concerned (ADR-0068).
    await this.reeval.onBookingChanged(bookingId);
    // Return the recomputed checklist (post-evaluate) so the client settles the
    // toggle and its dependency cascade in one round-trip — no follow-up refetch.
    return this.getChecklist(userId, bookingId);
  }

  async addChecklistItem(
    userId: string,
    bookingId: string,
    label: string,
    requiredForStatus: string | null,
    dueDate: string | null,
    concern: string | null = null,
  ) {
    await this.assertOwnership(userId, bookingId);
    const maxOrder = await this.repo.getMaxChecklistOrder(bookingId);
    const item = await this.repo.createChecklistItem(
      userId,
      bookingId,
      label,
      requiredForStatus ?? null,
      dueDate ? new Date(dueDate) : null,
      maxOrder + 1,
      concern,
    );
    return {
      ...item,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
      completedAt: null,
      dueDate: item.dueDate?.toISOString() ?? null,
    };
  }

  // Turn a system reminder on for a booking (ADR-0052): un-skip an existing record,
  // or on-demand seed one if none exists. Idempotent if it is already on.
  async enableReminder(userId: string, bookingId: string, key: string) {
    if (!isChecklistDefaultAvailable(key)) {
      throw new NotFoundException('Reminder not found');
    }
    const booking = await this.findOne(userId, bookingId);
    const existing = await this.checklistRepo.findItemByKey(bookingId, key);
    if (existing) {
      if (existing.state === 'SKIPPED') {
        await this.checklistRepo.updateChecklistItemState(userId, bookingId, existing.id, 'PENDING');
      }
    } else {
      await this.checklistRepo.seedReminderItem(
        userId,
        bookingId,
        key,
        booking.date,
        booking.createdAt,
      );
    }
    // Settle dependency/auto-complete state for the (possibly new) item and downstream.
    await this.reeval.onBookingChanged(bookingId);
    return { success: true };
  }

  // The ordered "Remind me about" list for one concern on one booking (selector,
  // Module 2). Global master-switch disables come from the user's checklist template.
  async getApplicableReminders(userId: string, bookingId: string, concern: ReminderConcern) {
    const booking = await this.findOne(userId, bookingId);
    const [items, profile] = await Promise.all([
      this.repo.findChecklistItemsForReminders(userId, bookingId),
      this.repo.findUserProfile(userId),
    ]);
    const defaults = getChecklistDefaults(profile?.preferences as Record<string, unknown> | null);
    const disabledKeys = new Set(
      defaults.filter((d) => d.enabled === false && d.key).map((d) => d.key as string),
    );
    for (const key of BAND_GOAL_KEYS) if (!defaults.some((d) => d.key === key)) disabledKeys.add(key);
    return selectApplicableReminders(concern, {
      items: items as ReminderItemInput[],
      status: booking.status,
      disabledKeys,
    });
  }

  // Pre-creation preview for the New Booking form (#560): the system reminders a booking started at
  // `status` would offer, grouped by concern. No booking exists yet, so this runs over the user's
  // template defaults (for the disabled-key master switch) rather than a real checklist.
  async previewReminders(userId: string, status: string): Promise<ReminderPreview[]> {
    const profile = await this.repo.findUserProfile(userId);
    const defaults = getChecklistDefaults(profile?.preferences as Record<string, unknown> | null);
    const disabledKeys = new Set(
      defaults.filter((d) => d.enabled === false && d.key).map((d) => d.key as string),
    );
    for (const key of BAND_GOAL_KEYS) if (!defaults.some((d) => d.key === key)) disabledKeys.add(key);
    return previewApplicableReminders({ status, disabledKeys });
  }

  private async checkSeriesJoin(
    userId: string,
    bookingId: string,
    seriesId: string,
    booking: { customerId: string; customer: { name: string } },
    confirm?: boolean,
  ): Promise<{ requiresConfirmation: true; warning: string } | null> {
    const series = await this.seriesRepo.findOneLight(userId, seriesId);
    if (!series) throw new NotFoundException('Series not found');

    const nonVoidCount = await this.repo.countNonVoidInvoices(bookingId);
    if (nonVoidCount > 0) {
      throw new ConflictException(
        'This booking has non-VOID invoices. Void or delete them before adding the booking to a series.',
      );
    }

    await this.seriesService.assertMembershipMutable(userId, seriesId);

    if (booking.customerId !== series.customerId && !confirm) {
      return {
        requiresConfirmation: true,
        warning: `This booking's customer (${booking.customer.name}) differs from the series billing customer (${series.customer.name}). The series invoice will be addressed to ${series.customer.name}. Resend with confirm: true to proceed.`,
      };
    }
    return null;
  }

  async updateSeries(
    userId: string,
    bookingId: string,
    seriesId: string | null,
    confirm?: boolean,
    newSeriesLabel?: string,
  ): Promise<MappedBooking | { requiresConfirmation: true; warning: string }> {
    const booking = await this.findOne(userId, bookingId);
    const previousSeriesId = booking.seriesId;

    if (newSeriesLabel) {
      const created = await this.seriesRepo.create(userId, newSeriesLabel, booking.customerId);
      seriesId = created.id;
    }

    if (seriesId !== null) {
      const earlyReturn = await this.checkSeriesJoin(userId, bookingId, seriesId, booking, confirm);
      if (earlyReturn) return earlyReturn;
    } else if (previousSeriesId) {
      await this.seriesService.assertMembershipMutable(userId, previousSeriesId);
    }

    const result = await this.repo.updateSeries(bookingId, seriesId);

    if (seriesId !== null) {
      const syncPayload: MemberBookingForSync = {
        id: booking.id,
        date: booking.date,
        fee: booking.fee as MemberBookingForSync['fee'],
        sets: booking.sets,
      };
      await this.seriesService.syncMemberJoin(userId, seriesId, syncPayload);
      // ADR-0078: closes the pre-existing gap where retroactive join never re-derived the
      // checklist — creation already covers this via its own reeval call.
      await this.reeval.onBookingChanged(bookingId);
    } else if (previousSeriesId) {
      await this.seriesService.syncMemberLeave(userId, previousSeriesId, bookingId);
      // ADR-0078: same gap on the leave branch. Money goals stay SKIPPED (sticky terminal
      // state) — this does not resurrect them; the manual "Restore" control does.
      await this.reeval.onBookingChanged(bookingId);
    }

    // ADR-0071: a write returns the same mapped shape a read of the same resource would.
    return this.mapBooking(result);
  }

  async getActions(userId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const profile = await this.repo.findUserProfile(userId);
    const prefs = profile?.preferences as { reminderLeadDays?: number } | null;
    const reminderLeadDays = prefs?.reminderLeadDays ?? 7;

    const actions = await this.checklistRepo.findActionItems(userId, today, reminderLeadDays);

    return actions.map(({ booking, item }) => ({
      bookingId: booking.id,
      bookingDate: booking.date.toISOString(),
      bookingTitle: booking.title,
      customerName: booking.customer.name,
      venueName: booking.venue?.name ?? null,
      item: {
        key: item.key ?? '',
        label: item.label,
        state: (item.state === 'FAILED' ? 'failed' : 'outstanding') as 'failed' | 'outstanding',
      },
    }));
  }
}
