import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { BookingsService } from './bookings.service';
import { BookingsRepository } from './bookings.repository';
import { ContractRepository } from './contract.repository';
import { MusicFormConfigRepository } from './music-form-config.repository';
import { ContactsService } from '../contacts/contacts.service';
import { ChecklistRepository } from '../checklist/checklist.repository';
import { SeriesRepository } from '../series/series.repository';
import { SeriesService } from '../series/series.service';
import { MailService } from '../mail/mail.service';
import { ChecklistReevaluator } from '../checklist/checklist-reevaluator.service';
import { PrismaService } from '../prisma/prisma.service';
import { LineupsService } from '../lineups/lineups.service';
import { BAND_BRIEFED_GOAL_KEY, BAND_CHECKLIST_GOAL_KEY } from '../checklist/checklist-defaults';
import type { EmailContext } from '../mail/mail.service';

// Tagged sentinel handed to the $transaction callback as `tx`. Asserting each write
// received THIS object proves all writes are enrolled in the one transaction (ADR-0047).
const TX = { __tx: true } as const;

type MockRepo = {
  findAll: jest.Mock;
  findOne: jest.Mock;
  findForOwnership: jest.Mock;
  findOneForClone: jest.Mock;
  cloneBookingCore: jest.Mock;
  create: jest.Mock;
  findPackageTemplates: jest.Mock;
  createWithPackageTemplates: jest.Mock;
  findBookingPackage: jest.Mock;
  applyPackageTemplate: jest.Mock;
  updatePackage: jest.Mock;
  removePackage: jest.Mock;
  applyLineupTemplate: jest.Mock;
  setPackageLineup: jest.Mock;
  findChair: jest.Mock;
  findLineup: jest.Mock;
  setLineupSegments: jest.Mock;
  deleteLineup: jest.Mock;
  addChair: jest.Mock;
  updateChair: jest.Mock;
  deleteChair: jest.Mock;
  findActiveMemberByContact: jest.Mock;
  createMember: jest.Mock;
  setChairMember: jest.Mock;
  findMember: jest.Mock;
  updateMember: jest.Mock;
  updateMemberAndMaybeClearChairs: jest.Mock;
  removeMember: jest.Mock;
  update: jest.Mock;
  cancel: jest.Mock;
  findSet: jest.Mock;
  addSet: jest.Mock;
  updateSet: jest.Mock;
  deleteSet: jest.Mock;
  findUserProfile: jest.Mock;
  findChecklistItems: jest.Mock;
  findDepositInvoiceStatuses: jest.Mock;
  countNonVoidInvoices: jest.Mock;
  updateSeries: jest.Mock;
  findChecklistItemsForReminders: jest.Mock;
};

type MockContractRepo = {
  findContractTemplate: jest.Mock;
  findActiveContract: jest.Mock;
  createContractRecord: jest.Mock;
  markContractSent: jest.Mock;
  voidContract: jest.Mock;
  updateContract: jest.Mock;
  findContractById: jest.Mock;
  deleteContract: jest.Mock;
};

type MockMusicFormRepo = {
  findMusicFormConfig: jest.Mock;
  upsertMusicFormConfig: jest.Mock;
  publishMusicFormConfig: jest.Mock;
  unpublishMusicFormConfig: jest.Mock;
  deleteMusicFormConfig: jest.Mock;
  findMusicFormResponse: jest.Mock;
  findSongsByIds: jest.Mock;
};

type MockSeriesRepo = { findOne: jest.Mock; findOneLight: jest.Mock; findExists: jest.Mock; create: jest.Mock };
type MockMail = { buildContext: jest.Mock };
type MockEvaluator = { onBookingChanged: jest.Mock; onBandRosterChanged: jest.Mock };
type MockChecklistRepo = {
  findActionItems: jest.Mock;
  seedChecklistItems: jest.Mock;
  recomputeChecklistDueDates: jest.Mock;
  updateChecklistItemState: jest.Mock;
  findItemByKey: jest.Mock;
  seedReminderItem: jest.Mock;
  resetItemByKey: jest.Mock;
};

function makeRepo(): MockRepo {
  return {
    findAll: jest.fn(),
    findOne: jest.fn(),
    findForOwnership: jest.fn().mockResolvedValue({ id: 'b1', userId: 'u1' }),
    findOneForClone: jest.fn(),
    cloneBookingCore: jest.fn(),
    create: jest.fn(),
    findPackageTemplates: jest.fn(),
    createWithPackageTemplates: jest.fn(),
    findBookingPackage: jest.fn(),
    applyPackageTemplate: jest.fn(),
    updatePackage: jest.fn(),
    removePackage: jest.fn(),
    applyLineupTemplate: jest.fn(),
    setPackageLineup: jest.fn(),
    findChair: jest.fn(),
    findLineup: jest.fn(),
    setLineupSegments: jest.fn(),
    deleteLineup: jest.fn(),
    addChair: jest.fn(),
    updateChair: jest.fn(),
    deleteChair: jest.fn(),
    findActiveMemberByContact: jest.fn(),
    createMember: jest.fn(),
    setChairMember: jest.fn(),
    findMember: jest.fn(),
    updateMember: jest.fn(),
    updateMemberAndMaybeClearChairs: jest.fn(),
    removeMember: jest.fn(),
    update: jest.fn(),
    cancel: jest.fn(),
    findSet: jest.fn(),
    addSet: jest.fn(),
    updateSet: jest.fn(),
    deleteSet: jest.fn(),
    findUserProfile: jest.fn(),
    findChecklistItems: jest.fn(),
    findDepositInvoiceStatuses: jest.fn().mockResolvedValue([]),
    countNonVoidInvoices: jest.fn(),
    updateSeries: jest.fn(),
    findChecklistItemsForReminders: jest.fn().mockResolvedValue([]),
  };
}

function makeMail(): MockMail {
  return { buildContext: jest.fn() };
}

function makeEvaluator(): MockEvaluator {
  return {
    onBookingChanged: jest.fn().mockResolvedValue(undefined),
    onBandRosterChanged: jest.fn().mockResolvedValue(undefined),
  };
}

function makeSeriesRepo(): MockSeriesRepo {
  return { findOne: jest.fn(), findOneLight: jest.fn(), findExists: jest.fn(), create: jest.fn() };
}

function makeSeriesService() {
  return {
    assertMembershipMutable: jest.fn().mockResolvedValue(undefined),
    syncMemberJoin: jest.fn().mockResolvedValue(undefined),
    syncMemberLeave: jest.fn().mockResolvedValue(undefined),
  };
}

function makeChecklistRepo(): MockChecklistRepo {
  return {
    findActionItems: jest.fn().mockResolvedValue([]),
    seedChecklistItems: jest.fn().mockResolvedValue({ count: 10 }),
    recomputeChecklistDueDates: jest.fn().mockResolvedValue(undefined),
    updateChecklistItemState: jest.fn().mockResolvedValue({ count: 1 }),
    findItemByKey: jest.fn().mockResolvedValue(null),
    seedReminderItem: jest.fn().mockResolvedValue({ id: 'seeded' }),
    resetItemByKey: jest.fn().mockResolvedValue(undefined),
  };
}

function makeContractRepo(): MockContractRepo {
  return {
    findContractTemplate: jest.fn(),
    findActiveContract: jest.fn(),
    createContractRecord: jest.fn(),
    markContractSent: jest.fn(),
    voidContract: jest.fn(),
    updateContract: jest.fn(),
    findContractById: jest.fn(),
    deleteContract: jest.fn(),
  };
}

function makeMusicFormRepo(): MockMusicFormRepo {
  return {
    findMusicFormConfig: jest.fn(),
    upsertMusicFormConfig: jest.fn(),
    publishMusicFormConfig: jest.fn(),
    unpublishMusicFormConfig: jest.fn(),
    deleteMusicFormConfig: jest.fn(),
    findMusicFormResponse: jest.fn(),
    findSongsByIds: jest.fn(),
  };
}

type MockPrisma = { $transaction: jest.Mock; $queryRaw: jest.Mock };

function makePrisma(): MockPrisma {
  return {
    // Run the interactive-transaction callback with the tagged sentinel as `tx`.
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(TX)),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
  };
}

type MockContacts = { assertOwned: jest.Mock; findOne: jest.Mock };

function makeContacts(): MockContacts {
  return {
    assertOwned: jest.fn().mockResolvedValue(undefined),
    findOne: jest.fn().mockResolvedValue({ id: 'c1', isAccountOwner: false }),
  };
}

type MockLineups = { findOne: jest.Mock; findByIds: jest.Mock };

function makeLineups(): MockLineups {
  return { findOne: jest.fn(), findByIds: jest.fn().mockResolvedValue([]) };
}

const booking = { id: 'b1', userId: 'u1', status: BookingStatus.CONFIRMED };
const set = { id: 's1', bookingId: 'b1', userId: 'u1' };

// The fields `mapBooking` adds to a raw repo row that carries no musicFormConfig/contracts (the
// shape every fixture in this file's `create`/`update` tests uses). ADR-0071 (#872): asserting the
// mapped shape once here, rather than repeating the literal at each call site, keeps the assertions
// from drifting out of sync with `mapBooking` itself.
function withNoContractOrMusicForm<T extends object>(raw: T) {
  return {
    ...raw,
    hasMusicFormConfig: false,
    hasMusicFormResponse: false,
    activeContract: null,
    portalVisibility: { contract: null, musicForm: null },
    bandPortalVisibility: {
      itinerary: { visible: false, reason: 'no_players_yet' },
      venue: null,
      logistics: {},
    },
    band: { lineups: [], chairs: [], members: [] },
  };
}

const baseContext: EmailContext = {
  customerName: 'Jane Smith',
  greetingName: 'Jane',
  bookingDate: '2026-08-15',
  venueName: 'The Grand Hotel',
  bookingFee: '£1,500.00',
  setsSchedule: '',
  musicianName: 'Tim Stanton',
  musicianEmail: 'tim@example.com',
  portalLink: 'https://app.gigman.com/booking/abc123',
  issueDate: '',
  invoiceTotal: '',
  invoiceDueDate: '',
};

