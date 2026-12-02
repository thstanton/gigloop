import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BandPortalService } from './band-portal.service';
import { BandPortalRepository } from './band-portal.repository';
import { PublicProfileRepository } from '../user-profile/public-profile.repository';
import type { DocumentsService } from '../documents/documents.service';
import type { ChecklistReevaluator } from '../checklist/checklist-reevaluator.service';

function makeService(overrides?: {
  member?: unknown;
  booking?: unknown;
  publicProfile?: unknown;
  documents?: Partial<DocumentsService>;
}) {
  const repo = {
    findMemberByToken: jest.fn().mockResolvedValue(
      overrides?.member !== undefined
        ? overrides.member
        : {
            id: 'member-1',
            bookingId: 'booking-1',
            contactId: 'contact-1',
            status: 'CONFIRMED',
            sessionFee: '150.00',
          },
    ),
    respondToInvite: jest.fn().mockResolvedValue(true),
    findBookingForBandPortal: jest.fn().mockResolvedValue(
      overrides?.booking !== undefined
        ? overrides.booking
        : {
            title: 'The Hartley Wedding',
            date: new Date('2027-06-12T00:00:00Z'),
            status: 'CONFIRMED',
            logistics: { finishTime: { value: '22:00' } },
            userId: 'user-1',
            venue: {
              name: 'The Hall',
              addressLine1: '1 High Street',
              addressLine2: null,
              city: 'Bath',
              county: 'Somerset',
              postcode: 'BA1 1AA',
              country: 'UK',
              latitude: 51.3813,
              longitude: -2.359,
              parkingInfo: 'Guest parking beside the south entrance.',
              accessInfo: 'Use the step-free entrance on the east side.',
            },
            sets: [{ packageId: 'pkg-1', startTime: '18:00', duration: 60, order: 0 }],
            packages: [{ id: 'pkg-1', label: 'Drinks', icon: 'wine', order: 0 }],
            lineups: [{ id: 'l1', label: 'Duo', packages: [{ packageId: 'pkg-1' }] }],
            bandMembers: [{ isSelf: false }],
            bandChairs: [
              {
                id: 'chair-1',
                role: 'Sax',
                lineupId: 'l1',
                memberId: 'member-1',
                member: { status: 'CONFIRMED', contact: { name: 'Dave' } },
              },
              { id: 'chair-2', role: 'Bass', lineupId: 'l1', memberId: null, member: null },
            ],
          },
    ),
  } as unknown as BandPortalRepository;

  const publicProfileRepo = {
    findByUserId: jest.fn().mockResolvedValue(
      overrides?.publicProfile !== undefined
        ? overrides.publicProfile
        : {
            businessName: 'Test Musician',
            displayName: null,
            email: 'musician@example.com',
            phone: '+44 7700 900000',
            logoUrl: null,
            clientPortalConfig: { brandColour: '#123456', theme: 'BOLD_MODERN' },
          },
    ),
  } as unknown as PublicProfileRepository;

  const documents = {
    generateCallSheetPdfBuffer: jest.fn().mockResolvedValue(Buffer.from('pdf')),
    ...overrides?.documents,
  } as unknown as DocumentsService;

  const checklistReevaluator = {
    onBandRosterChanged: jest.fn().mockResolvedValue(undefined),
  } as unknown as ChecklistReevaluator;

  return new BandPortalService(repo, publicProfileRepo, documents, checklistReevaluator);
}

