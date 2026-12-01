import {
  BandPortalRepository,
  bandPortalChairSelect,
  bandPortalLineupSelect,
  bandPortalMemberSelect,
  bandPortalVenueSelect,
} from './band-portal.repository';
import { PrismaService } from '../prisma/prisma.service';

function makePrisma() {
  const prisma = {
    booking: {
      findUnique: jest.fn(),
    },
    bookingBandMember: {
      updateMany: jest.fn(),
    },
    bookingBandChair: {
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => unknown) => callback(prisma));
  return prisma;
}

describe('BandPortalRepository.respondToInvite', () => {
  it('guards the update with a status `where`, so it only matches a still-respondable member', async () => {
    const prisma = makePrisma();
    prisma.bookingBandMember.updateMany.mockResolvedValue({ count: 1 });
    const repo = new BandPortalRepository(prisma as unknown as PrismaService);

    const responded = await repo.respondToInvite('user-1', 'booking-1', 'member-1', 'CONFIRMED', false);

    expect(prisma.bookingBandMember.updateMany).toHaveBeenCalledWith({
      where: { id: 'member-1', bookingId: 'booking-1', userId: 'user-1', status: { in: ['ADDED', 'INVITED'] } },
      data: { status: 'CONFIRMED', respondedAt: expect.any(Date) },
    });
    expect(prisma.bookingBandChair.updateMany).not.toHaveBeenCalled();
    expect(responded).toBe(true);
  });

  it('reports no match when the row is no longer respondable (a concurrent responder won the race)', async () => {
    const prisma = makePrisma();
    prisma.bookingBandMember.updateMany.mockResolvedValue({ count: 0 });
    const repo = new BandPortalRepository(prisma as unknown as PrismaService);

    const responded = await repo.respondToInvite('user-1', 'booking-1', 'member-1', 'DECLINED', false);

    expect(responded).toBe(false);
    expect(prisma.bookingBandChair.updateMany).not.toHaveBeenCalled();
  });

  it('vacates the member’s chairs atomically with a DECLINED response', async () => {
    const prisma = makePrisma();
    prisma.bookingBandMember.updateMany.mockResolvedValue({ count: 1 });
    prisma.bookingBandChair.updateMany.mockResolvedValue({ count: 2 });
    const repo = new BandPortalRepository(prisma as unknown as PrismaService);

    const responded = await repo.respondToInvite('user-1', 'booking-1', 'member-1', 'DECLINED', true);

    expect(responded).toBe(true);
    expect(prisma.bookingBandChair.updateMany).toHaveBeenCalledWith({
      where: { memberId: 'member-1', bookingId: 'booking-1', userId: 'user-1' },
      data: { memberId: null },
    });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});

describe('bandPortalChairSelect', () => {
  it('selects roster member status only as a mapper input, not fee or token data', () => {
    expect(bandPortalChairSelect.member).toEqual({
      select: {
        status: true,
        contact: { select: { name: true } },
      },
    });
    expect(JSON.stringify(bandPortalChairSelect)).not.toContain('sessionFee');
    expect(JSON.stringify(bandPortalChairSelect)).not.toContain('bandPortalToken');
  });
});

describe('bandPortalLineupSelect', () => {
  it('selects lineup labels and linked package ids for the grouped portal projection', () => {
    expect(bandPortalLineupSelect).toEqual({
      id: true,
      label: true,
      packages: { select: { packageId: true } },
    });
  });
});

describe('bandPortalVenueSelect', () => {
  it('selects only the venue fields declared for the band portal', () => {
    expect(bandPortalVenueSelect).toEqual({
      name: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      county: true,
      postcode: true,
      country: true,
      latitude: true,
      longitude: true,
      parkingInfo: true,
      accessInfo: true,
    });
    expect(bandPortalVenueSelect).not.toHaveProperty('email');
    expect(bandPortalVenueSelect).not.toHaveProperty('phone');
    expect(bandPortalVenueSelect).not.toHaveProperty('equipmentAvailable');
    expect(bandPortalVenueSelect).not.toHaveProperty('notes');
  });
});

describe('bandPortalMemberSelect', () => {
  it('selects the viewer contact id for the stable booking+contact calendar UID', () => {
    expect(bandPortalMemberSelect.contactId).toBe(true);
    expect(bandPortalMemberSelect).not.toHaveProperty('bandPortalToken');
  });
});

describe('BandPortalRepository.findBookingForBandPortal', () => {
  it('selects only the self marker for all non-removed members to decide whether players exist', async () => {
    const prisma = makePrisma();
    prisma.booking.findUnique.mockResolvedValue({ bandMembers: [{ isSelf: false }] });
    const repo = new BandPortalRepository(prisma as unknown as PrismaService);

    await repo.findBookingForBandPortal('booking-1');

    expect(prisma.booking.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'booking-1' },
      select: expect.objectContaining({
        bandMembers: { where: { removedAt: null }, select: { isSelf: true } },
      }),
    }));
  });
});