describe('BookingsService', () => {
  let service: BookingsService;
  let repo: MockRepo;
  let seriesRepo: MockSeriesRepo;
  let seriesService: ReturnType<typeof makeSeriesService>;
  let mail: MockMail;
  let evaluator: MockEvaluator;
  let checklistRepo: MockChecklistRepo;
  let contractRepo: MockContractRepo;
  let musicFormRepo: MockMusicFormRepo;
  let contacts: MockContacts;
  let lineups: MockLineups;
  let prisma: MockPrisma;

  beforeEach(() => {
    repo = makeRepo();
    seriesRepo = makeSeriesRepo();
    seriesService = makeSeriesService();
    mail = makeMail();
    evaluator = makeEvaluator();
    checklistRepo = makeChecklistRepo();
    contractRepo = makeContractRepo();
    musicFormRepo = makeMusicFormRepo();
    contacts = makeContacts();
    lineups = makeLineups();
    prisma = makePrisma();
    service = new BookingsService(
      repo as unknown as BookingsRepository,
      seriesRepo as unknown as SeriesRepository,
      seriesService as unknown as SeriesService,
      mail as unknown as MailService,
      evaluator as unknown as ChecklistReevaluator,
      checklistRepo as unknown as ChecklistRepository,
      contractRepo as unknown as ContractRepository,
      musicFormRepo as unknown as MusicFormConfigRepository,
      contacts as unknown as ContactsService,
      lineups as unknown as LineupsService,
      prisma as unknown as PrismaService,
    );
  });

  describe('findAll', () => {
    it('delegates with an empty array when no status is given', async () => {
      repo.findAll.mockResolvedValue([booking]);
      const result = await service.findAll('u1');
      expect(repo.findAll).toHaveBeenCalledWith('u1', [], undefined, undefined, undefined, undefined);
      expect(result).toEqual([booking]);
    });

    it('passes a single valid status as a one-element array', async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll('u1', 'CONFIRMED');
      expect(repo.findAll).toHaveBeenCalledWith('u1', ['CONFIRMED'], undefined, undefined, undefined, undefined);
    });

    it('passes multiple valid statuses as an array', async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll('u1', ['CONFIRMED', 'READY']);
      expect(repo.findAll).toHaveBeenCalledWith('u1', ['CONFIRMED', 'READY'], undefined, undefined, undefined, undefined);
    });

    it('passes the search query to the repository', async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll('u1', undefined, 'smith');
      expect(repo.findAll).toHaveBeenCalledWith('u1', [], 'smith', undefined, undefined, undefined);
    });

    it('passes the event type to the repository', async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll('u1', undefined, undefined, 'WEDDING');
      expect(repo.findAll).toHaveBeenCalledWith('u1', [], undefined, 'WEDDING', undefined, undefined);
    });

    it('passes event type alongside status and search query', async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll('u1', 'CONFIRMED', 'smith', 'CORPORATE');
      expect(repo.findAll).toHaveBeenCalledWith('u1', ['CONFIRMED'], 'smith', 'CORPORATE', undefined, undefined);
    });

    it('passes from and to date bounds to the repository', async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll('u1', undefined, undefined, undefined, '2026-04-06', '2027-04-05');
      expect(repo.findAll).toHaveBeenCalledWith('u1', [], undefined, undefined, '2026-04-06', '2027-04-05');
    });

    it('passes date bounds alongside status, search query, and event type', async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll('u1', 'CONFIRMED', 'smith', 'WEDDING', '2026-04-06', '2027-04-05');
      expect(repo.findAll).toHaveBeenCalledWith('u1', ['CONFIRMED'], 'smith', 'WEDDING', '2026-04-06', '2027-04-05');
    });

    it('throws BadRequestException for an unrecognised status', () => {
      expect(() => service.findAll('u1', 'NONSENSE')).toThrow(BadRequestException);
      expect(repo.findAll).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when any status in an array is invalid', () => {
      expect(() => service.findAll('u1', ['CONFIRMED', 'NONSENSE'])).toThrow(BadRequestException);
      expect(repo.findAll).not.toHaveBeenCalled();
    });

    it('accepts CANCELLED as a valid status', async () => {
      repo.findAll.mockResolvedValue([]);
      await expect(service.findAll('u1', 'CANCELLED')).resolves.not.toThrow();
    });
  });

  describe('findOne', () => {
    it('returns the booking with hasMusicFormConfig and hasMusicFormResponse flags', async () => {
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: null, musicFormResponse: null });
      const result = await service.findOne('u1', 'b1');
      expect(repo.findOne).toHaveBeenCalledWith('u1', 'b1');
      expect(result).toMatchObject({ id: 'b1', hasMusicFormConfig: false, hasMusicFormResponse: false });
    });

    it('sets hasMusicFormConfig true when config exists', async () => {
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: { id: 'mfc1' }, musicFormResponse: null });
      const result = await service.findOne('u1', 'b1');
      expect(result.hasMusicFormConfig).toBe(true);
      expect(result.hasMusicFormResponse).toBe(false);
    });

    it('throws NotFoundException when repository returns null', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.findOne('u1', 'missing')).rejects.toThrow(NotFoundException);
    });

    it('returns cancelled bookings', async () => {
      const cancelled = { ...booking, status: BookingStatus.CANCELLED };
      repo.findOne.mockResolvedValue(cancelled);
      const result = await service.findOne('u1', 'b1');
      expect(result.status).toBe(BookingStatus.CANCELLED);
    });

    // ADR-0054 / #579: the admin indicator reads the same authority as the portal. A cancelled
    // booking hides the whole contract concern ("Not visible — cancelled") while the music-form
    // concern is unchanged by cancellation — proving buildPortalVisibility feeds booking.status
    // through, not just that the authority works in isolation.
    it('maps a cancelled booking to a cancelled contract verdict, music form unchanged', async () => {
      repo.findOne.mockResolvedValue({
        ...booking,
        status: BookingStatus.CANCELLED,
        contracts: [
          { id: 'c1', status: 'SENT', createdAt: new Date(), updatedAt: new Date(), content: null, signedAt: null },
        ],
        musicFormConfig: { id: 'mfc1', publishedAt: new Date() },
        musicFormResponse: null,
      });
      const result = await service.findOne('u1', 'b1');
      expect(result.portalVisibility.contract).toEqual({ visible: false, reason: 'cancelled' });
      // #533: cancellation gates the contract concern only — a published music form stays visible.
      expect(result.portalVisibility.musicForm).toEqual({ visible: true });
    });

    it('maps an on-but-unpublished (draft) music form to the until_published verdict (#533)', async () => {
      repo.findOne.mockResolvedValue({
        ...booking,
        musicFormConfig: { id: 'mfc1', publishedAt: null },
        musicFormResponse: null,
      });
      const result = await service.findOne('u1', 'b1');
      expect(result.portalVisibility.musicForm).toEqual({ visible: false, reason: 'until_published' });
    });

    it('returns band visibility verdicts for each surface, withholding them when only the organiser is present (#1070)', async () => {
      repo.findOne.mockResolvedValue({
        ...booking,
        venue: { id: 'v1' },
        logistics: {
          dressCode: { value: 'Black tie' },
          outfits: { value: 'Black suits' },
        },
        sets: [],
        packages: [],
        lineups: [],
        bandChairs: [],
        bandMembers: [{ isSelf: true }],
        musicFormConfig: null,
        musicFormResponse: null,
        contracts: [],
      });

      const result = await service.findOne('u1', 'b1');

      expect(result.bandPortalVisibility).toEqual({
        itinerary: { visible: false, reason: 'no_players_yet' },
        venue: { visible: false, reason: 'no_players_yet' },
        logistics: {
          dressCode: { visible: false, reason: 'no_players_yet' },
          outfits: { visible: false, reason: 'no_players_yet' },
        },
      });
    });

    it('uses the BAND portal projection as the source of detail-row verdicts (#1070)', async () => {
      repo.findOne.mockResolvedValue({
        ...booking,
        venue: { id: 'v1' },
        logistics: {
          dressCode: { value: 'Black tie' },
          outfits: { value: 'Black suits' },
          customField1: { label: 'Access code', value: '1234', shareWithBand: true },
          customField2: { label: 'Private note', value: 'Not for players', shareWithBand: false },
        },
        sets: [],
        packages: [],
        lineups: [],
        bandChairs: [],
        bandMembers: [{ isSelf: true }, { isSelf: false }],
        musicFormConfig: null,
        musicFormResponse: null,
        contracts: [],
      });

      const result = await service.findOne('u1', 'b1');

      expect(result.bandPortalVisibility).toEqual({
        itinerary: { visible: true },
        venue: { visible: true },
        logistics: {
          dressCode: { visible: false, reason: 'not_shared' },
          outfits: { visible: true },
          customField1: { visible: true },
          customField2: { visible: false, reason: 'not_shared' },
        },
      });
    });
  });

  describe('create', () => {
    const createdBooking = { ...booking, date: new Date('2026-06-01'), createdAt: new Date('2026-01-01') };

    it('delegates to repo.create when no packageTemplateIds provided', async () => {
      repo.create.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems: [] };
      const result = await service.create('u1', dto);
      // enableMusicForm defaults to false when the dto omits it.
      expect(repo.create).toHaveBeenCalledWith('u1', dto, false, TX);
      expect(repo.findPackageTemplates).not.toHaveBeenCalled();
      // ADR-0071: create returns the mapped shape (findOne's shape), not the raw repo row.
      expect(result).toEqual(withNoContractOrMusicForm(createdBooking));
    });

    it('evaluates auto-complete rules after commit so structural items reflect data set at creation (#511)', async () => {
      repo.create.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems: [] };
      await service.create('u1', dto);
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith(createdBooking.id);
    });

    it('validates ownership of the customer/venue/agent contacts before creating (#709)', async () => {
      repo.create.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', venueId: 'v1', bookingAgentId: 'a1', checklistItems: [] };
      await service.create('u1', dto);
      expect(contacts.assertOwned).toHaveBeenCalledWith('u1', ['c1', 'v1', 'a1']);
    });

    it('rejects and does not create when a referenced contact is not owned (#709)', async () => {
      contacts.assertOwned.mockRejectedValue(new NotFoundException('Contact not found'));
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'foreign', checklistItems: [] };
      await expect(service.create('u1', dto)).rejects.toThrow(NotFoundException);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('seeds checklist items from dto.checklistItems', async () => {
      repo.create.mockResolvedValue(createdBooking);
      const checklistItems = [{ label: 'Send quote', key: 'send_quote', completedBy: 'USER' as const, dependsOn: [], autoCompleteRule: null, requiredForStatus: 'PROVISIONAL' as const, dueDateRule: null }];
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems };
      await service.create('u1', dto);
      expect(checklistRepo.seedChecklistItems).toHaveBeenCalledWith(
        'u1', createdBooking.id, checklistItems, createdBooking.date, createdBooking.createdAt, TX,
      );
    });

    it('filters both band goals before repository seeding when the feature flag is off', async () => {
      const previousFlag = process.env.FEATURE_BAND_MEMBERS;
      delete process.env.FEATURE_BAND_MEMBERS;
      try {
        repo.create.mockResolvedValue(createdBooking);
        const checklistItems = [
          {
            label: 'Get the band confirmed', key: 'get_the_band_confirmed', completedBy: 'USER' as const,
            dependsOn: [], autoCompleteRule: null, requiredForStatus: 'READY' as const, dueDateRule: null,
          },
          {
            label: 'Get the band briefed', key: 'get_the_band_briefed', completedBy: 'USER' as const,
            dependsOn: [], autoCompleteRule: null, requiredForStatus: 'COMPLETE' as const, dueDateRule: null,
          },
          {
            label: 'Send the quote', key: 'send_quote', completedBy: 'USER' as const,
            dependsOn: [], autoCompleteRule: null, requiredForStatus: 'PROVISIONAL' as const, dueDateRule: null,
          },
        ];
        const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems };

        await service.create('u1', dto);

        const seeds = checklistRepo.seedChecklistItems.mock.calls[0][2];
        expect(seeds.map((item: { key?: string }) => item.key)).toEqual(['send_quote']);
      } finally {
        if (previousFlag !== undefined) process.env.FEATURE_BAND_MEMBERS = previousFlag;
      }
    });

    it('skips seeding when checklistItems is empty', async () => {
      repo.create.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems: [] };
      await service.create('u1', dto);
      expect(checklistRepo.seedChecklistItems).not.toHaveBeenCalled();
    });

    it('threads a concern-tagged custom item through to the seed (#560)', async () => {
      repo.create.mockResolvedValue(createdBooking);
      const checklistItems = [
        { label: 'Hire the marquee', completedBy: 'USER' as const, dependsOn: [], autoCompleteRule: null, requiredForStatus: 'CONFIRMED' as const, dueDateRule: null, concern: 'venue' as const },
      ];
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems };
      await service.create('u1', dto);
      expect(checklistRepo.seedChecklistItems).toHaveBeenCalledWith(
        'u1', createdBooking.id, expect.arrayContaining([expect.objectContaining({ concern: 'venue' })]),
        createdBooking.date, createdBooking.createdAt, TX,
      );
    });

    it('fetches templates and calls createWithPackageTemplates when packageTemplateIds provided', async () => {
      const tmpl = { id: 'f1', label: 'Wedding Ceremony', icon: 'heart', keyMoments: ['Processional'], defaultGenreSelection: ['CONTEMPORARY'], slots: [] };
      repo.findPackageTemplates.mockResolvedValue([tmpl]);
      repo.createWithPackageTemplates.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', packageTemplateIds: ['f1'], checklistItems: [] };
      const result = await service.create('u1', dto);
      expect(repo.findPackageTemplates).toHaveBeenCalledWith('u1', ['f1']);
      // No enableMusicForm in the dto → music form off (config row not created).
      // Undefined lineupSelections (dto.lineups omitted) — #988's per-template-default path.
      expect(repo.createWithPackageTemplates).toHaveBeenCalledWith('u1', dto, [tmpl], false, TX, undefined);
      // ADR-0071: create returns the mapped shape (findOne's shape), not the raw repo row.
      expect(result).toEqual(withNoContractOrMusicForm(createdBooking));
    });

    it('passes enableMusicForm=true to createWithPackageTemplates when the dto opts in', async () => {
      const tmpl = { id: 'f1', label: 'Wedding Ceremony', icon: 'heart', keyMoments: [], defaultGenreSelection: [], slots: [] };
      repo.findPackageTemplates.mockResolvedValue([tmpl]);
      repo.createWithPackageTemplates.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', packageTemplateIds: ['f1'], enableMusicForm: true, checklistItems: [] };
      await service.create('u1', dto);
      expect(repo.createWithPackageTemplates).toHaveBeenCalledWith('u1', dto, [tmpl], true, TX, undefined);
    });

    it('passes enableMusicForm=true to repo.create when opting in with no packages', async () => {
      repo.create.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', enableMusicForm: true, checklistItems: [] };
      await service.create('u1', dto);
      expect(repo.create).toHaveBeenCalledWith('u1', expect.objectContaining({ enableMusicForm: true }), true, TX);
    });

    it('preserves order from packageTemplateIds when creating with templates', async () => {
      const tmpl1 = { id: 'f1', label: 'A', icon: 'music', keyMoments: [], defaultGenreSelection: [], slots: [] };
      const tmpl2 = { id: 'f2', label: 'B', icon: 'music', keyMoments: [], defaultGenreSelection: [], slots: [] };
      repo.findPackageTemplates.mockResolvedValue([tmpl2, tmpl1]); // reversed from DB
      repo.findUserProfile.mockResolvedValue(null);
      repo.createWithPackageTemplates.mockResolvedValue(createdBooking);
      const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', packageTemplateIds: ['f1', 'f2'], checklistItems: [] };
      await service.create('u1', dto);
      const orderedTemplates = repo.createWithPackageTemplates.mock.calls[0][2];
      expect(orderedTemplates[0].id).toBe('f1');
      expect(orderedTemplates[1].id).toBe('f2');
    });

    // #989: `dto.lineups` — resolved to hydrated LineupSelection[] before the transaction opens
    // (ADR-0047: reads stay outside it), then threaded through as createWithPackageTemplates'
    // 6th arg. The three-state contract from the DTO's own doc comment is the thing under test.
    describe('lineup selections (#989)', () => {
      const lineupTemplate = { id: 'lt1', label: 'My five-piece', slots: [{ id: 's1', role: 'Sax', order: 1 }] };

      it('resolves undefined (omitted) straight through — falls back to per-template defaults', async () => {
        const tmpl = { id: 'f1', label: 'Ceremony', icon: 'heart', keyMoments: [], defaultGenreSelection: [], slots: [] };
        repo.findPackageTemplates.mockResolvedValue([tmpl]);
        repo.createWithPackageTemplates.mockResolvedValue(createdBooking);
        const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', packageTemplateIds: ['f1'], checklistItems: [] };
        await service.create('u1', dto);
        expect(lineups.findByIds).not.toHaveBeenCalled();
        expect(repo.createWithPackageTemplates).toHaveBeenCalledWith('u1', dto, [tmpl], false, TX, undefined);
      });

      it('an empty lineups array with no packages routes through repo.create, not createWithPackageTemplates', async () => {
        repo.create.mockResolvedValue(createdBooking);
        const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', lineups: [], checklistItems: [] };
        await service.create('u1', dto);
        expect(repo.createWithPackageTemplates).not.toHaveBeenCalled();
        expect(repo.create).toHaveBeenCalledWith('u1', dto, false, TX);
      });

      it('resolves declared lineups via lineups.findByIds and threads them through as the 6th arg', async () => {
        const tmpl = { id: 'f1', label: 'Ceremony', icon: 'heart', keyMoments: [], defaultGenreSelection: [], slots: [] };
        repo.findPackageTemplates.mockResolvedValue([tmpl]);
        repo.createWithPackageTemplates.mockResolvedValue(createdBooking);
        lineups.findByIds.mockResolvedValue([lineupTemplate]);
        const dto = {
          eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1',
          packageTemplateIds: ['f1'], lineups: [{ lineupTemplateId: 'lt1', packageTemplateIds: ['f1'] }],
          checklistItems: [],
        };
        await service.create('u1', dto);
        expect(lineups.findByIds).toHaveBeenCalledWith('u1', ['lt1']);
        expect(repo.createWithPackageTemplates).toHaveBeenCalledWith('u1', dto, [tmpl], false, TX, [
          { lineupTemplate: { id: 'lt1', label: 'My five-piece', slots: [{ role: 'Sax', order: 1 }] }, packageTemplateIds: ['f1'] },
        ]);
      });

      // The catch this issue exists to prevent recurring for: a package-less booking that
      // declares a standalone lineup must not silently drop it by falling through to the
      // plain repo.create() path, exactly as #988 fixed for packages.
      it('routes a package-less booking with a declared lineup through createWithPackageTemplates, not repo.create', async () => {
        repo.createWithPackageTemplates.mockResolvedValue(createdBooking);
        lineups.findByIds.mockResolvedValue([lineupTemplate]);
        const dto = {
          eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1',
          lineups: [{ lineupTemplateId: 'lt1', packageTemplateIds: [] }],
          checklistItems: [],
        };
        await service.create('u1', dto);
        expect(repo.create).not.toHaveBeenCalled();
        expect(repo.createWithPackageTemplates).toHaveBeenCalledWith('u1', dto, [], false, TX, [
          { lineupTemplate: { id: 'lt1', label: 'My five-piece', slots: [{ role: 'Sax', order: 1 }] }, packageTemplateIds: [] },
        ]);
      });

      it('drops a lineupTemplateId that does not resolve (foreign or stale id), mirroring the package-template lenient filter', async () => {
        // Everything the declared lineup would have written is filtered out, so — like an
        // explicit "Decide later" with no packages — there is genuinely nothing to write and
        // this correctly falls through to plain repo.create, not createWithPackageTemplates.
        repo.create.mockResolvedValue(createdBooking);
        lineups.findByIds.mockResolvedValue([]); // nothing resolves for this user
        const dto = {
          eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1',
          lineups: [{ lineupTemplateId: 'not-mine', packageTemplateIds: [] }],
          checklistItems: [],
        };
        await service.create('u1', dto);
        expect(lineups.findByIds).toHaveBeenCalledWith('u1', ['not-mine']);
        expect(repo.createWithPackageTemplates).not.toHaveBeenCalled();
        expect(repo.create).toHaveBeenCalledWith('u1', dto, false, TX);
      });

      it('dedupes lineupTemplateIds before the bulk lookup', async () => {
        repo.createWithPackageTemplates.mockResolvedValue(createdBooking);
        lineups.findByIds.mockResolvedValue([lineupTemplate]);
        const dto = {
          eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1',
          lineups: [
            { lineupTemplateId: 'lt1', packageTemplateIds: ['f1'] },
            { lineupTemplateId: 'lt1', packageTemplateIds: ['f2'] },
          ],
          checklistItems: [],
        };
        await service.create('u1', dto);
        expect(lineups.findByIds).toHaveBeenCalledWith('u1', ['lt1']);
      });
    });

    // ADR-0047 — atomic create (Path A regression guard). The unit-level proof is that
    // every write is enrolled in ONE $transaction (the literal "no booking row persists"
    // is Postgres's rollback, exercised at the integration tier, not by these mocks).
    describe('atomicity (ADR-0047 / Path A)', () => {
      const createdBooking = {
        ...booking,
        date: new Date('2026-06-01'),
        createdAt: new Date('2026-01-01'),
        fee: 100,
        sets: [],
      };
      const checklistItems = [
        { label: 'Send quote', key: 'send_quote', completedBy: 'USER' as const, dependsOn: [], autoCompleteRule: null, requiredForStatus: null, dueDateRule: null },
      ];

      it('opens a single transaction and enrols the booking + checklist + series writes in it', async () => {
        repo.create.mockResolvedValue(createdBooking);
        seriesRepo.findExists.mockResolvedValue(true);
        const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', seriesId: 's1', checklistItems };

        await service.create('u1', dto);

        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        // The same tx sentinel reaches each write — proof they share one atomic unit.
        expect(repo.create).toHaveBeenCalledWith('u1', expect.objectContaining({ seriesId: 's1' }), false, TX);
        expect(checklistRepo.seedChecklistItems).toHaveBeenCalledWith('u1', createdBooking.id, checklistItems, createdBooking.date, createdBooking.createdAt, TX);
        expect(seriesService.syncMemberJoin).toHaveBeenCalledWith('u1', 's1', expect.objectContaining({ id: createdBooking.id }), TX);
      });

      it('warms the connection before opening the transaction (cold-start handling)', async () => {
        repo.create.mockResolvedValue(createdBooking);
        const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems: [] };

        await service.create('u1', dto);

        expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
        // Warm-up ping runs before the transaction so a Neon cold-start is absorbed outside the tx timeout.
        expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(prisma.$transaction.mock.invocationCallOrder[0]);
      });

      it('propagates a checklist-seed failure so the transaction rolls back (no orphan booking)', async () => {
        repo.create.mockResolvedValue(createdBooking);
        checklistRepo.seedChecklistItems.mockRejectedValue(new Error('seed failed'));
        const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', checklistItems };

        await expect(service.create('u1', dto)).rejects.toThrow('seed failed');
        // The throw happens inside the $transaction callback, so Prisma rolls the booking back.
        expect(seriesService.syncMemberJoin).not.toHaveBeenCalled();
      });

      it('propagates a series-append failure from inside the transaction', async () => {
        repo.create.mockResolvedValue(createdBooking);
        seriesRepo.findExists.mockResolvedValue(true);
        seriesService.syncMemberJoin.mockRejectedValue(new Error('append failed'));
        const dto = { eventType: 'WEDDING' as const, date: '2026-06-01', customerId: 'c1', seriesId: 's1', checklistItems: [] };

        await expect(service.create('u1', dto)).rejects.toThrow('append failed');
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('copyBooking (Copy Event #507)', () => {
    const newBooking = {
      ...booking,
      id: 'copy1',
      status: BookingStatus.CONFIRMED,
      date: new Date('2026-09-15'),
      createdAt: new Date('2026-02-02'),
      fee: 100,
      sets: [{ label: 'Set 1', duration: 45 }],
      seriesId: 's1',
    };

    // A source loaded for cloning: a COMPLETE checklist item that must reset, plus a
    // seriesId so the membership guard + series sync run.
    function sourceForClone(overrides: Record<string, unknown> = {}) {
      return {
        id: 'src',
        userId: 'u1',
        seriesId: 's1',
        checklistItems: [
          {
            id: 'ci1',
            key: 'send_quote',
            label: 'Send quote',
            completedBy: 'USER',
            state: 'COMPLETE',
            completedAt: new Date('2026-01-10'),
            dependsOn: [],
            autoCompleteRule: null,
            requiredForStatus: 'PROVISIONAL',
            dueDate: new Date('2026-01-05'),
            dueDateRule: { basis: 'bookingDate', offsetDays: -30 },
          },
        ],
        ...overrides,
      };
    }

    it('throws NotFoundException and does not clone when the source booking is missing', async () => {
      repo.findOneForClone.mockResolvedValue(null);
      await expect(service.copyBooking('u1', 'missing', { date: '2026-09-15' })).rejects.toThrow(NotFoundException);
      expect(repo.cloneBookingCore).not.toHaveBeenCalled();
    });

    it('clones the source into the new date and returns the new booking', async () => {
      repo.findOneForClone.mockResolvedValue(sourceForClone({ seriesId: null }));
      repo.cloneBookingCore.mockResolvedValue({ ...newBooking, seriesId: null });
      const result = await service.copyBooking('u1', 'src', { date: '2026-09-15' });
      expect(repo.cloneBookingCore).toHaveBeenCalledWith('u1', expect.objectContaining({ id: 'src' }), new Date('2026-09-15'), TX);
      expect(result).toMatchObject({ id: 'copy1', status: BookingStatus.CONFIRMED });
    });

    // The actual chair/member/Lineup cloning lives in cloneBookingCore (repo.cloneBookingCore is
    // mocked here — see bookings.repository.spec.ts's 'cloneBookingCore (Copy Event)' describe for
    // that coverage). This only proves mapBooking's `bandChairs ?? []` / `bandMembers ?? []` /
    // `lineups ?? []` fallback doesn't crash when a mocked repo response omits the band relations
    // (e.g. a bandless source).
    it('falls back to an empty band block when the cloned booking carries no band relations', async () => {
      repo.findOneForClone.mockResolvedValue(sourceForClone({ seriesId: null }));
      repo.cloneBookingCore.mockResolvedValue({ ...newBooking, seriesId: null });
      const result = await service.copyBooking('u1', 'src', { date: '2026-09-15' });
      expect(result.band).toEqual({ lineups: [], chairs: [], members: [] });
    });

    it('reseeds the checklist with completion + due dates reset against the new booking', async () => {
      repo.findOneForClone.mockResolvedValue(sourceForClone({ seriesId: null }));
      repo.cloneBookingCore.mockResolvedValue({ ...newBooking, seriesId: null });
      await service.copyBooking('u1', 'src', { date: '2026-09-15' });

      const [uid, bookingId, seeds, date, createdAt, tx] = checklistRepo.seedChecklistItems.mock.calls[0];
      expect(uid).toBe('u1');
      expect(bookingId).toBe('copy1');
      // Recompute basis is the NEW booking's date/createdAt, not the source's.
      expect(date).toBe(newBooking.date);
      expect(createdAt).toBe(newBooking.createdAt);
      expect(tx).toBe(TX);
      // The seed carries the rule (so seedChecklistItems recomputes the due date) but drops
      // completion — no `state`, `completedAt`, or precomputed `dueDate` survive the copy.
      expect(seeds[0]).toEqual({
        key: 'send_quote',
        label: 'Send quote',
        completedBy: 'USER',
        dependsOn: [],
        autoCompleteRule: null,
        requiredForStatus: 'PROVISIONAL',
        dueDateRule: { basis: 'bookingDate', offsetDays: -30 },
      });
      expect(seeds[0]).not.toHaveProperty('state');
      expect(seeds[0]).not.toHaveProperty('completedAt');
      expect(seeds[0]).not.toHaveProperty('dueDate');
    });

    it('does not copy a band checklist goal while the band feature flag is off', async () => {
      const previousFlag = process.env.FEATURE_BAND_MEMBERS;
      delete process.env.FEATURE_BAND_MEMBERS;
      try {
        const source = sourceForClone({ seriesId: null });
        source.checklistItems.push({
          id: 'ci-band',
          key: 'get_the_band_confirmed',
          label: 'Get the band confirmed',
          completedBy: 'USER',
          state: 'PENDING',
          completedAt: new Date('2026-01-10'),
          dependsOn: [],
          autoCompleteRule: null,
          requiredForStatus: 'READY',
          dueDate: new Date('2026-01-05'),
          dueDateRule: { basis: 'bookingDate', offsetDays: -60 },
        });
        repo.findOneForClone.mockResolvedValue(source);
        repo.cloneBookingCore.mockResolvedValue({ ...newBooking, seriesId: null });

        await service.copyBooking('u1', 'src', { date: '2026-09-15' });

        const seeds = checklistRepo.seedChecklistItems.mock.calls[0][2];
        expect(seeds.map((item: { key?: string }) => item.key)).toEqual(['send_quote']);
      } finally {
        if (previousFlag !== undefined) process.env.FEATURE_BAND_MEMBERS = previousFlag;
      }
    });

    it('skips checklist seeding when the source has no (non-skipped) items', async () => {
      repo.findOneForClone.mockResolvedValue(sourceForClone({ seriesId: null, checklistItems: [] }));
      repo.cloneBookingCore.mockResolvedValue({ ...newBooking, seriesId: null });
      await service.copyBooking('u1', 'src', { date: '2026-09-15' });
      expect(checklistRepo.seedChecklistItems).not.toHaveBeenCalled();
    });

    it('guards membership mutability and appends the series invoice line when copying into a series', async () => {
      repo.findOneForClone.mockResolvedValue(sourceForClone());
      repo.cloneBookingCore.mockResolvedValue(newBooking);
      await service.copyBooking('u1', 'src', { date: '2026-09-15' });
      expect(seriesService.assertMembershipMutable).toHaveBeenCalledWith('u1', 's1');
      expect(seriesService.syncMemberJoin).toHaveBeenCalledWith('u1', 's1', expect.objectContaining({ id: 'copy1' }), TX);
    });

    it('does not touch series machinery for a non-series booking', async () => {
      repo.findOneForClone.mockResolvedValue(sourceForClone({ seriesId: null }));
      repo.cloneBookingCore.mockResolvedValue({ ...newBooking, seriesId: null });
      await service.copyBooking('u1', 'src', { date: '2026-09-15' });
      expect(seriesService.assertMembershipMutable).not.toHaveBeenCalled();
      expect(seriesService.syncMemberJoin).not.toHaveBeenCalled();
    });

    it('enrols the clone + checklist + series writes in a single transaction (ADR-0047)', async () => {
      repo.findOneForClone.mockResolvedValue(sourceForClone());
      repo.cloneBookingCore.mockResolvedValue(newBooking);
      await service.copyBooking('u1', 'src', { date: '2026-09-15' });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(repo.cloneBookingCore).toHaveBeenCalledWith('u1', expect.anything(), expect.any(Date), TX);
      expect(checklistRepo.seedChecklistItems).toHaveBeenCalledWith('u1', 'copy1', expect.any(Array), newBooking.date, newBooking.createdAt, TX);
      expect(seriesService.syncMemberJoin).toHaveBeenCalledWith('u1', 's1', expect.anything(), TX);
    });
  });

  describe('update', () => {
    it('updates and returns result when booking exists', async () => {
      repo.findOne.mockResolvedValue(booking);
      const updated = { ...booking, status: BookingStatus.CONFIRMED, date: new Date(), createdAt: new Date() };
      repo.update.mockResolvedValue(updated);
      const result = await service.update('u1', 'b1', { status: BookingStatus.CONFIRMED });
      expect(repo.update).toHaveBeenCalledWith('b1', { status: BookingStatus.CONFIRMED });
      // ADR-0071: update returns the mapped shape (findOne's shape), not the raw repo row.
      expect(result).toEqual(withNoContractOrMusicForm(updated));
    });

    it('throws NotFoundException without calling update when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.update('u1', 'missing', {})).rejects.toThrow(NotFoundException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('validates ownership of any contact FK present in the patch (#709)', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.update.mockResolvedValue({ ...booking, date: new Date(), createdAt: new Date() });
      await service.update('u1', 'b1', { venueId: 'v2', bookingAgentId: 'a2' });
      expect(contacts.assertOwned).toHaveBeenCalledWith('u1', [undefined, 'v2', 'a2']);
    });

    it('rejects and does not update when a patched contact FK is not owned (#709)', async () => {
      contacts.assertOwned.mockRejectedValue(new NotFoundException('Contact not found'));
      await expect(service.update('u1', 'b1', { customerId: 'foreign' })).rejects.toThrow(NotFoundException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('recomputes checklist due dates when date changes', async () => {
      const newDate = '2027-01-01';
      const updated = { ...booking, date: new Date(newDate), createdAt: new Date() };
      repo.findOne.mockResolvedValue(booking);
      repo.update.mockResolvedValue(updated);
      await service.update('u1', 'b1', { date: newDate });
      expect(checklistRepo.recomputeChecklistDueDates).toHaveBeenCalledWith('b1', updated.date, updated.createdAt);
    });

    it('does not recompute checklist due dates when date does not change', async () => {
      const updated = { ...booking, date: new Date(), createdAt: new Date() };
      repo.findOne.mockResolvedValue(booking);
      repo.update.mockResolvedValue(updated);
      await service.update('u1', 'b1', { status: BookingStatus.CONFIRMED });
      expect(checklistRepo.recomputeChecklistDueDates).not.toHaveBeenCalled();
    });

    it('re-evaluates auto-complete rules when venueId changes (auto-completes add_venue — #511)', async () => {
      const updated = { ...booking, date: new Date(), createdAt: new Date() };
      repo.findOne.mockResolvedValue(booking);
      repo.update.mockResolvedValue(updated);
      await service.update('u1', 'b1', { venueId: 'venue-1' });
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });

    it('does not re-evaluate when neither status nor venueId change', async () => {
      const updated = { ...booking, date: new Date(), createdAt: new Date() };
      repo.findOne.mockResolvedValue(booking);
      repo.update.mockResolvedValue(updated);
      await service.update('u1', 'b1', { title: 'New title' });
      expect(evaluator.onBookingChanged).not.toHaveBeenCalled();
    });

    it('round-trips logistics without modification', async () => {
      const logistics = {
        arrivalTime:    { value: '14:00', shareWithBand: true,  shareWithClient: false },
        soundCheckTime: { value: '15:00', shareWithBand: false, shareWithClient: false },
      };
      const updated = { ...booking, date: new Date(), createdAt: new Date(), logistics };
      repo.findOne.mockResolvedValue(booking);
      repo.update.mockResolvedValue(updated);
      const result = await service.update('u1', 'b1', { logistics });
      expect(repo.update).toHaveBeenCalledWith('b1', { logistics });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((result as any).logistics).toBe(logistics);
    });

    // ADR-0043's 2026-08-18 amendment (#850): a member booking crossing the CANCELLED boundary
    // reconciles its series' DRAFT invoice exactly as leaving/joining the series would.
    describe('series billability sync (#850)', () => {
      it('removes the traced line when a series member is cancelled', async () => {
        const updated = { ...booking, seriesId: 's1', status: BookingStatus.CANCELLED, date: new Date(), createdAt: new Date() };
        repo.findOne.mockResolvedValue(booking);
        repo.update.mockResolvedValue(updated);
        await service.update('u1', 'b1', { status: BookingStatus.CANCELLED });
        expect(seriesService.syncMemberLeave).toHaveBeenCalledWith('u1', 's1', 'b1');
        expect(seriesService.syncMemberJoin).not.toHaveBeenCalled();
      });

      it('re-adds the traced line when a series member is un-cancelled', async () => {
        const date = new Date();
        const sets = [{ label: 'Set 1', duration: 60 }];
        const updated = { ...booking, seriesId: 's1', status: BookingStatus.CONFIRMED, date, createdAt: new Date(), fee: '500.00', sets };
        repo.findOne.mockResolvedValue(booking);
        repo.update.mockResolvedValue(updated);
        await service.update('u1', 'b1', { status: BookingStatus.CONFIRMED });
        expect(seriesService.syncMemberJoin).toHaveBeenCalledWith('u1', 's1', { id: 'b1', date, fee: '500.00', sets });
        expect(seriesService.syncMemberLeave).not.toHaveBeenCalled();
      });

      it('does not sync when the booking is not a series member', async () => {
        const updated = { ...booking, status: BookingStatus.CANCELLED, date: new Date(), createdAt: new Date() };
        repo.findOne.mockResolvedValue(booking);
        repo.update.mockResolvedValue(updated);
        await service.update('u1', 'b1', { status: BookingStatus.CANCELLED });
        expect(seriesService.syncMemberLeave).not.toHaveBeenCalled();
        expect(seriesService.syncMemberJoin).not.toHaveBeenCalled();
      });

      it('does not sync when status is not part of the patch, even for a series member', async () => {
        const updated = { ...booking, seriesId: 's1', date: new Date(), createdAt: new Date() };
        repo.findOne.mockResolvedValue(booking);
        repo.update.mockResolvedValue(updated);
        await service.update('u1', 'b1', { venueId: 'v1' });
        expect(seriesService.syncMemberLeave).not.toHaveBeenCalled();
        expect(seriesService.syncMemberJoin).not.toHaveBeenCalled();
      });

      // Mirrors ChecklistReevaluator's log-and-swallow policy (ADR-0062) — a sync failure must
      // never fail the booking's own status update.
      it('swallows a sync failure and still returns the updated booking', async () => {
        const updated = { ...booking, seriesId: 's1', status: BookingStatus.CANCELLED, date: new Date(), createdAt: new Date() };
        repo.findOne.mockResolvedValue(booking);
        repo.update.mockResolvedValue(updated);
        seriesService.syncMemberLeave.mockRejectedValueOnce(new Error('boom'));
        const result = await service.update('u1', 'b1', { status: BookingStatus.CANCELLED });
        // ADR-0071: update returns the mapped shape (findOne's shape), not the raw repo row.
        expect(result).toEqual(withNoContractOrMusicForm(updated));
      });
    });
  });

  describe('delete', () => {
    it('cancels the booking when it exists', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.cancel.mockResolvedValue({ ...booking, status: BookingStatus.CANCELLED });
      await service.delete('u1', 'b1');
      expect(repo.cancel).toHaveBeenCalledWith('b1');
    });

    it('throws NotFoundException without cancelling when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.delete('u1', 'missing')).rejects.toThrow(NotFoundException);
      expect(repo.cancel).not.toHaveBeenCalled();
    });

    // #850: the other status-mutation path to CANCELLED — reconciles series billability exactly
    // like update() does, so a series member cancelled here isn't silently left billed.
    it('reconciles series billability when a series member is cancelled via delete', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.cancel.mockResolvedValue({ ...booking, seriesId: 's1', status: BookingStatus.CANCELLED });
      await service.delete('u1', 'b1');
      expect(seriesService.syncMemberLeave).toHaveBeenCalledWith('u1', 's1', 'b1');
      expect(seriesService.syncMemberJoin).not.toHaveBeenCalled();
    });

    it('does not attempt reconciliation when the cancelled booking is not a series member', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.cancel.mockResolvedValue({ ...booking, status: BookingStatus.CANCELLED });
      await service.delete('u1', 'b1');
      expect(seriesService.syncMemberLeave).not.toHaveBeenCalled();
    });
  });

  describe('applyPackageTemplate', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [] };

    it('applies a template when booking and template both exist', async () => {
      const tmpl = { id: 'f1', label: 'Ceremony', icon: 'heart', keyMoments: [], defaultGenreSelection: [], slots: [] };
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findPackageTemplates.mockResolvedValue([tmpl]);
      repo.applyPackageTemplate.mockResolvedValue(rawBooking);
      await service.applyPackageTemplate('u1', 'b1', 'f1');
      expect(repo.applyPackageTemplate).toHaveBeenCalledWith('u1', 'b1', tmpl);
    });

    it('triggers evaluate after applying (so build_itinerary auto-completes for template-seeded sets — Story 21)', async () => {
      const tmpl = { id: 'f1', label: 'Ceremony', icon: 'heart', keyMoments: [], defaultGenreSelection: [], slots: [] };
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findPackageTemplates.mockResolvedValue([tmpl]);
      repo.applyPackageTemplate.mockResolvedValue(rawBooking);
      await service.applyPackageTemplate('u1', 'b1', 'f1');
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });

    it('offers the template key moments/genres as a suggestion when the form is on, without forcing them (ADR-0046 / #502)', async () => {
      const tmpl = {
        id: 'f1', label: 'Ceremony', icon: 'heart',
        keyMoments: ['Processional', 'First dance'],
        defaultGenreSelection: ['JAZZ'], slots: [],
      };
      // Form on: the applied booking carries a musicFormConfig.
      const onBooking = { ...rawBooking, musicFormConfig: { id: 'mfc1' } };
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findPackageTemplates.mockResolvedValue([tmpl]);
      repo.applyPackageTemplate.mockResolvedValue(onBooking);

      const result = await service.applyPackageTemplate('u1', 'b1', 'f1');

      expect(result.suggestion).toEqual({
        keyMoments: [
          { label: 'Processional', section: 'Ceremony' },
          { label: 'First dance', section: 'Ceremony' },
        ],
        genres: ['JAZZ'],
      });
      // "Suggest, not force": the config is never written by applying.
      expect(musicFormRepo.upsertMusicFormConfig).not.toHaveBeenCalled();
    });

    it('returns no suggestion when the music form is off', async () => {
      const tmpl = {
        id: 'f1', label: 'Ceremony', icon: 'heart',
        keyMoments: ['Processional'], defaultGenreSelection: ['JAZZ'], slots: [],
      };
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findPackageTemplates.mockResolvedValue([tmpl]);
      repo.applyPackageTemplate.mockResolvedValue(rawBooking); // musicFormConfig: null

      const result = await service.applyPackageTemplate('u1', 'b1', 'f1');

      expect(result.suggestion).toBeNull();
      expect(musicFormRepo.upsertMusicFormConfig).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when template is not found', async () => {
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findPackageTemplates.mockResolvedValue([]);
      await expect(service.applyPackageTemplate('u1', 'b1', 'bad-id')).rejects.toThrow(NotFoundException);
      expect(repo.applyPackageTemplate).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.applyPackageTemplate('u1', 'missing', 'f1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('removePackage', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [] };

    it('removes a package when booking and package both exist', async () => {
      const bookingPackage = { id: 'pkg1', label: 'Ceremony', icon: 'heart', order: 1 };
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findBookingPackage.mockResolvedValue(bookingPackage);
      repo.removePackage.mockResolvedValue(rawBooking);
      await service.removePackage('u1', 'b1', 'pkg1');
      // The package label is threaded so the repo can move its key moments to "Other" (#502).
      expect(repo.removePackage).toHaveBeenCalledWith('b1', 'pkg1', 'Ceremony');
    });

    it('throws NotFoundException when package is not found', async () => {
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findBookingPackage.mockResolvedValue(null);
      await expect(service.removePackage('u1', 'b1', 'pkg1')).rejects.toThrow(NotFoundException);
      expect(repo.removePackage).not.toHaveBeenCalled();
    });
  });

  describe('updatePackage', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [] };

    it('updates a booking-owned package when booking and package both exist', async () => {
      const bookingPackage = { id: 'pkg1', label: 'Ceremony', icon: 'heart', order: 1 };
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findBookingPackage.mockResolvedValue(bookingPackage);
      repo.updatePackage.mockResolvedValue(rawBooking);
      await service.updatePackage('u1', 'b1', 'pkg1', { label: 'Evening', icon: 'music' });
      expect(repo.updatePackage).toHaveBeenCalledWith('b1', 'pkg1', { label: 'Evening', icon: 'music' });
    });

    it('throws NotFoundException when package is not found', async () => {
      repo.findOne.mockResolvedValue(rawBooking);
      repo.findBookingPackage.mockResolvedValue(null);
      await expect(service.updatePackage('u1', 'b1', 'pkg1', { label: 'X' })).rejects.toThrow(NotFoundException);
      expect(repo.updatePackage).not.toHaveBeenCalled();
    });
  });

  describe('applyLineupTemplate', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [] };
    const lineup = { id: 'lt1', label: 'My five-piece', slots: [{ id: 'ls1', role: 'Sax', order: 1 }] };

    it('applies a lineup when booking and lineup both exist, targeting no segments', async () => {
      lineups.findOne.mockResolvedValue(lineup);
      repo.applyLineupTemplate.mockResolvedValue(rawBooking);
      await service.applyLineupTemplate('u1', 'b1', { lineupTemplateId: 'lt1', packageIds: [] });
      expect(lineups.findOne).toHaveBeenCalledWith('u1', 'lt1');
      expect(repo.applyLineupTemplate).toHaveBeenCalledWith(
        'u1',
        'b1',
        { label: 'My five-piece', slots: [{ role: 'Sax', order: 1 }] },
        [],
      );
      expect(repo.findBookingPackage).not.toHaveBeenCalled();
    });

    // #987 journey ①: one band, however many sets. The set reaches the repository whole — the
    // collapse from eight chairs to four is exactly this argument not being split into two calls.
    it('passes the whole segment set through in one call, proving ownership of every one', async () => {
      lineups.findOne.mockResolvedValue(lineup);
      repo.findBookingPackage.mockImplementation((_u: string, _b: string, id: string) =>
        Promise.resolve({ id, label: id, icon: 'music', order: 1 }),
      );
      repo.applyLineupTemplate.mockResolvedValue(rawBooking);
      await service.applyLineupTemplate('u1', 'b1', { lineupTemplateId: 'lt1', packageIds: ['pkg1', 'pkg2'] });
      expect(repo.findBookingPackage).toHaveBeenCalledWith('u1', 'b1', 'pkg1');
      expect(repo.findBookingPackage).toHaveBeenCalledWith('u1', 'b1', 'pkg2');
      expect(repo.applyLineupTemplate).toHaveBeenCalledWith('u1', 'b1', expect.anything(), ['pkg1', 'pkg2']);
    });

    it('throws NotFoundException when the lineup template is not found (never touches a foreign tenant\'s lineup)', async () => {
      lineups.findOne.mockResolvedValue(null);
      await expect(
        service.applyLineupTemplate('u1', 'b1', { lineupTemplateId: 'bad-id', packageIds: [] }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.applyLineupTemplate).not.toHaveBeenCalled();
    });

    // One foreign id in the set fails the whole write — a partially-applied lineup would leave a
    // band linked to some of what the musician asked for and silently not the rest.
    it('throws NotFoundException when any targeted package is not found, writing nothing', async () => {
      lineups.findOne.mockResolvedValue(lineup);
      repo.findBookingPackage.mockImplementation((_u: string, _b: string, id: string) =>
        Promise.resolve(id === 'pkg1' ? { id, label: id, icon: 'music', order: 1 } : null),
      );
      await expect(
        service.applyLineupTemplate('u1', 'b1', { lineupTemplateId: 'lt1', packageIds: ['pkg1', 'foreign'] }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.applyLineupTemplate).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(
        service.applyLineupTemplate('u1', 'missing', { lineupTemplateId: 'lt1', packageIds: [] }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // #987 journey ④ — the drinks set is downgraded to a solo, late.
  describe('setLineupSegments', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [] };

    it('sets the segment set when booking and lineup both exist', async () => {
      repo.findLineup.mockResolvedValue({ id: 'lu1', bookingId: 'b1', label: 'My five-piece' });
      repo.findBookingPackage.mockResolvedValue({ id: 'pkg2', label: 'Reception', icon: 'music', order: 2 });
      repo.setLineupSegments.mockResolvedValue(rawBooking);
      await service.setLineupSegments('u1', 'b1', 'lu1', { packageIds: ['pkg2'] });
      expect(repo.setLineupSegments).toHaveBeenCalledWith('u1', 'b1', 'lu1', ['pkg2']);
    });

    // Emptying the set is a legitimate destination, not a delete: a Lineup that plays nothing yet
    // is a state the musician looks at (ADR-0081 §4, #983 story state 7).
    it('allows a Lineup to be left playing nothing, without deleting it', async () => {
      repo.findLineup.mockResolvedValue({ id: 'lu1', bookingId: 'b1', label: 'My five-piece' });
      repo.setLineupSegments.mockResolvedValue(rawBooking);
      await service.setLineupSegments('u1', 'b1', 'lu1', { packageIds: [] });
      expect(repo.setLineupSegments).toHaveBeenCalledWith('u1', 'b1', 'lu1', []);
      expect(repo.deleteLineup).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for a lineup on another booking, writing nothing', async () => {
      repo.findLineup.mockResolvedValue(null);
      await expect(service.setLineupSegments('u1', 'b1', 'foreign', { packageIds: [] })).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.setLineupSegments).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when a targeted package is not found, writing nothing', async () => {
      repo.findLineup.mockResolvedValue({ id: 'lu1', bookingId: 'b1', label: null });
      repo.findBookingPackage.mockResolvedValue(null);
      await expect(
        service.setLineupSegments('u1', 'b1', 'lu1', { packageIds: ['bad-pkg'] }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.setLineupSegments).not.toHaveBeenCalled();
    });
  });

  describe('setPackageLineup', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [] };

    beforeEach(() => {
      repo.findBookingPackage.mockResolvedValue({ id: 'pkg1', label: 'Drinks', icon: 'music', order: 1 });
      repo.setPackageLineup.mockResolvedValue(rawBooking);
    });

    it('links an existing booking-owned Lineup after proving package and Lineup ownership', async () => {
      repo.findLineup.mockResolvedValue({ id: 'lu2', bookingId: 'b1', label: 'Trio' });

      await service.setPackageLineup('u1', 'b1', 'pkg1', {
        kind: 'booking-lineup',
        lineupId: 'lu2',
      });

      expect(repo.setPackageLineup).toHaveBeenCalledWith('u1', 'b1', 'pkg1', {
        kind: 'booking-lineup',
        lineupId: 'lu2',
      });
      expect(evaluator.onBandRosterChanged).toHaveBeenCalledWith('u1', 'b1');
    });

    it('copies a saved template into the one-package operation', async () => {
      lineups.findOne.mockResolvedValue({
        id: 'lt1',
        label: 'My trio',
        slots: [{ role: 'Keys', order: 1 }, { role: 'Bass', order: 2 }],
      });

      await service.setPackageLineup('u1', 'b1', 'pkg1', {
        kind: 'template',
        lineupTemplateId: 'lt1',
      });

      expect(repo.setPackageLineup).toHaveBeenCalledWith('u1', 'b1', 'pkg1', {
        kind: 'template',
        lineup: { label: 'My trio', slots: [{ role: 'Keys', order: 1 }, { role: 'Bass', order: 2 }] },
      });
    });

    it('forwards “Decide later” and re-evaluates the booking checklist', async () => {
      await service.setPackageLineup('u1', 'b1', 'pkg1', { kind: 'decide-later' });

      expect(repo.setPackageLineup).toHaveBeenCalledWith('u1', 'b1', 'pkg1', { kind: 'decide-later' });
      expect(evaluator.onBandRosterChanged).toHaveBeenCalledWith('u1', 'b1');
    });

    it('does not write when the package is not on this booking', async () => {
      repo.findBookingPackage.mockResolvedValue(null);

      await expect(
        service.setPackageLineup('u1', 'b1', 'foreign', { kind: 'decide-later' }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.setPackageLineup).not.toHaveBeenCalled();
    });

    it('does not write when the chosen booking-owned Lineup is not on this booking', async () => {
      repo.findLineup.mockResolvedValue(null);

      await expect(
        service.setPackageLineup('u1', 'b1', 'pkg1', { kind: 'booking-lineup', lineupId: 'foreign' }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.setPackageLineup).not.toHaveBeenCalled();
    });
  });

  describe('removeLineup', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [] };

    it('removes the lineup when booking and lineup both exist', async () => {
      repo.findLineup.mockResolvedValue({ id: 'lu1', bookingId: 'b1', label: 'My five-piece' });
      repo.deleteLineup.mockResolvedValue(rawBooking);
      await service.removeLineup('u1', 'b1', 'lu1');
      expect(repo.deleteLineup).toHaveBeenCalledWith('b1', 'lu1');
    });

    it('throws NotFoundException for a lineup on another booking, deleting nothing', async () => {
      repo.findLineup.mockResolvedValue(null);
      await expect(service.removeLineup('u1', 'b1', 'foreign')).rejects.toThrow(NotFoundException);
      expect(repo.deleteLineup).not.toHaveBeenCalled();
    });
  });

  describe('addChair', () => {
    const chair = { id: 'ch1', bookingId: 'b1', role: 'Sax', order: 1, lineupId: 'lu1', memberId: null };

    it('adds a chair when the booking exists, starting a fresh Lineup', async () => {
      repo.addChair.mockResolvedValue(chair);
      const dto = { role: 'Sax' };
      const result = await service.addChair('u1', 'b1', dto);
      expect(repo.addChair).toHaveBeenCalledWith('u1', 'b1', dto);
      expect(repo.findLineup).not.toHaveBeenCalled();
      expect(result).toBe(chair);
    });

    // ADR-0081 §1: a chair names its Lineup, so that Lineup's ownership is what must be proven.
    it('proves lineup ownership before seating a chair in it', async () => {
      repo.findLineup.mockResolvedValue({ id: 'lu1', bookingId: 'b1', label: null });
      repo.addChair.mockResolvedValue(chair);
      await service.addChair('u1', 'b1', { role: 'Sax', lineupId: 'lu1' });
      expect(repo.findLineup).toHaveBeenCalledWith('u1', 'b1', 'lu1');
    });

    it('throws NotFoundException when the targeted lineup is not found', async () => {
      repo.findLineup.mockResolvedValue(null);
      await expect(
        service.addChair('u1', 'b1', { role: 'Sax', lineupId: 'foreign' }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.addChair).not.toHaveBeenCalled();
    });

    it('throws NotFoundException without adding when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.addChair('u1', 'missing', { role: 'Sax' })).rejects.toThrow(NotFoundException);
      expect(repo.addChair).not.toHaveBeenCalled();
    });
  });

  describe('updateChair', () => {
    const chair = { id: 'ch1', bookingId: 'b1', role: 'Sax', order: 1, lineupId: 'lu1', memberId: null };

    it('updates a chair when booking and chair both exist', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.updateChair.mockResolvedValue({ ...chair, role: 'Trumpet' });
      const result = await service.updateChair('u1', 'b1', 'ch1', { role: 'Trumpet' });
      expect(repo.findChair).toHaveBeenCalledWith('u1', 'b1', 'ch1');
      expect(repo.updateChair).toHaveBeenCalledWith('ch1', { role: 'Trumpet' }, 'lu1');
      expect(result).toEqual({ ...chair, role: 'Trumpet' });
    });

    it('throws NotFoundException when the chair is not found', async () => {
      repo.findChair.mockResolvedValue(null);
      await expect(service.updateChair('u1', 'b1', 'bad-id', { role: 'Trumpet' })).rejects.toThrow(NotFoundException);
      expect(repo.updateChair).not.toHaveBeenCalled();
    });

    it('proves ownership of a re-parent target Lineup before updating (ADR-0081 §1: only an instance can be pointed at)', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.findLineup.mockResolvedValue(null);
      await expect(
        service.updateChair('u1', 'b1', 'ch1', { lineupId: 'bad-lu' }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.findLineup).toHaveBeenCalledWith('u1', 'b1', 'bad-lu');
      expect(repo.updateChair).not.toHaveBeenCalled();
    });
  });

  describe('deleteChair', () => {
    const chair = { id: 'ch1', bookingId: 'b1', role: 'Sax', order: 1, lineupId: 'lu1', memberId: null };

    it('deletes a chair when booking and chair both exist, garbage-collecting via the chair\'s lineupId', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.deleteChair.mockResolvedValue(chair);
      await service.deleteChair('u1', 'b1', 'ch1');
      expect(repo.deleteChair).toHaveBeenCalledWith('ch1', 'lu1');
    });

    it('throws NotFoundException when the chair is not found', async () => {
      repo.findChair.mockResolvedValue(null);
      await expect(service.deleteChair('u1', 'b1', 'bad-id')).rejects.toThrow(NotFoundException);
      expect(repo.deleteChair).not.toHaveBeenCalled();
    });
  });

  describe('assignChair (ADR-0072 §2, #885)', () => {
    const chair = { id: 'ch1', bookingId: 'b1', role: 'Sax', order: 1, lineupId: 'lu1', memberId: null };

    it('reuses the contact\'s existing member row on this booking rather than creating a second one', async () => {
      repo.findChair.mockResolvedValue(chair);
      const existing = { id: 'm1', contactId: 'c1', isSelf: false };
      repo.findActiveMemberByContact.mockResolvedValue(existing);
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: 'm1' });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: 'c1' });

      expect(contacts.findOne).toHaveBeenCalledWith('u1', 'c1');
      expect(repo.findActiveMemberByContact).toHaveBeenCalledWith('u1', 'b1', 'c1');
      expect(repo.createMember).not.toHaveBeenCalled();
      expect(repo.setChairMember).toHaveBeenCalledWith('ch1', 'm1');
    });

    // ═══ #987 AC 8 / ADR-0072 §2 — journey ②'s discriminator ═══
    // A player holding a part in the ceremony solo AND the reception seven-piece is still ONE row:
    // one link, one fee, one confirmation. The member lookup is booking-scoped, never Lineup-scoped,
    // so seating them in a second Lineup must reuse the row rather than fork their answer.
    it('reuses the one member row when the same person is seated in a second Lineup', async () => {
      const existing = { id: 'm1', contactId: 'c1', isSelf: false };
      repo.findActiveMemberByContact.mockResolvedValue(existing);

      // Ceremony solo.
      repo.findChair.mockResolvedValue({ id: 'chCeremony', bookingId: 'b1', role: 'Piano', order: 1, lineupId: 'solo', memberId: null });
      repo.setChairMember.mockResolvedValue({ id: 'chCeremony', memberId: 'm1' });
      await service.assignChair('u1', 'b1', 'chCeremony', { contactId: 'c1' });

      // Reception seven-piece — a different Lineup entirely.
      repo.findChair.mockResolvedValue({ id: 'chReception', bookingId: 'b1', role: 'Keys', order: 3, lineupId: 'sevenPiece', memberId: null });
      repo.setChairMember.mockResolvedValue({ id: 'chReception', memberId: 'm1' });
      await service.assignChair('u1', 'b1', 'chReception', { contactId: 'c1' });

      expect(repo.createMember).not.toHaveBeenCalled();
      expect(repo.findActiveMemberByContact).toHaveBeenNthCalledWith(1, 'u1', 'b1', 'c1');
      expect(repo.findActiveMemberByContact).toHaveBeenNthCalledWith(2, 'u1', 'b1', 'c1');
      // Both chairs point at the same person.
      expect(repo.setChairMember).toHaveBeenNthCalledWith(1, 'chCeremony', 'm1');
      expect(repo.setChairMember).toHaveBeenNthCalledWith(2, 'chReception', 'm1');
    });

    it('creates a member row on first assignment of a contact to this booking', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.findActiveMemberByContact.mockResolvedValue(null);
      repo.createMember.mockResolvedValue({ id: 'm2', contactId: 'c2', isSelf: false });
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: 'm2' });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: 'c2' });

      expect(repo.createMember).toHaveBeenCalledWith('u1', 'b1', 'c2');
      expect(repo.setChairMember).toHaveBeenCalledWith('ch1', 'm2');
    });

    it('vacates the chair when contactId is null, without touching the member row', async () => {
      repo.findChair.mockResolvedValue({ ...chair, memberId: 'm1' });
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: null });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: null });

      expect(contacts.findOne).not.toHaveBeenCalled();
      expect(repo.findActiveMemberByContact).not.toHaveBeenCalled();
      expect(repo.setChairMember).toHaveBeenCalledWith('ch1', null);
    });

    it('throws NotFoundException when the chair is not found', async () => {
      repo.findChair.mockResolvedValue(null);
      await expect(service.assignChair('u1', 'b1', 'bad-id', { contactId: 'c1' })).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.setChairMember).not.toHaveBeenCalled();
    });

    it('proves contact ownership before assigning', async () => {
      repo.findChair.mockResolvedValue(chair);
      contacts.findOne.mockRejectedValue(new NotFoundException('Contact not found'));
      await expect(service.assignChair('u1', 'b1', 'ch1', { contactId: 'foreign' })).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.setChairMember).not.toHaveBeenCalled();
    });

    // ═══ #1036, ADR-0083 — isSelf derived server-side from the assigned contact's isAccountOwner ═══
    it('sets isSelf on a freshly-created member row when the assigned contact is the account owner', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.findActiveMemberByContact.mockResolvedValue(null);
      repo.createMember.mockResolvedValue({ id: 'm3', contactId: 'c3', isSelf: false, status: 'ADDED' });
      repo.updateMember.mockResolvedValue({ id: 'm3', contactId: 'c3', isSelf: true, status: 'CONFIRMED' });
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: 'm3' });
      contacts.findOne.mockResolvedValue({ id: 'c3', isAccountOwner: true });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: 'c3' });

      expect(repo.updateMember).toHaveBeenCalledWith('m3', expect.objectContaining({ isSelf: true }));
      expect(repo.setChairMember).toHaveBeenCalledWith('ch1', 'm3');
    });

    // ═══ #1055, ADR-0084 §7 — nobody invites themselves: your own row is CONFIRMED straight away ═══
    // Same write as `isSelf` (one request, no second PATCH). No invitedAt, and no respondedAt — the
    // organiser did not "answer" anything.
    it('confirms a freshly-created account-owner member row in the same update that sets isSelf', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.findActiveMemberByContact.mockResolvedValue(null);
      repo.createMember.mockResolvedValue({ id: 'm3', contactId: 'c3', isSelf: false, status: 'ADDED' });
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: 'm3' });
      contacts.findOne.mockResolvedValue({ id: 'c3', isAccountOwner: true });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: 'c3' });

      expect(repo.updateMember).toHaveBeenCalledTimes(1);
      expect(repo.updateMember).toHaveBeenCalledWith('m3', { isSelf: true, status: 'CONFIRMED' });
    });

    it('confirms an existing ADDED self row that predates the rule', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.findActiveMemberByContact.mockResolvedValue({ id: 'm1', contactId: 'c1', isSelf: true, status: 'ADDED' });
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: 'm1' });
      contacts.findOne.mockResolvedValue({ id: 'c1', isAccountOwner: true });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: 'c1' });

      expect(repo.updateMember).toHaveBeenCalledWith('m1', { status: 'CONFIRMED' });
    });

    it('never confirms a non-owner contact', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.findActiveMemberByContact.mockResolvedValue(null);
      repo.createMember.mockResolvedValue({ id: 'm2', contactId: 'c2', isSelf: false, status: 'ADDED' });
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: 'm2' });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: 'c2' });

      expect(repo.updateMember).not.toHaveBeenCalled();
    });

    it('does not call updateMember when the existing member row already matches the account-owner flag', async () => {
      repo.findChair.mockResolvedValue(chair);
      repo.findActiveMemberByContact.mockResolvedValue({ id: 'm1', contactId: 'c1', isSelf: true });
      repo.setChairMember.mockResolvedValue({ ...chair, memberId: 'm1' });
      contacts.findOne.mockResolvedValue({ id: 'c1', isAccountOwner: true });

      await service.assignChair('u1', 'b1', 'ch1', { contactId: 'c1' });

      expect(repo.updateMember).not.toHaveBeenCalled();
      expect(repo.setChairMember).toHaveBeenCalledWith('ch1', 'm1');
    });
  });

  describe('updateBandMember (ADR-0072 §5, #885)', () => {
    const member = { id: 'm1', bookingId: 'b1', contactId: 'c1', status: 'ADDED', invitedAt: null, respondedAt: null };

    it('updates status, sessionFee, and isSelf', async () => {
      repo.findMember.mockResolvedValue(member);
      repo.updateMember.mockResolvedValue({ ...member, sessionFee: 150, isSelf: true });

      await service.updateBandMember('u1', 'b1', 'm1', { sessionFee: 150, isSelf: true });

      expect(repo.updateMember).toHaveBeenCalledWith('m1', { sessionFee: 150, isSelf: true });
    });

    // ADDED -> CONFIRMED is legal — confirming on someone's behalf must not fabricate an INVITED
    // that never happened (ADR-0072 §5's decisive acceptance criterion).
    it('allows ADDED -> CONFIRMED directly, stamping respondedAt but not invitedAt', async () => {
      repo.findMember.mockResolvedValue(member);
      repo.updateMember.mockResolvedValue({ ...member, status: 'CONFIRMED' });

      await service.updateBandMember('u1', 'b1', 'm1', { status: 'CONFIRMED' });

      const data = repo.updateMemberAndMaybeClearChairs.mock.calls[0][3];
      expect(data.status).toBe('CONFIRMED');
      expect(data.respondedAt).toBeInstanceOf(Date);
      expect(data.invitedAt).toBeUndefined();
      expect(repo.updateMemberAndMaybeClearChairs.mock.calls[0][4]).toBe(false);
    });

    it('stamps invitedAt and re-evaluates after the status transitions to INVITED', async () => {
      const events: string[] = [];
      // Reversing CONFIRMED to INVITED must re-open the sticky confirmation row.
      repo.findMember.mockResolvedValue({ ...member, status: 'CONFIRMED' });
      repo.updateMemberAndMaybeClearChairs.mockImplementation(async () => {
        events.push('update');
        return { ...member, status: 'INVITED' };
      });
      evaluator.onBandRosterChanged.mockImplementation(async () => {
        events.push('reevaluate');
      });

      await service.updateBandMember('u1', 'b1', 'm1', { status: 'INVITED' });

      const data = repo.updateMemberAndMaybeClearChairs.mock.calls[0][3];
      expect(data.invitedAt).toBeInstanceOf(Date);
      expect(data.respondedAt).toBeUndefined();
      expect(repo.updateMemberAndMaybeClearChairs.mock.calls[0][4]).toBe(false);
      expect(events).toEqual(['update', 'reevaluate']);
      expect(evaluator.onBandRosterChanged).toHaveBeenCalledWith('u1', 'b1', 'm1');
    });

    it('stamps respondedAt when the status transitions to DECLINED', async () => {
      repo.findMember.mockResolvedValue(member);
      repo.updateMemberAndMaybeClearChairs.mockResolvedValue({ ...member, status: 'DECLINED' });

      await service.updateBandMember('u1', 'b1', 'm1', { status: 'DECLINED' });

      const data = repo.updateMemberAndMaybeClearChairs.mock.calls[0][3];
      expect(data.respondedAt).toBeInstanceOf(Date);
      expect(repo.updateMemberAndMaybeClearChairs).toHaveBeenCalledWith(
        'u1', 'b1', 'm1', expect.objectContaining({ status: 'DECLINED' }), true,
      );
      expect(repo.updateMember).not.toHaveBeenCalled();
      expect(evaluator.onBandRosterChanged).toHaveBeenCalledWith('u1', 'b1', 'm1');
      expect(evaluator.onBookingChanged).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the member is not found', async () => {
      repo.findMember.mockResolvedValue(null);
      await expect(service.updateBandMember('u1', 'b1', 'bad-id', { status: 'CONFIRMED' })).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.updateMember).not.toHaveBeenCalled();
    });
  });

  describe('removeBandMember (soft removal, ADR-0072 §5, #885)', () => {
    const member = { id: 'm1', bookingId: 'b1', contactId: 'c1', status: 'CONFIRMED' };

    it('removes the member when booking and member both exist', async () => {
      repo.findMember.mockResolvedValue(member);
      repo.removeMember.mockResolvedValue(undefined);
      await service.removeBandMember('u1', 'b1', 'm1');
      expect(repo.removeMember).toHaveBeenCalledWith('m1');
    });

    it('throws NotFoundException when the member is not found', async () => {
      repo.findMember.mockResolvedValue(null);
      await expect(service.removeBandMember('u1', 'b1', 'bad-id')).rejects.toThrow(NotFoundException);
      expect(repo.removeMember).not.toHaveBeenCalled();
    });
  });

  describe('mapBooking band block (ADR-0072/0073 §6, re-pointed by ADR-0081)', () => {
    // Parity fixture (ADR-0081 §2's "same rendered output" requirement): the same three
    // scenarios #884 originally covered per-packageId — an earliest-of-two-sets segment, the
    // package-less/whole-day segment, and a segment with no timed set — now expressed as each
    // chair's Lineup carrying that segment as its one `packages` link (or none, for whole-day).
    it("derives each chair's call time from its Lineup's segments' earliest set start time", async () => {
      const raw = {
        ...booking,
        musicFormConfig: null,
        musicFormResponse: null,
        packages: [
          { id: 'pkg1', label: 'Wedding Ceremony', icon: 'music', order: 1 },
          { id: 'pkg-no-sets', label: 'Evening Party', icon: 'music', order: 2 },
        ],
        sets: [
          { id: 's1', packageId: 'pkg1', startTime: '18:00', order: 1 },
          { id: 's2', packageId: 'pkg1', startTime: '9:30', order: 2 },
          { id: 's3', packageId: null, startTime: '17:00', order: 3 },
        ],
        lineups: [
          { id: 'lu1', label: null, bookingId: 'b1', packages: [{ packageId: 'pkg1' }] },
          { id: 'lu2', label: null, bookingId: 'b1', packages: [] },
          { id: 'lu3', label: null, bookingId: 'b1', packages: [{ packageId: 'pkg-no-sets' }] },
        ],
        bandChairs: [
          { id: 'ch1', bookingId: 'b1', role: 'Sax', order: 1, lineupId: 'lu1', memberId: null },
          { id: 'ch2', bookingId: 'b1', role: 'Drums', order: 2, lineupId: 'lu2', memberId: null },
          { id: 'ch3', bookingId: 'b1', role: 'Vocals', order: 3, lineupId: 'lu3', memberId: null },
        ],
      };
      repo.findOne.mockResolvedValue(raw);
      const result = await service.findOne('u1', 'b1');
      // Earliest of 18:00/9:30 is 9:30 — a lexical string comparison would have picked 18:00.
      expect(result.band.chairs.find((c) => c.id === 'ch1')?.callTimes).toEqual([
        { segmentId: 'pkg1', segmentLabel: 'Wedding Ceremony', startTime: '9:30' },
      ]);
      // Package-less Lineup (no segment links) reads the package-less (packageId: null) segment,
      // which has no Package row to name it.
      expect(result.band.chairs.find((c) => c.id === 'ch2')?.callTimes).toEqual([
        { segmentId: null, segmentLabel: null, startTime: '17:00' },
      ]);
      // A segment with no timed set (indeed no sets at all) contributes no entry — absent, not zero.
      expect(result.band.chairs.find((c) => c.id === 'ch3')?.callTimes).toEqual([]);
      // The Lineup summaries themselves carry their derived packageIds.
      expect(result.band.lineups).toEqual([
        { id: 'lu1', label: null, bookingId: 'b1', packageIds: ['pkg1'] },
        { id: 'lu2', label: null, bookingId: 'b1', packageIds: [] },
        { id: 'lu3', label: null, bookingId: 'b1', packageIds: ['pkg-no-sets'] },
      ]);
    });

    // ═══ #987 AC 5 — call times derive across the union of a Lineup's segments ═══
    // A part plays every segment its band plays, so it is called to every one of them. #983's
    // design shows all of them ("18:00 Drinks Reception", "20:30 Evening Party"): collapsing them
    // to the earliest hid from the reader that the band is called twice.
    it('gives a band playing two segments a call time for each, in the booking\'s package order', async () => {
      const raw = {
        ...booking,
        musicFormConfig: null,
        musicFormResponse: null,
        packages: [
          { id: 'drinks', label: 'Drinks Reception', icon: 'music', order: 1 },
          { id: 'reception', label: 'Evening Party', icon: 'music', order: 2 },
        ],
        sets: [
          { id: 's1', packageId: 'reception', startTime: '20:30', order: 2 },
          { id: 's2', packageId: 'drinks', startTime: '18:00', order: 1 },
        ],
        lineups: [
          {
            id: 'fourPiece',
            label: 'My four-piece',
            bookingId: 'b1',
            // Link order is reception-then-drinks precisely so that link order cannot be what
            // makes the package-order assertion below pass.
            packages: [{ packageId: 'reception' }, { packageId: 'drinks' }],
          },
        ],
        bandChairs: [
          { id: 'ch1', bookingId: 'b1', role: 'Bass', order: 1, lineupId: 'fourPiece', memberId: 'm1' },
          { id: 'ch2', bookingId: 'b1', role: 'Keys', order: 2, lineupId: 'fourPiece', memberId: 'm2' },
        ],
      };
      repo.findOne.mockResolvedValue(raw);
      const result = await service.findOne('u1', 'b1');
      const expected = [
        { segmentId: 'drinks', segmentLabel: 'Drinks Reception', startTime: '18:00' },
        { segmentId: 'reception', segmentLabel: 'Evening Party', startTime: '20:30' },
      ];
      expect(result.band.chairs.map((c) => c.callTimes)).toEqual([expected, expected]);
      expect(result.band.lineups[0].packageIds).toEqual(['reception', 'drinks']);
    });

    // A segment the band plays but which carries no timed set drops out of the list rather than
    // appearing with a placeholder — the band is still called to the one segment that has a time.
    it('omits a played segment that has no timed set', async () => {
      const raw = {
        ...booking,
        musicFormConfig: null,
        musicFormResponse: null,
        packages: [
          { id: 'drinks', label: 'Drinks Reception', icon: 'music', order: 1 },
          { id: 'evening', label: 'Evening Party', icon: 'music', order: 2 },
        ],
        sets: [{ id: 's1', packageId: 'drinks', startTime: '18:00', order: 1 }],
        lineups: [
          {
            id: 'lu1',
            label: 'My four-piece',
            bookingId: 'b1',
            packages: [{ packageId: 'drinks' }, { packageId: 'evening' }],
          },
        ],
        bandChairs: [{ id: 'ch1', bookingId: 'b1', role: 'Bass', order: 1, lineupId: 'lu1', memberId: null }],
      };
      repo.findOne.mockResolvedValue(raw);
      const result = await service.findOne('u1', 'b1');
      expect(result.band.chairs[0].callTimes).toEqual([
        { segmentId: 'drinks', segmentLabel: 'Drinks Reception', startTime: '18:00' },
      ]);
      // The band still PLAYS both — the untimed segment drops out of the call times only. These
      // are two derivations off the same links and must not be confused: a segment with no time
      // yet is not a segment the band has stopped playing.
      expect(result.band.lineups[0].packageIds).toEqual(['drinks', 'evening']);
    });

    it('is an empty array when the booking has no chairs or lineups', async () => {
      const raw = { ...booking, musicFormConfig: null, musicFormResponse: null, packages: [], sets: [], lineups: [], bandChairs: [] };
      repo.findOne.mockResolvedValue(raw);
      const result = await service.findOne('u1', 'b1');
      expect(result.band).toEqual({ lineups: [], chairs: [], members: [] });
    });

    it('passes bandMembers straight through — removed rows are already excluded by the query', async () => {
      const member = { id: 'm1', bookingId: 'b1', contactId: 'c1', status: 'CONFIRMED' };
      const raw = {
        ...booking,
        musicFormConfig: null,
        musicFormResponse: null,
        packages: [],
        sets: [],
        lineups: [],
        bandChairs: [],
        bandMembers: [member],
      };
      repo.findOne.mockResolvedValue(raw);
      const result = await service.findOne('u1', 'b1');
      expect(result.band.members).toEqual([member]);
    });
  });

  describe('addSet', () => {
    it('adds a set when the booking exists', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.addSet.mockResolvedValue(set);
      const dto = { order: 1, duration: 60 };
      const result = await service.addSet('u1', 'b1', dto);
      expect(repo.addSet).toHaveBeenCalledWith('u1', 'b1', dto);
      expect(result).toBe(set);
    });

    it('throws NotFoundException without adding when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.addSet('u1', 'missing', { order: 1, duration: 60 })).rejects.toThrow(NotFoundException);
      expect(repo.addSet).not.toHaveBeenCalled();
    });

    it('triggers evaluate after adding (so build_itinerary can auto-complete — Story 21)', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.addSet.mockResolvedValue(set);
      await service.addSet('u1', 'b1', { order: 1, duration: 60 });
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });
  });

  describe('updateSet', () => {
    it('updates the set when booking and set both exist', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(set);
      const updated = { ...set, duration: 90 };
      repo.updateSet.mockResolvedValue(updated);
      const result = await service.updateSet('u1', 'b1', 's1', { duration: 90 });
      expect(repo.updateSet).toHaveBeenCalledWith('s1', { duration: 90 });
      expect(result).toBe(updated);
    });

    it('throws NotFoundException when the booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.updateSet('u1', 'missing', 's1', {})).rejects.toThrow(NotFoundException);
      expect(repo.updateSet).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the set is not found on the booking', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(null);
      await expect(service.updateSet('u1', 'b1', 'missing', {})).rejects.toThrow(NotFoundException);
      expect(repo.updateSet).not.toHaveBeenCalled();
    });

    it('scopes set lookup to the correct booking and user', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(set);
      repo.updateSet.mockResolvedValue(set);
      await service.updateSet('u1', 'b1', 's1', {});
      expect(repo.findSet).toHaveBeenCalledWith('u1', 'b1', 's1');
    });

    // Re-parenting (#521): moving a set between packages persists packageId as a set-row change.
    it('re-parents the set to a package on the same booking', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(set);
      repo.findBookingPackage.mockResolvedValue({ id: 'pkg1', bookingId: 'b1' });
      const moved = { ...set, packageId: 'pkg1' };
      repo.updateSet.mockResolvedValue(moved);
      const result = await service.updateSet('u1', 'b1', 's1', { packageId: 'pkg1' });
      expect(repo.findBookingPackage).toHaveBeenCalledWith('u1', 'b1', 'pkg1');
      expect(repo.updateSet).toHaveBeenCalledWith('s1', { packageId: 'pkg1' });
      expect(result).toBe(moved);
    });

    it('ungroups the set when packageId is null — no package lookup needed', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(set);
      repo.updateSet.mockResolvedValue({ ...set, packageId: null });
      await service.updateSet('u1', 'b1', 's1', { packageId: null });
      expect(repo.findBookingPackage).not.toHaveBeenCalled();
      expect(repo.updateSet).toHaveBeenCalledWith('s1', { packageId: null });
    });

    it('rejects re-parenting to a package that is not on this booking', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(set);
      repo.findBookingPackage.mockResolvedValue(null);
      await expect(service.updateSet('u1', 'b1', 's1', { packageId: 'other-booking-pkg' })).rejects.toThrow(NotFoundException);
      expect(repo.updateSet).not.toHaveBeenCalled();
    });
  });

  describe('deleteSet', () => {
    it('deletes the set when booking and set both exist', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(set);
      repo.deleteSet.mockResolvedValue(set);
      await service.deleteSet('u1', 'b1', 's1');
      expect(repo.deleteSet).toHaveBeenCalledWith('s1');
    });

    it('throws NotFoundException when the booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.deleteSet('u1', 'missing', 's1')).rejects.toThrow(NotFoundException);
      expect(repo.deleteSet).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the set is not found on the booking', async () => {
      repo.findOne.mockResolvedValue(booking);
      repo.findSet.mockResolvedValue(null);
      await expect(service.deleteSet('u1', 'b1', 'missing')).rejects.toThrow(NotFoundException);
      expect(repo.deleteSet).not.toHaveBeenCalled();
    });
  });

  describe('getMusicFormConfig', () => {
    it('returns config when booking and config exist', async () => {
      const config = { id: 'mfc1', bookingId: 'b1' };
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: { id: 'mfc1' }, musicFormResponse: null });
      musicFormRepo.findMusicFormConfig.mockResolvedValue(config);
      const result = await service.getMusicFormConfig('u1', 'b1');
      expect(musicFormRepo.findMusicFormConfig).toHaveBeenCalledWith('b1');
      expect(result).toBe(config);
    });

    it('throws NotFoundException when config does not exist', async () => {
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: null, musicFormResponse: null });
      musicFormRepo.findMusicFormConfig.mockResolvedValue(null);
      await expect(service.getMusicFormConfig('u1', 'b1')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.getMusicFormConfig('u1', 'missing')).rejects.toThrow(NotFoundException);
      expect(musicFormRepo.findMusicFormConfig).not.toHaveBeenCalled();
    });
  });

  describe('upsertMusicFormConfig', () => {
    const dto = { keyMoments: [{ label: 'Processional', section: 'Ceremony' }], enabledGenres: ['CONTEMPORARY'] };

    it('upserts config when booking exists', async () => {
      const config = { id: 'mfc1', bookingId: 'b1', ...dto };
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: null, musicFormResponse: null });
      musicFormRepo.upsertMusicFormConfig.mockResolvedValue(config);
      const result = await service.upsertMusicFormConfig('u1', 'b1', dto);
      expect(musicFormRepo.upsertMusicFormConfig).toHaveBeenCalledWith('u1', 'b1', dto);
      expect(result).toBe(config);
    });

    it('throws NotFoundException when booking is not found', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.upsertMusicFormConfig('u1', 'missing', dto)).rejects.toThrow(NotFoundException);
      expect(musicFormRepo.upsertMusicFormConfig).not.toHaveBeenCalled();
    });
  });

  describe('publishMusicFormConfig / unpublishMusicFormConfig (#533/#630)', () => {
    const dto = { keyMoments: [], enabledGenres: ['CONTEMPORARY'] };

    it('publishes (save + publish) and re-evaluates the checklist', async () => {
      repo.findForOwnership.mockResolvedValue({ id: 'b1' });
      const config = { id: 'mfc1', bookingId: 'b1', publishedAt: new Date(), ...dto };
      musicFormRepo.publishMusicFormConfig.mockResolvedValue(config);
      const result = await service.publishMusicFormConfig('u1', 'b1', dto);
      expect(musicFormRepo.publishMusicFormConfig).toHaveBeenCalledWith('u1', 'b1', dto);
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
      expect(result).toBe(config);
    });

    it('un-publishes, un-sticks the set_up_and_publish step, then re-evaluates', async () => {
      repo.findForOwnership.mockResolvedValue({ id: 'b1' });
      const config = { id: 'mfc1', bookingId: 'b1', publishedAt: null };
      musicFormRepo.unpublishMusicFormConfig.mockResolvedValue(config);
      const result = await service.unpublishMusicFormConfig('u1', 'b1');
      expect(musicFormRepo.unpublishMusicFormConfig).toHaveBeenCalledWith('b1');
      // The step is sticky once COMPLETE — it must be explicitly reset before the re-evaluate, or
      // evaluate() would keep it COMPLETE and the form would read "still published" on the checklist.
      expect(checklistRepo.resetItemByKey).toHaveBeenCalledWith('b1', 'set_up_and_publish');
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
      expect(result).toBe(config);
    });
  });

  describe('getChecklist', () => {
    const now = new Date('2026-05-27T12:00:00Z');
    const checklistItems = [
      {
        id: 'ci1', userId: 'u1', bookingId: 'b1', createdAt: now, updatedAt: now,
        key: 'send_quote', label: 'Send quote', completedBy: 'USER', state: 'PENDING',
        order: 1, dependsOn: [], autoCompleteRule: null, requiredForStatus: null,
        completedAt: null, dueDate: null, dueDateRule: null,
      },
      {
        id: 'ci2', userId: 'u1', bookingId: 'b1', createdAt: now, updatedAt: now,
        key: 'send_contract', label: 'Send contract & deposit email', completedBy: 'USER', state: 'BLOCKED',
        order: 4, dependsOn: ['create_contract'], autoCompleteRule: null, requiredForStatus: 'CONFIRMED',
        completedAt: null, dueDate: new Date('2026-06-01'), dueDateRule: null,
      },
    ];

    it('returns checklist items with ISO date strings', async () => {
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: null, musicFormResponse: null, contracts: [] });
      repo.findChecklistItems.mockResolvedValue(checklistItems);
      const result = await service.getChecklist('u1', 'b1');
      expect(repo.findChecklistItems).toHaveBeenCalledWith('u1', 'b1');
      expect(result[0].createdAt).toBe(now.toISOString());
      expect(result[1].dueDate).toBe(new Date('2026-06-01').toISOString());
      expect(result[0].dueDate).toBeNull();
    });

    it('marks band goals in the response for feature-aware checklist actions', async () => {
      const bandGoals = [
        { ...checklistItems[0], key: BAND_CHECKLIST_GOAL_KEY },
        { ...checklistItems[0], key: BAND_BRIEFED_GOAL_KEY },
      ];
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: null, musicFormResponse: null, contracts: [] });
      repo.findChecklistItems.mockResolvedValue(bandGoals);

      const result = await service.getChecklist('u1', 'b1');

      expect(result.map((goal) => goal.isBandGoal)).toEqual([true, true]);
    });

    it('throws NotFoundException when booking does not exist', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.getChecklist('u1', 'missing')).rejects.toThrow(NotFoundException);
      expect(repo.findChecklistItems).not.toHaveBeenCalled();
    });

    it('derives a shortcut on each step of a multi-step goal (ADR-0057 / #611)', async () => {
      // A multi-step goal carries no goal-level rule — its action lives on the active step,
      // so the active step must route exactly like an atomic item. Assert the steps' derived
      // shortcuts (create → create_contract, send → send_email; AWAITED signed → mark).
      const contractGoal = {
        id: 'cg1', userId: 'u1', bookingId: 'b1', createdAt: now, updatedAt: now,
        key: 'get_contract_signed', label: 'Get the contract signed', completedBy: 'USER',
        state: 'PENDING', order: 2, dependsOn: [], autoCompleteRule: null,
        requiredForStatus: 'CONFIRMED', completedAt: null, dueDate: null, dueDateRule: null,
        steps: [
          {
            id: 's1', key: 'create_contract', label: 'Draft the contract', order: 1,
            kind: 'MILESTONE', completeMode: 'ACTION', state: 'COMPLETE', completedBy: 'USER',
            completedAt: now,
            autoCompleteRule: { type: 'bookingField', field: 'activeContract', operator: 'notNull' },
          },
          {
            id: 's2', key: 'send_contract', label: 'Send it to the client', order: 2,
            kind: 'MILESTONE', completeMode: 'ACTION', state: 'PENDING', completedBy: 'USER',
            completedAt: null,
            autoCompleteRule: { type: 'communicationSent', templateTypes: ['contract_cover', 'contract_and_deposit_cover'] },
          },
          {
            id: 's3', key: 'contract_signed', label: 'Client signs the contract', order: 3,
            kind: 'MILESTONE', completeMode: 'AWAITED', state: 'PENDING', completedBy: 'CUSTOMER',
            completedAt: null, autoCompleteRule: { type: 'contractSigned' },
          },
        ],
      };
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: null, musicFormResponse: null, contracts: [] });
      repo.findChecklistItems.mockResolvedValue([contractGoal]);

      const result = await service.getChecklist('u1', 'b1');
      const steps = result[0].steps!;
      expect(steps[0].shortcutType).toBe('create_contract');
      expect(steps[1].shortcutType).toBe('send_email');
      expect(steps[1].shortcutTemplateType).toBe('contract_cover');
      expect(steps[2].shortcutType).toBe('mark_contract_signed');
      // The goal itself rolls up — no goal-level shortcut.
      expect(result[0].shortcutType).toBeUndefined();
    });

    it('uses the current deposit invoice status rather than the checklist send-step state (#1000)', async () => {
      const contractGoal = {
        id: 'cg1', userId: 'u1', bookingId: 'b1', createdAt: now, updatedAt: now,
        key: 'get_deposit_paid', label: 'Get the deposit paid', completedBy: 'USER',
        state: 'PENDING', order: 1, dependsOn: [], autoCompleteRule: null,
        requiredForStatus: 'CONFIRMED', completedAt: null, dueDate: null, dueDateRule: null,
        steps: [
          {
            id: 'deposit-send', key: 'send_deposit_invoice', label: 'Send deposit invoice',
            order: 1, kind: 'MILESTONE', completeMode: 'ACTION', state: 'PENDING',
            completedBy: 'USER', completedAt: null,
            autoCompleteRule: { type: 'communicationSent', templateTypes: ['deposit_invoice_cover'] },
          },
        ],
      };
      const contractGoalWithSend = {
        ...contractGoal,
        key: 'get_contract_signed',
        steps: [
          {
            id: 'contract-send', key: 'send_contract', label: 'Send contract',
            order: 1, kind: 'MILESTONE', completeMode: 'ACTION', state: 'PENDING',
            completedBy: 'USER', completedAt: null,
            autoCompleteRule: {
              type: 'communicationSent',
              templateTypes: ['contract_cover', 'contract_and_deposit_cover'],
            },
          },
        ],
      };
      repo.findOne.mockResolvedValue({ ...booking, musicFormConfig: null, musicFormResponse: null, contracts: [] });
      repo.findChecklistItems.mockResolvedValue([contractGoal, contractGoalWithSend]);
      repo.findDepositInvoiceStatuses.mockResolvedValue([{ status: 'SENT' }]);

      const result = await service.getChecklist('u1', 'b1');

      expect(repo.findDepositInvoiceStatuses).toHaveBeenCalledWith('u1', 'b1');
      expect(result[1].steps?.[0].shortcutTemplateType).toBe('contract_cover');
    });
  });

  describe('createContract', () => {
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, contracts: [] };
    const now = new Date('2026-05-27T12:00:00Z');

    const contractTemplate = {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'This agreement is between ' },
              { type: 'variable', attrs: { name: 'customerName' } },
              { type: 'text', text: ' and ' },
              { type: 'variable', attrs: { name: 'musicianName' } },
              { type: 'text', text: '.' },
            ],
          },
        ],
      },
    };

    const mockContract = {
      id: 'c1',
      userId: 'u1',
      bookingId: 'b1',
      status: 'DRAFT',
      content: {},
      createdAt: now,
      updatedAt: now,
      signedAt: null,
    };

    beforeEach(() => {
      repo.findOne.mockResolvedValue(rawBooking);
      contractRepo.findContractTemplate.mockResolvedValue(contractTemplate);
      mail.buildContext.mockResolvedValue(baseContext);
      contractRepo.findActiveContract.mockResolvedValue(null);
      contractRepo.createContractRecord.mockResolvedValue(mockContract);
    });

    it('substitutes variables and creates a Contract record', async () => {
      const result = await service.createContract('u1', 'b1');

      expect(contractRepo.findContractTemplate).toHaveBeenCalledWith('u1');
      expect(mail.buildContext).toHaveBeenCalledWith('u1', 'b1');
      expect(contractRepo.createContractRecord).toHaveBeenCalledWith('u1', 'b1', expect.any(Object));
      expect(result.content).toBeDefined();
    });

    it('replaces variable chip nodes with plain text in the stored content', async () => {
      contractRepo.createContractRecord.mockImplementation((_u, _b, content) =>
        Promise.resolve({ ...mockContract, content }),
      );
      const result = await service.createContract('u1', 'b1');

      const json = JSON.stringify(result.content);
      expect(json).not.toContain('"type":"variable"');
      expect(json).toContain('Jane Smith');
      expect(json).toContain('Tim Stanton');
    });

    it('voids existing active contract before creating new one', async () => {
      const existing = { id: 'old-contract' };
      contractRepo.findActiveContract.mockResolvedValue(existing);
      contractRepo.voidContract.mockResolvedValue({});

      await service.createContract('u1', 'b1');

      expect(contractRepo.voidContract).toHaveBeenCalledWith('old-contract');
      expect(contractRepo.createContractRecord).toHaveBeenCalled();
    });

    it('throws NotFoundException when the booking does not exist', async () => {
      repo.findForOwnership.mockResolvedValue(null);
      await expect(service.createContract('u1', 'missing')).rejects.toThrow(NotFoundException);
      expect(contractRepo.findContractTemplate).not.toHaveBeenCalled();
      expect(contractRepo.createContractRecord).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when no contract template exists', async () => {
      contractRepo.findContractTemplate.mockResolvedValue(null);
      await expect(service.createContract('u1', 'b1')).rejects.toThrow(NotFoundException);
      expect(contractRepo.createContractRecord).not.toHaveBeenCalled();
    });

    it('does not mutate the original template content', async () => {
      const originalContent = JSON.parse(JSON.stringify(contractTemplate.content));
      await service.createContract('u1', 'b1');
      expect(contractTemplate.content).toEqual(originalContent);
    });
  });

  describe('sendContract', () => {
    const now = new Date('2026-05-27T12:00:00Z');
    const draftContract = { id: 'c1', userId: 'u1', bookingId: 'b1', status: 'DRAFT', content: {}, createdAt: now, updatedAt: now, signedAt: null };
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, contracts: [] };

    beforeEach(() => {
      repo.findOne.mockResolvedValue(rawBooking);
      contractRepo.findContractById.mockResolvedValue(draftContract);
      contractRepo.markContractSent.mockResolvedValue({ ...draftContract, status: 'SENT' });
    });

    it('transitions a DRAFT contract to SENT', async () => {
      const result = await service.sendContract('u1', 'b1', 'c1');
      expect(contractRepo.markContractSent).toHaveBeenCalledWith('c1');
      expect(result.status).toBe('SENT');
    });

    it('throws BadRequestException when contract is not DRAFT', async () => {
      contractRepo.findContractById.mockResolvedValue({ ...draftContract, status: 'SENT' });
      await expect(service.sendContract('u1', 'b1', 'c1')).rejects.toThrow(BadRequestException);
      expect(contractRepo.markContractSent).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when contract does not exist', async () => {
      contractRepo.findContractById.mockResolvedValue(null);
      await expect(service.sendContract('u1', 'b1', 'c1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('voidContract', () => {
    const now = new Date('2026-05-27T12:00:00Z');
    const sentContract = { id: 'c1', userId: 'u1', bookingId: 'b1', status: 'SENT', content: {}, createdAt: now, updatedAt: now, signedAt: null };
    const rawBooking = { ...booking, musicFormConfig: null, musicFormResponse: null, contracts: [] };

    beforeEach(() => {
      repo.findOne.mockResolvedValue(rawBooking);
      contractRepo.findContractById.mockResolvedValue(sentContract);
      contractRepo.voidContract.mockResolvedValue({ ...sentContract, status: 'VOID' });
    });

    it('voids a non-SIGNED contract without confirmation', async () => {
      await service.voidContract('u1', 'b1', 'c1');
      expect(contractRepo.voidContract).toHaveBeenCalledWith('c1');
    });

    it('throws BadRequestException when voiding a SIGNED contract without confirmation', async () => {
      contractRepo.findContractById.mockResolvedValue({ ...sentContract, status: 'SIGNED' });
      await expect(service.voidContract('u1', 'b1', 'c1')).rejects.toThrow(BadRequestException);
      expect(contractRepo.voidContract).not.toHaveBeenCalled();
    });

    it('voids a SIGNED contract when confirmSignedVoid is true', async () => {
      contractRepo.findContractById.mockResolvedValue({ ...sentContract, status: 'SIGNED' });
      await service.voidContract('u1', 'b1', 'c1', true);
      expect(contractRepo.voidContract).toHaveBeenCalledWith('c1');
    });

    it('throws BadRequestException when contract is already VOID', async () => {
      contractRepo.findContractById.mockResolvedValue({ ...sentContract, status: 'VOID' });
      await expect(service.voidContract('u1', 'b1', 'c1')).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when contract does not exist', async () => {
      contractRepo.findContractById.mockResolvedValue(null);
      await expect(service.voidContract('u1', 'b1', 'c1')).rejects.toThrow(NotFoundException);
    });

    it('allows void-then-recreate flow: voiding clears the way for a new contract', async () => {
      await service.voidContract('u1', 'b1', 'c1');
      expect(contractRepo.voidContract).toHaveBeenCalledWith('c1');

      // New contract can now be created
      contractRepo.findContractTemplate.mockResolvedValue({ content: { type: 'doc', content: [] } });
      mail.buildContext.mockResolvedValue(baseContext);
      contractRepo.findActiveContract.mockResolvedValue(null);
      contractRepo.createContractRecord.mockResolvedValue({ ...sentContract, id: 'c2', status: 'DRAFT' });

      const newContract = await service.createContract('u1', 'b1');
      expect(newContract.status).toBe('DRAFT');
    });
  });

  describe('updateSeries', () => {
    const series = { id: 's1', customerId: 'c1', customer: { name: 'Hotel X' } };
    const bookingWithCustomer = {
      ...booking,
      customer: { id: 'c1', name: 'Jane Smith' },
      customerId: 'c1',
      musicFormConfig: null, musicFormResponse: null, contracts: [],
    };
    const bookingDifferentCustomer = {
      ...bookingWithCustomer,
      customerId: 'c2',
      customer: { id: 'c2', name: 'Other Person' },
    };

    it('assigns booking to series when customers match', async () => {
      repo.findOne.mockResolvedValue(bookingWithCustomer);
      seriesRepo.findOneLight.mockResolvedValue(series);
      (repo.countNonVoidInvoices as jest.Mock).mockResolvedValue(0);
      (repo.updateSeries as jest.Mock).mockResolvedValue({ ...bookingWithCustomer, seriesId: 's1' });

      await service.updateSeries('u1', 'b1', 's1');
      expect(repo.updateSeries).toHaveBeenCalledWith('b1', 's1');
    });

    it('throws ConflictException when booking has non-VOID invoices', async () => {
      repo.findOne.mockResolvedValue(bookingWithCustomer);
      seriesRepo.findOneLight.mockResolvedValue(series);
      (repo.countNonVoidInvoices as jest.Mock).mockResolvedValue(2);

      await expect(service.updateSeries('u1', 'b1', 's1')).rejects.toThrow(ConflictException);
      expect(repo.updateSeries).not.toHaveBeenCalled();
    });

    it('returns requiresConfirmation when customers differ without confirm flag', async () => {
      repo.findOne.mockResolvedValue(bookingDifferentCustomer);
      seriesRepo.findOneLight.mockResolvedValue(series);
      (repo.countNonVoidInvoices as jest.Mock).mockResolvedValue(0);

      const result = await service.updateSeries('u1', 'b1', 's1');
      expect((result as { requiresConfirmation: boolean }).requiresConfirmation).toBe(true);
      expect(repo.updateSeries).not.toHaveBeenCalled();
    });

    it('assigns when customers differ but confirm is true', async () => {
      repo.findOne.mockResolvedValue(bookingDifferentCustomer);
      seriesRepo.findOneLight.mockResolvedValue(series);
      (repo.countNonVoidInvoices as jest.Mock).mockResolvedValue(0);
      (repo.updateSeries as jest.Mock).mockResolvedValue({ ...bookingDifferentCustomer, seriesId: 's1' });

      await service.updateSeries('u1', 'b1', 's1', true);
      expect(repo.updateSeries).toHaveBeenCalledWith('b1', 's1');
    });

    it('removes from series when seriesId is null', async () => {
      repo.findOne.mockResolvedValue(bookingWithCustomer);
      (repo.updateSeries as jest.Mock).mockResolvedValue({ ...bookingWithCustomer, seriesId: null });

      await service.updateSeries('u1', 'b1', null);
      expect(repo.updateSeries).toHaveBeenCalledWith('b1', null);
      expect(repo.countNonVoidInvoices).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when series not found', async () => {
      repo.findOne.mockResolvedValue(bookingWithCustomer);
      seriesRepo.findOneLight.mockResolvedValue(null);

      await expect(service.updateSeries('u1', 'b1', 's1')).rejects.toThrow(NotFoundException);
    });

    it('creates a new series and assigns the booking when newSeriesLabel is provided', async () => {
      const newSeries = { id: 'new-s1', customerId: 'c1', customer: { name: 'Jane Smith' } };
      repo.findOne.mockResolvedValue(bookingWithCustomer);
      seriesRepo.create.mockResolvedValue(newSeries);
      seriesRepo.findOneLight.mockResolvedValue(newSeries);
      (repo.countNonVoidInvoices as jest.Mock).mockResolvedValue(0);
      (repo.updateSeries as jest.Mock).mockResolvedValue({ ...bookingWithCustomer, seriesId: 'new-s1' });

      await service.updateSeries('u1', 'b1', null, undefined, 'Hotel Grand Events');

      expect(seriesRepo.create).toHaveBeenCalledWith('u1', 'Hotel Grand Events', 'c1');
      expect(repo.updateSeries).toHaveBeenCalledWith('b1', 'new-s1');
    });

    // ADR-0078: updateSeries was the one series-membership mutation that never re-derived
    // the checklist — closing that gap is what makes the money-goal SKIP actually fire on
    // retroactive join (creation already covers create-time SKIP via its own reeval call).
    it('re-evaluates the checklist on joining a series', async () => {
      repo.findOne.mockResolvedValue(bookingWithCustomer);
      seriesRepo.findOneLight.mockResolvedValue(series);
      (repo.countNonVoidInvoices as jest.Mock).mockResolvedValue(0);
      (repo.updateSeries as jest.Mock).mockResolvedValue({ ...bookingWithCustomer, seriesId: 's1' });

      await service.updateSeries('u1', 'b1', 's1');

      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });

    it('re-evaluates the checklist on leaving a series', async () => {
      repo.findOne.mockResolvedValue({ ...bookingWithCustomer, seriesId: 's1' });
      (repo.updateSeries as jest.Mock).mockResolvedValue({ ...bookingWithCustomer, seriesId: null });

      await service.updateSeries('u1', 'b1', null);

      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });

    it('does not re-evaluate the checklist when a differing-customer join is halted for confirmation', async () => {
      repo.findOne.mockResolvedValue(bookingDifferentCustomer);
      seriesRepo.findOneLight.mockResolvedValue(series);
      (repo.countNonVoidInvoices as jest.Mock).mockResolvedValue(0);

      await service.updateSeries('u1', 'b1', 's1');

      expect(evaluator.onBookingChanged).not.toHaveBeenCalled();
    });
  });

  describe('updateChecklistItem', () => {
    // TIM-47: toggling deposit_received records nothing on the booking — the step reads its invoice's
    // PAID status, exactly like balance_received. It simply re-evaluates and returns the checklist.
    it('re-evaluates the checklist without stamping any booking column when deposit_received is toggled', async () => {
      repo.findOne.mockResolvedValue(booking);
      checklistRepo.updateChecklistItemState.mockResolvedValue({ count: 1 });
      repo.findChecklistItems.mockResolvedValue([]);

      await service.updateChecklistItem('u1', 'b1', 'i1', 'COMPLETE');

      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });

    it('returns the recomputed checklist (post-evaluate) so the toggle settles in one round-trip', async () => {
      const callOrder: string[] = [];
      repo.findOne.mockResolvedValue(booking);
      checklistRepo.updateChecklistItemState.mockResolvedValue({ count: 1 });
      evaluator.onBookingChanged.mockImplementation(async () => {
        callOrder.push('evaluate');
      });
      repo.findChecklistItems.mockImplementation(async () => {
        callOrder.push('read');
        return [
          {
            id: 'i1',
            key: null,
            label: 'Item',
            state: 'COMPLETE',
            order: 0,
            dependsOn: [],
            autoCompleteRule: null,
            completedAt: new Date('2025-06-01T00:00:00.000Z'),
            createdAt: new Date('2025-01-01T00:00:00.000Z'),
            updatedAt: new Date('2025-01-02T00:00:00.000Z'),
            dueDate: null,
          },
        ];
      });

      const result = await service.updateChecklistItem('u1', 'b1', 'i1', 'COMPLETE');

      // evaluate() must run before the read so the returned array already reflects the cascade.
      expect(callOrder).toEqual(['evaluate', 'read']);
      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: 'i1', state: 'COMPLETE', completedAt: '2025-06-01T00:00:00.000Z' });
    });
  });

  describe('enableReminder', () => {
    const bookingWithDates = {
      id: 'b1',
      userId: 'u1',
      status: BookingStatus.CONFIRMED,
      date: new Date('2025-06-01T19:00:00.000Z'),
      createdAt: new Date('2025-01-01T00:00:00.000Z'),
    };

    it('rejects a band-goal reminder while the feature flag is off', async () => {
      const previousFlag = process.env.FEATURE_BAND_MEMBERS;
      delete process.env.FEATURE_BAND_MEMBERS;
      try {
        await expect(service.enableReminder('u1', 'b1', 'get_the_band_confirmed')).rejects.toThrow(NotFoundException);
        expect(repo.findOne).not.toHaveBeenCalled();
        expect(checklistRepo.seedReminderItem).not.toHaveBeenCalled();
      } finally {
        if (previousFlag !== undefined) process.env.FEATURE_BAND_MEMBERS = previousFlag;
      }
    });

    it('un-skips an existing SKIPPED reminder rather than re-seeding', async () => {
      repo.findOne.mockResolvedValue(bookingWithDates);
      checklistRepo.findItemByKey.mockResolvedValue({ id: 'ci1', state: 'SKIPPED' });

      await service.enableReminder('u1', 'b1', 'add_venue');

      expect(checklistRepo.updateChecklistItemState).toHaveBeenCalledWith('u1', 'b1', 'ci1', 'PENDING');
      expect(checklistRepo.seedReminderItem).not.toHaveBeenCalled();
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });

    it('is a no-op when the reminder already exists and is not skipped', async () => {
      repo.findOne.mockResolvedValue(bookingWithDates);
      checklistRepo.findItemByKey.mockResolvedValue({ id: 'ci1', state: 'PENDING' });

      await service.enableReminder('u1', 'b1', 'add_venue');

      expect(checklistRepo.updateChecklistItemState).not.toHaveBeenCalled();
      expect(checklistRepo.seedReminderItem).not.toHaveBeenCalled();
    });

    it('on-demand seeds the reminder when no record exists', async () => {
      repo.findOne.mockResolvedValue(bookingWithDates);
      checklistRepo.findItemByKey.mockResolvedValue(null);

      await service.enableReminder('u1', 'b1', 'add_venue');

      expect(checklistRepo.seedReminderItem).toHaveBeenCalledWith(
        'u1',
        'b1',
        'add_venue',
        bookingWithDates.date,
        bookingWithDates.createdAt,
      );
      expect(evaluator.onBookingChanged).toHaveBeenCalledWith('b1');
    });
  });

  describe('getApplicableReminders', () => {
    it('returns the selector output, with a not-yet-seeded reminder as off/discoverable', async () => {
      repo.findOne.mockResolvedValue({ ...booking, status: BookingStatus.CONFIRMED });
      repo.findChecklistItemsForReminders.mockResolvedValue([]);
      repo.findUserProfile.mockResolvedValue(null);

      const result = await service.getApplicableReminders('u1', 'b1', 'venue');

      // add_venue (CONFIRMED-staged) is current on a CONFIRMED booking — isPastStage is
      // strict (`required < current`), so it stays discoverable — and not yet seeded.
      const addVenue = result.find((r) => r.key === 'add_venue');
      expect(addVenue).toMatchObject({ on: false, itemId: null, source: 'system' });
    });

    it('drops a globally-disabled reminder, resolved from the profile template', async () => {
      repo.findOne.mockResolvedValue({ ...booking, status: BookingStatus.ENQUIRY });
      repo.findChecklistItemsForReminders.mockResolvedValue([]);
      repo.findUserProfile.mockResolvedValue({
        preferences: {
          checklistDefaults: {
            systemItemOverrides: [{ key: 'send_thank_you', enabled: false }],
            customItems: [],
          },
        },
      });

      const result = await service.getApplicableReminders('u1', 'b1', 'people');

      expect(result.find((r) => r.key === 'send_thank_you')).toBeUndefined();
    });
  });

  describe('previewReminders (pre-creation, #560)', () => {
    it('previews the system reminders for the starting status, no booking required', async () => {
      repo.findUserProfile.mockResolvedValue(null);

      const result = await service.previewReminders('u1', 'PROVISIONAL');

      // No findOne / findChecklistItemsForReminders — preview runs off the template alone.
      expect(repo.findOne).not.toHaveBeenCalled();
      // send_thank_you (people) depends cross-concern on play_the_gig (overview) — the surviving
      // cross-concern prerequisite after the quote/deposit/balance/song clusters collapsed into
      // goals (ADR-0057 / #607–#608 / #616), whose intra-goal deps retired.
      const thankYou = result.find((r) => r.key === 'send_thank_you');
      expect(thankYou).toMatchObject({ concern: 'people' });
      expect(thankYou?.prerequisites).toContainEqual({ key: 'play_the_gig', phrase: 'play the gig' });
      // The song-request deliverable is now one multi-step goal in Music.
      expect(result.find((r) => r.key === 'gather_song_requests')).toMatchObject({ concern: 'music' });
    });

    it('drops a template-disabled key (master switch parity with the Builder)', async () => {
      repo.findUserProfile.mockResolvedValue({
        preferences: {
          checklistDefaults: {
            systemItemOverrides: [{ key: 'get_the_quote_accepted', enabled: false }],
            customItems: [],
          },
        },
      });

      const result = await service.previewReminders('u1', 'ENQUIRY');

      expect(result.find((r) => r.key === 'get_the_quote_accepted')).toBeUndefined();
    });
  });

  // ADR-0071: the durable guard against the divergence this issue fixes — a write silently
  // reverting to the raw repo row (rather than the shared mapper) breaks this immediately.
  describe('response shape parity (ADR-0071)', () => {
    // A `bookingDetailSelect`-shaped raw row — the shape every repo method under test returns.
    function rawRow(overrides: Record<string, unknown> = {}) {
      return {
        id: 'b1',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
        status: BookingStatus.CONFIRMED,
        eventType: 'WEDDING',
        date: new Date('2026-06-01'),
        title: null,
        fee: null,
        notes: null,
        portalToken: 'tok',
        travelMode: null,
        logistics: null,
        customerId: 'c1',
        customer: { id: 'c1', name: 'Jane Smith' },
        venueId: null,
        venue: null,
        bookingAgentId: null,
        bookingAgent: null,
        seriesId: null,
        series: null,
        sets: [],
        packages: [],
        musicFormConfig: null,
        musicFormResponse: null,
        contracts: [],
        ...overrides,
      };
    }

    it('creating, patching, updating a series, and reading a booking all return the same key set', async () => {
      repo.create.mockResolvedValue(rawRow());
      const createResult = await service.create('u1', {
        eventType: 'WEDDING',
        date: '2026-06-01',
        customerId: 'c1',
        checklistItems: [],
      });

      repo.update.mockResolvedValue(rawRow());
      const updateResult = await service.update('u1', 'b1', {});

      repo.findOne.mockResolvedValue(rawRow());
      const readResult = await service.findOne('u1', 'b1');

      // seriesId null → null: skips the series lookup/sync branches, exercising only the
      // read-then-map path this test cares about.
      repo.updateSeries.mockResolvedValue(rawRow());
      const updateSeriesResult = await service.updateSeries('u1', 'b1', null);

      const keySetOf = (obj: object) => Object.keys(obj).sort((a, b) => a.localeCompare(b));
      const readKeys = keySetOf(readResult);
      expect(keySetOf(createResult)).toEqual(readKeys);
      expect(keySetOf(updateResult)).toEqual(readKeys);
      expect(keySetOf(updateSeriesResult)).toEqual(readKeys);
    });
  });
});