describe('BandPortalService.getBandPortalData', () => {
  it('404s for an unknown token', async () => {
    const service = makeService({ member: null });
    await expect(service.getBandPortalData('bad-token')).rejects.toThrow(NotFoundException);
  });

  it('404s for a removed member (the repository already excludes removedAt rows)', async () => {
    // findMemberByToken's `where: { removedAt: null }` means a removed member's token resolves to
    // null exactly like an unknown one — asserting the null case covers both (ADR-0072 §5).
    const service = makeService({ member: null });
    await expect(service.getBandPortalData('removed-token')).rejects.toThrow(NotFoundException);
  });

  it('returns the cancelled variant, with branding only, when the booking is cancelled', async () => {
    const service = makeService({ booking: { title: 'x', date: new Date(), status: 'CANCELLED', logistics: null, userId: 'user-1', venue: null, sets: [], packages: [], lineups: [], bandChairs: [] } });
    const result = await service.getBandPortalData('token');
    expect(result).toEqual({
      cancelled: true,
      branding: expect.objectContaining({ businessName: 'Test Musician' }),
    });
    expect(result).not.toHaveProperty('roster');
    expect(result).not.toHaveProperty('self');
  });

  it('builds the roster and self views from the token member and booking on the happy path', async () => {
    const service = makeService();
    const result = await service.getBandPortalData('token');
    if (result.cancelled) throw new Error('expected the non-cancelled branch');

    expect(result.branding).toEqual({
      businessName: 'Test Musician',
      displayName: null,
      logoUrl: null,
      brandColour: '#123456',
      portalTheme: 'BOLD_MODERN',
      email: 'musician@example.com',
      phone: '+44 7700 900000',
    });
    expect(result.self).toEqual({
      responseMessage: "You're confirmed for this gig.",
      canRespond: false,
      sessionFee: '150.00',
      ownChairIds: ['chair-1'],
      parts: [{ role: 'Sax', packageLabels: ['Drinks'] }],
      firstPlayingTime: '18:00',
    });
    expect(result.roster.chairs).toEqual([
      {
        id: 'chair-1',
        role: 'Sax',
        memberName: 'Dave',
        callTimes: [{ segmentId: 'pkg-1', segmentLabel: 'Drinks', startTime: '18:00' }],
      },
      {
        id: 'chair-2',
        role: 'Bass',
        memberName: null,
        callTimes: [{ segmentId: 'pkg-1', segmentLabel: 'Drinks', startTime: '18:00' }],
      },
    ]);
    expect(result.roster.lineups).toEqual([
      { id: 'l1', label: 'Duo', packageLabels: ['Drinks'], chairIds: ['chair-1', 'chair-2'] },
    ]);
    expect(result.roster.venueLatitude).toBeCloseTo(51.3813, 10);
    expect(result.roster.venueLongitude).toBeCloseTo(-2.359, 10);
    expect(result.roster.venueParkingInfo).toBe('Guest parking beside the south entrance.');
    expect(result.roster.venueAccessInfo).toBe('Use the step-free entrance on the east side.');
  });

  it('filters invited and declined names before returning the portal projection', async () => {
    const service = makeService({
      booking: {
        title: 'The Hartley Wedding',
        date: new Date('2027-06-12T00:00:00Z'),
        status: 'CONFIRMED',
        logistics: null,
        userId: 'user-1',
        venue: null,
        sets: [],
        packages: [],
        lineups: [],
        bandMembers: [{ isSelf: false }],
        bandChairs: [
          {
            id: 'chair-invited',
            role: 'Bass',
            lineupId: 'l1',
            memberId: 'member-invited',
            member: { status: 'INVITED', contact: { name: 'Sam Invited' } },
          },
          {
            id: 'chair-declined',
            role: 'Drums',
            lineupId: 'l1',
            memberId: 'member-declined',
            member: { status: 'DECLINED', contact: { name: 'Riley Declined' } },
          },
        ],
      },
    });
    const result = await service.getBandPortalData('token');
    if (result.cancelled) throw new Error('expected the non-cancelled branch');

    expect(result.roster.chairs.map(({ memberName }) => memberName)).toEqual([null, null]);
    expect(JSON.stringify(result)).not.toContain('Sam Invited');
    expect(JSON.stringify(result)).not.toContain('Riley Declined');
    expect(JSON.stringify(result)).not.toMatch(/"status"\s*:/);
  });

  it('404s when the booking behind the token has vanished', async () => {
    const service = makeService({ booking: null });
    await expect(service.getBandPortalData('token')).rejects.toThrow(NotFoundException);
  });

  it('404s when the organiser has no public profile yet', async () => {
    const service = makeService({ publicProfile: null });
    await expect(service.getBandPortalData('token')).rejects.toThrow(NotFoundException);
  });
});

describe('BandPortalService.respondToInvite', () => {
  it('404s for an unknown token', async () => {
    const service = makeService({ member: null });
    await expect(service.respondToInvite('bad-token', 'CONFIRMED')).rejects.toThrow(NotFoundException);
  });

  it('confirms from ADDED, stamps the mutation, and re-reads the fresh view for the response', async () => {
    const service = makeService({ member: { id: 'member-1', bookingId: 'booking-1', status: 'ADDED', sessionFee: null } });
    const repo = (service as unknown as { repo: BandPortalRepository }).repo;
    // The mock findMemberByToken can't see its own mutation, so simulate the fresh re-read
    // (`getBandPortalData`'s own call, after `respondToInvite` has persisted CONFIRMED) explicitly.
    (repo.findMemberByToken as jest.Mock).mockResolvedValueOnce({ id: 'member-1', bookingId: 'booking-1', status: 'ADDED', sessionFee: null });
    (repo.findMemberByToken as jest.Mock).mockResolvedValueOnce({ id: 'member-1', bookingId: 'booking-1', status: 'CONFIRMED', sessionFee: null });

    const result = await service.respondToInvite('token', 'CONFIRMED');
    expect(repo.respondToInvite).toHaveBeenCalledWith('user-1', 'booking-1', 'member-1', 'CONFIRMED', false);
    const reeval = (service as unknown as { checklistReevaluator: ChecklistReevaluator }).checklistReevaluator;
    expect(reeval.onBandRosterChanged).toHaveBeenCalledWith('user-1', 'booking-1', 'member-1');
    if (result.cancelled) throw new Error('expected the non-cancelled branch');
    expect(result.self).toEqual(
      expect.objectContaining({
        responseMessage: "You're confirmed for this gig.",
        canRespond: false,
      }),
    );
  });

  it('declines from INVITED', async () => {
    const service = makeService({ member: { id: 'member-1', bookingId: 'booking-1', status: 'INVITED', sessionFee: null } });
    await service.respondToInvite('token', 'DECLINED');
    const repo = (service as unknown as { repo: BandPortalRepository }).repo;
    expect(repo.respondToInvite).toHaveBeenCalledWith('user-1', 'booking-1', 'member-1', 'DECLINED', true);
    const reeval = (service as unknown as { checklistReevaluator: ChecklistReevaluator }).checklistReevaluator;
    expect(reeval.onBandRosterChanged).toHaveBeenCalledWith('user-1', 'booking-1', 'member-1');
  });

  it('rejects a second response server-side once already CONFIRMED', async () => {
    const service = makeService({ member: { id: 'member-1', bookingId: 'booking-1', status: 'CONFIRMED', sessionFee: null } });
    await expect(service.respondToInvite('token', 'DECLINED')).rejects.toThrow(BadRequestException);
    const repo = (service as unknown as { repo: BandPortalRepository }).repo;
    expect(repo.respondToInvite).not.toHaveBeenCalled();
  });

  it('rejects a second response server-side once already DECLINED', async () => {
    const service = makeService({ member: { id: 'member-1', bookingId: 'booking-1', status: 'DECLINED', sessionFee: null } });
    await expect(service.respondToInvite('token', 'CONFIRMED')).rejects.toThrow(BadRequestException);
  });

  it('rejects a response that loses the race — the atomic repo update matched 0 rows', async () => {
    // The read-then-check above saw ADDED (a concurrent responder got there first, between the
    // read and the write), but the repo's own status-guarded updateMany is what actually enforces
    // one-shot: it reports back that nothing matched.
    const service = makeService({ member: { id: 'member-1', bookingId: 'booking-1', status: 'ADDED', sessionFee: null } });
    const repo = (service as unknown as { repo: BandPortalRepository }).repo;
    (repo.respondToInvite as jest.Mock).mockResolvedValueOnce(false);
    await expect(service.respondToInvite('token', 'CONFIRMED')).rejects.toThrow(BadRequestException);
  });

  it('rejects responding once the booking is cancelled', async () => {
    const service = makeService({
      member: { id: 'member-1', bookingId: 'booking-1', status: 'ADDED', sessionFee: null },
      booking: { title: 'x', date: new Date(), status: 'CANCELLED', logistics: null, userId: 'user-1', venue: null, sets: [], packages: [], lineups: [], bandChairs: [] },
    });
    await expect(service.respondToInvite('token', 'CONFIRMED')).rejects.toThrow(BadRequestException);
    const repo = (service as unknown as { repo: BandPortalRepository }).repo;
    expect(repo.respondToInvite).not.toHaveBeenCalled();
  });
});

describe('BandPortalService.getCallSheetPdfBuffer (#893)', () => {
  it('404s for an unknown/removed token, without touching DocumentsService', async () => {
    const service = makeService({ member: null });
    const documents = (service as unknown as { documents: { generateCallSheetPdfBuffer: jest.Mock } }).documents;
    await expect(service.getCallSheetPdfBuffer('bad-token')).rejects.toThrow(NotFoundException);
    expect(documents.generateCallSheetPdfBuffer).not.toHaveBeenCalled();
  });

  // ADR-0073 §4: any non-removed member may download regardless of status — `findMemberByToken`'s
  // `removedAt: null` gate is the only guard, unlike `respondToInvite`'s status check.
  it.each(['ADDED', 'INVITED', 'CONFIRMED', 'DECLINED'])('lets a %s member download', async (status) => {
    const service = makeService({ member: { id: 'member-1', bookingId: 'booking-1', status, sessionFee: null } });
    const documents = (service as unknown as { documents: { generateCallSheetPdfBuffer: jest.Mock } }).documents;
    await service.getCallSheetPdfBuffer('token');
    expect(documents.generateCallSheetPdfBuffer).toHaveBeenCalledWith('user-1', 'booking-1');
  });

  it('404s once the booking is cancelled — the call sheet is suppressed with everything else', async () => {
    const service = makeService({
      member: { id: 'member-1', bookingId: 'booking-1', status: 'CONFIRMED', sessionFee: null },
      booking: { title: 'x', date: new Date(), status: 'CANCELLED', logistics: null, userId: 'user-1', venue: null, sets: [], packages: [], lineups: [], bandChairs: [] },
    });
    const documents = (service as unknown as { documents: { generateCallSheetPdfBuffer: jest.Mock } }).documents;
    await expect(service.getCallSheetPdfBuffer('token')).rejects.toThrow(NotFoundException);
    expect(documents.generateCallSheetPdfBuffer).not.toHaveBeenCalled();
  });
});

describe('BandPortalService.getCalendarIcs (#1065)', () => {
  const originalAppBaseUrl = process.env.APP_BASE_URL;

  beforeEach(() => {
    process.env.APP_BASE_URL = 'https://app.gigloop.com';
  });

  afterEach(() => {
    if (originalAppBaseUrl === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = originalAppBaseUrl;
  });

  it('builds the viewer-specific event with the invite UID, floating time, finish anchor, address, roles, and portal link', async () => {
    const service = makeService();

    const calendar = await service.getCalendarIcs('member-token');

    expect(calendar).toContain('UID:booking-1.contact-1@app.gigloop.com');
    expect(calendar).toContain('DTSTART:20270612T180000');
    expect(calendar).toContain('DTEND:20270612T220000');
    expect(calendar).toContain('SUMMARY:The Hartley Wedding — Sax');
    expect(calendar).toContain('LOCATION:1 High Street\\, Bath\\, Somerset\\, BA1 1AA\\, UK');
    expect(calendar).toContain('DESCRIPTION:Band portal: https://app.gigloop.com/band/member-token');
    expect(calendar).not.toMatch(/^(METHOD|ORGANIZER|ATTENDEE)(?:[:;])/m);
  });

  it('ends at the last played set when no finish anchor is set', async () => {
    const service = makeService({
      booking: {
        title: 'The Hartley Wedding',
        date: new Date('2027-06-12T00:00:00Z'),
        status: 'CONFIRMED',
        logistics: null,
        userId: 'user-1',
        venue: null,
        sets: [
          { packageId: 'pkg-1', startTime: '18:00', duration: 60, order: 0 },
          { packageId: 'pkg-1', startTime: '20:00', duration: 45, order: 1 },
          { packageId: 'other-package', startTime: '22:00', duration: 30, order: 2 },
        ],
        packages: [
          { id: 'pkg-1', label: 'Drinks', icon: 'wine', order: 0 },
          { id: 'other-package', label: 'Late set', icon: 'music', order: 1 },
        ],
        lineups: [{ id: 'l1', label: 'Duo', packages: [{ packageId: 'pkg-1' }] }],
        bandChairs: [
          { id: 'chair-1', role: 'Sax', lineupId: 'l1', memberId: 'member-1', member: null },
        ],
      },
    });

    const calendar = await service.getCalendarIcs('member-token');

    expect(calendar).toContain('DTSTART:20270612T180000');
    expect(calendar).toContain('DTEND:20270612T204500');
    expect(calendar).not.toContain('DTEND:20270612T223000');
  });

  it('uses an all-day event when the viewer has no timed sets, even if the booking has a finish anchor', async () => {
    const service = makeService({
      booking: {
        title: 'The Hartley Wedding',
        date: new Date('2027-06-12T00:00:00Z'),
        status: 'CONFIRMED',
        logistics: { finishTime: { value: '22:00' } },
        userId: 'user-1',
        venue: null,
        sets: [{ packageId: 'pkg-1', startTime: null, duration: 60, order: 0 }],
        packages: [{ id: 'pkg-1', label: 'Drinks', icon: 'wine', order: 0 }],
        lineups: [{ id: 'l1', label: 'Duo', packages: [{ packageId: 'pkg-1' }] }],
        bandChairs: [
          { id: 'chair-1', role: 'Sax', lineupId: 'l1', memberId: 'member-1', member: null },
        ],
      },
    });

    const calendar = await service.getCalendarIcs('member-token');

    expect(calendar).toContain('DTSTART;VALUE=DATE:20270612');
    expect(calendar).toContain('DTEND;VALUE=DATE:20270613');
    expect(calendar).not.toContain('DTSTART:20270612T');
  });

  it('404s for removed tokens and cancelled bookings', async () => {
    const removedService = makeService({ member: null });
    await expect(removedService.getCalendarIcs('removed-token')).rejects.toThrow(NotFoundException);

    const cancelledService = makeService({
      booking: {
        title: 'The Hartley Wedding',
        date: new Date('2027-06-12T00:00:00Z'),
        status: 'CANCELLED',
        logistics: null,
        userId: 'user-1',
        venue: null,
        sets: [],
        packages: [],
        lineups: [],
        bandChairs: [],
      },
    });
    await expect(cancelledService.getCalendarIcs('member-token')).rejects.toThrow(NotFoundException);
  });
});
