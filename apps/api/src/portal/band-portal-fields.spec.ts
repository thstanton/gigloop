import {
  mapBandPortalView,
  BAND_PORTAL_FIELDS,
  resolveBandLogisticsVisibility,
  type BandPortalMapperInput,
} from './band-portal-fields';
import { BAND_MEMBER_STATUSES } from '../bookings/band-member-status';

function baseInput(overrides: Partial<BandPortalMapperInput> = {}): BandPortalMapperInput {
  return {
    hasBandPlayers: true,
    booking: { title: 'The Hartley Wedding', date: new Date('2027-06-12T00:00:00Z'), logistics: null },
    venue: null,
    sets: [],
    packages: [],
    lineups: [],
    chairs: [],
    self: { memberId: 'member-self', status: 'CONFIRMED', sessionFee: '150.00' },
    ...overrides,
  };
}

describe('BAND_PORTAL_FIELDS shape', () => {
  it('pins exactly the roster and self key sets, so a table row cannot silently drift from the view', () => {
    const view = mapBandPortalView(baseInput());
    const sortStrings = (values: string[]) => [...values].sort((a, b) => a.localeCompare(b));
    const rosterKeys = sortStrings(BAND_PORTAL_FIELDS.filter((f) => f.scope === 'roster').map((f) => f.key));
    const selfKeys = sortStrings(BAND_PORTAL_FIELDS.filter((f) => f.scope === 'self').map((f) => f.key));

    expect(sortStrings(Object.keys(view.roster))).toEqual(rosterKeys);
    expect(sortStrings(Object.keys(view.self))).toEqual(selfKeys);
  });

  it('declares exactly 13 roster fields and 6 self fields, each with a reason', () => {
    expect(BAND_PORTAL_FIELDS.filter((f) => f.scope === 'roster')).toHaveLength(13);
    expect(BAND_PORTAL_FIELDS.filter((f) => f.scope === 'self')).toHaveLength(6);
    expect(BAND_PORTAL_FIELDS.every((field) => field.reason.trim().length > 0)).toBe(true);
    expect(BAND_PORTAL_FIELDS.some(({ key }) => key.toLowerCase().includes('status'))).toBe(false);
    expect(BAND_PORTAL_FIELDS.every((field) => field.surface.length > 0)).toBe(true);
  });

  it('keeps member status keys and lifecycle values out of the complete projection', () => {
    const view = mapBandPortalView(
      baseInput({
        chairs: [
          {
            id: 'chair-invited',
            role: 'Drums',
            lineupId: 'lineup-1',
            memberId: 'member-invited',
            memberName: 'Invited Player',
            memberStatus: 'INVITED',
          },
        ],
      }),
    );
    const serialised = JSON.stringify(view);

    expect(serialised).not.toMatch(/"[^"]*status[^"]*"\s*:/i);
    expect(BAND_MEMBER_STATUSES.some((status) => serialised.includes(JSON.stringify(status)))).toBe(false);
    expect(serialised).not.toContain('Invited Player');
  });

  it('maps the viewer answer to plain copy and a response affordance, not a status field', () => {
    const view = mapBandPortalView(baseInput({ self: { memberId: 'member-self', status: 'INVITED', sessionFee: null } }));

    expect(view.self).toEqual({
      responseMessage: 'Can you play this gig?',
      canRespond: true,
      sessionFee: null,
      ownChairIds: [],
      parts: [],
      firstPlayingTime: null,
    });
  });
});

describe('resolveBandLogisticsVisibility (#1070)', () => {
  it('matches the portal projection for fixed built-ins and custom logistics', () => {
    expect(resolveBandLogisticsVisibility('BAND', 'outfits', { value: 'Black suits' }, true))
      .toEqual({ visible: true });
    expect(resolveBandLogisticsVisibility('BAND', 'dressCode', { value: 'Black tie' }, true))
      .toEqual({ visible: false, reason: 'not_shared' });
    expect(resolveBandLogisticsVisibility(
      'BAND',
      'customField1',
      { label: 'Access code', value: '1234', shareWithBand: true },
      true,
    )).toEqual({ visible: true });
    expect(resolveBandLogisticsVisibility(
      'BAND',
      'customField2',
      { label: 'Private note', value: 'Organiser only', shareWithBand: false },
      true,
    )).toEqual({ visible: false, reason: 'not_shared' });
  });

  it('returns the no-players reason before the field-specific sharing verdict', () => {
    expect(resolveBandLogisticsVisibility(
      'BAND',
      'outfits',
      { value: 'Black suits' },
      false,
    )).toEqual({ visible: false, reason: 'no_players_yet' });
  });
});

describe('mapBandPortalView — booking identity', () => {
  it('carries the booking title as-is, never falling back to a customer name', () => {
    const view = mapBandPortalView(baseInput({ booking: { title: null, date: new Date('2027-01-01'), logistics: null } }));
    expect(view.roster.bookingTitle).toBeNull();
  });

  it('serialises the date as ISO', () => {
    const view = mapBandPortalView(baseInput());
    expect(view.roster.bookingDate).toBe('2027-06-12T00:00:00.000Z');
  });
});

describe('mapBandPortalView — venue', () => {
  it('is null when the booking has no venue', () => {
    const view = mapBandPortalView(baseInput({ venue: null }));
    expect(view.roster.venueName).toBeNull();
    expect(view.roster.venueAddress).toBeNull();
    expect(view.roster.venueLatitude).toBeNull();
    expect(view.roster.venueLongitude).toBeNull();
    expect(view.roster.venueParkingInfo).toBeNull();
    expect(view.roster.venueAccessInfo).toBeNull();
  });

  it('carries venue identity, address, coordinates, parking and access without other CRM details', () => {
    const venue = {
      name: 'The Old Barn',
      addressLine1: '1 Barn Lane',
      addressLine2: null,
      city: 'Bath',
      county: 'Somerset',
      postcode: 'BA1 1AA',
      country: 'GB',
      latitude: 51.3813,
      longitude: -2.359,
      parkingInfo: 'Guest parking beside the south entrance.',
      accessInfo: 'Use the step-free entrance on the east side.',
      email: 'venue@example.com',
      phone: '+44 20 1234 5678',
      equipmentAvailable: 'Full PA',
    };
    const view = mapBandPortalView(
      baseInput({
        venue,
      }),
    );
    expect(view.roster.venueName).toBe('The Old Barn');
    expect(view.roster.venueAddress).toEqual({
      line1: '1 Barn Lane',
      line2: null,
      city: 'Bath',
      county: 'Somerset',
      postcode: 'BA1 1AA',
      country: 'GB',
    });
    expect(view.roster.venueLatitude).toBeCloseTo(51.3813, 10);
    expect(view.roster.venueLongitude).toBeCloseTo(-2.359, 10);
    expect(view.roster.venueParkingInfo).toBe('Guest parking beside the south entrance.');
    expect(view.roster.venueAccessInfo).toBe('Use the step-free entrance on the east side.');
    const serialised = JSON.stringify(view);
    expect(serialised).not.toContain(venue.email);
    expect(serialised).not.toContain(venue.phone);
    expect(serialised).not.toContain(venue.equipmentAvailable);
  });

  it('does not project venue or itinerary details when only the organiser is present (#1070)', () => {
    const view = mapBandPortalView(
      baseInput({
        hasBandPlayers: false,
        venue: {
          name: 'The Old Barn',
          addressLine1: '1 Barn Lane',
          addressLine2: null,
          city: 'Bath',
          county: null,
          postcode: 'BA1 1AA',
          country: 'GB',
          latitude: 51.3813,
          longitude: -2.359,
          parkingInfo: 'Use the south car park.',
          accessInfo: 'Use the side entrance.',
        },
        sets: [{ order: 0, label: 'Evening', startTime: '20:00', duration: 90, packageId: 'pkg1' }],
        packages: [{ id: 'pkg1', label: 'Evening', icon: 'guitar', order: 0 }],
        lineups: [{ id: 'lineup1', label: null, packageIds: ['pkg1'] }],
        chairs: [{
          id: 'chair1',
          role: 'Guitar',
          lineupId: 'lineup1',
          memberId: null,
          memberName: null,
          memberStatus: null,
        }],
        booking: {
          title: 'The Hartley Wedding',
          date: new Date('2027-06-12T00:00:00Z'),
          logistics: { outfits: { value: 'Black suits' } },
        },
      }),
    );

    expect(view.roster).toMatchObject({
      venueName: null,
      venueAddress: null,
      sets: [],
      segments: [],
      lineups: [],
      chairs: [],
      logistics: [],
    });
  });
});

describe('mapBandPortalView — roster chairs', () => {
  it('keeps an unfilled part role-only, with no member name', () => {
    const view = mapBandPortalView(
      baseInput({
        chairs: [
          {
            id: 'chair-1',
            role: 'Saxophone',
            lineupId: 'lineup-1',
            memberId: null,
            memberName: null,
            memberStatus: null,
          },
        ],
      }),
    );
    expect(view.roster.chairs).toEqual([
      { id: 'chair-1', role: 'Saxophone', memberName: null, callTimes: [] },
    ]);
  });

  it('shows a confirmed player name but withholds every other assigned name', () => {
    const view = mapBandPortalView(
      baseInput({
        chairs: [
          {
            id: 'chair-added',
            role: 'Keys',
            lineupId: 'lineup-1',
            memberId: 'member-added',
            memberName: 'Casey Added',
            memberStatus: 'ADDED',
          },
          {
            id: 'chair-invited',
            role: 'Drums',
            lineupId: 'lineup-1',
            memberId: 'member-invited',
            memberName: 'Sam Invited',
            memberStatus: 'INVITED',
          },
          {
            id: 'chair-declined',
            role: 'Bass',
            lineupId: 'lineup-1',
            memberId: 'member-declined',
            memberName: 'Riley Declined',
            memberStatus: 'DECLINED',
          },
          {
            id: 'chair-confirmed',
            role: 'Keys',
            lineupId: 'lineup-1',
            memberId: 'member-confirmed',
            memberName: 'Alex Confirmed',
            memberStatus: 'CONFIRMED',
          },
        ],
      }),
    );
    expect(view.roster.chairs.map(({ memberName }) => memberName)).toEqual([null, null, null, 'Alex Confirmed']);
    expect(JSON.stringify(view)).not.toContain('Casey Added');
    expect(JSON.stringify(view)).not.toContain('Sam Invited');
    expect(JSON.stringify(view)).not.toContain('Riley Declined');
  });

  it('never exposes a memberId, sessionFee, or status on a roster chair', () => {
    const view = mapBandPortalView(
      baseInput({
        chairs: [
          {
            id: 'chair-1',
            role: 'Bass',
            lineupId: 'lineup-1',
            memberId: 'member-1',
            memberName: 'Priya',
            memberStatus: 'CONFIRMED',
          },
        ],
      }),
    );
    const keys = Object.keys(view.roster.chairs[0]);
    expect(keys).not.toContain('memberId');
    expect(keys).not.toContain('sessionFee');
    expect(keys).not.toContain('status');
  });

  it('derives call times per chair from its Lineup segments, in package order', () => {
    const view = mapBandPortalView(
      baseInput({
        packages: [{ id: 'pkg-1', label: 'Reception', icon: 'wine', order: 0 }],
        sets: [{ order: 0, label: null, startTime: '18:00', duration: 60, packageId: 'pkg-1' }],
        lineups: [{ id: 'lineup-1', label: null, packageIds: ['pkg-1'] }],
        chairs: [
          {
            id: 'chair-1',
            role: 'Sax',
            lineupId: 'lineup-1',
            memberId: null,
            memberName: null,
            memberStatus: null,
          },
        ],
      }),
    );
    expect(view.roster.chairs[0].callTimes).toEqual([
      { segmentId: 'pkg-1', segmentLabel: 'Reception', startTime: '18:00' },
    ]);
  });

  it('projects lineup headings from package labels and lineup names without exposing member statuses', () => {
    const view = mapBandPortalView(
      baseInput({
        packages: [
          { id: 'pkg-2', label: 'Wedding breakfast', icon: 'food', order: 1 },
          { id: 'pkg-1', label: 'Drinks', icon: 'wine', order: 0 },
        ],
        lineups: [{ id: 'lineup-1', label: 'Trio', packageIds: ['pkg-2', 'pkg-1'] }],
        chairs: [
          {
            id: 'chair-1',
            role: 'Saxophone',
            lineupId: 'lineup-1',
            memberId: 'member-1',
            memberName: 'Confirmed Player',
            memberStatus: 'CONFIRMED',
          },
        ],
      }),
    );

    expect(view.roster.lineups).toEqual([
      {
        id: 'lineup-1',
        label: 'Trio',
        packageLabels: ['Drinks', 'Wedding breakfast'],
        chairIds: ['chair-1'],
      },
    ]);
    expect(JSON.stringify(view)).not.toMatch(/"[^"]*status[^"]*"\s*:/i);
  });
});

describe('mapBandPortalView — self scope', () => {
  it('carries only the token member\'s own fee and plain-language answer', () => {
    const view = mapBandPortalView(baseInput({ self: { memberId: 'member-self', status: 'DECLINED', sessionFee: '200.00' } }));
    expect(view.self.responseMessage).toBe("You said you can't make this one.");
    expect(view.self.canRespond).toBe(false);
    expect(view.self.sessionFee).toBe('200.00');
  });

  it('projects only this player’s parts and finds their first time across played packages', () => {
    const view = mapBandPortalView(
      baseInput({
        packages: [
          { id: 'pkg-evening', label: 'Evening', icon: 'music', order: 0 },
          { id: 'pkg-drinks', label: 'Drinks', icon: 'wine', order: 1 },
          { id: 'pkg-unplayed', label: 'Ceremony', icon: 'music', order: 2 },
        ],
        sets: [
          { order: 0, label: null, startTime: '19:30', duration: 45, packageId: 'pkg-evening' },
          { order: 1, label: null, startTime: '18:00', duration: 30, packageId: 'pkg-drinks' },
          { order: 2, label: null, startTime: '17:00', duration: 30, packageId: 'pkg-unplayed' },
        ],
        lineups: [
          { id: 'lineup-evening', label: null, packageIds: ['pkg-evening'] },
          { id: 'lineup-drinks', label: null, packageIds: ['pkg-drinks'] },
          { id: 'lineup-unused', label: null, packageIds: ['pkg-unplayed'] },
        ],
        chairs: [
          { id: 'chair-guitar', role: 'Guitar', lineupId: 'lineup-evening', memberId: 'member-self', memberName: 'Priya', memberStatus: 'CONFIRMED' },
          { id: 'chair-vocals', role: 'Vocals', lineupId: 'lineup-drinks', memberId: 'member-self', memberName: 'Priya', memberStatus: 'CONFIRMED' },
          { id: 'chair-other', role: 'Drums', lineupId: 'lineup-unused', memberId: 'member-other', memberName: 'Other', memberStatus: 'CONFIRMED' },
        ],
      }),
    );

    expect(view.self.parts).toEqual([
      { role: 'Guitar', packageLabels: ['Evening'] },
      { role: 'Vocals', packageLabels: ['Drinks'] },
    ]);
    expect(view.self.firstPlayingTime).toBe('18:00');
  });

  it('leaves first-playing time unset when the player’s packages have no timed sets', () => {
    const view = mapBandPortalView(
      baseInput({
        packages: [{ id: 'pkg-evening', label: 'Evening', icon: 'music', order: 0 }],
        sets: [{ order: 0, label: null, startTime: null, duration: 45, packageId: 'pkg-evening' }],
        lineups: [{ id: 'lineup-self', label: null, packageIds: ['pkg-evening'] }],
        chairs: [
          { id: 'chair-self', role: 'Guitar', lineupId: 'lineup-self', memberId: 'member-self', memberName: 'Priya', memberStatus: 'CONFIRMED' },
        ],
      }),
    );

    expect(view.self.firstPlayingTime).toBeNull();
  });

  it('lists only this member\'s own chair ids, never another member\'s', () => {
    const view = mapBandPortalView(
      baseInput({
        self: { memberId: 'member-self', status: 'CONFIRMED', sessionFee: null },
        chairs: [
          { id: 'chair-self', role: 'Vocals', lineupId: 'l1', memberId: 'member-self', memberName: 'Me', memberStatus: 'CONFIRMED' },
          { id: 'chair-other', role: 'Guitar', lineupId: 'l1', memberId: 'member-other', memberName: 'Other Person', memberStatus: 'CONFIRMED' },
          { id: 'chair-vacant', role: 'Drums', lineupId: 'l1', memberId: null, memberName: null, memberStatus: null },
        ],
      }),
    );
    expect(view.self.ownChairIds).toEqual(['chair-self']);
  });
});

describe('mapBandPortalView — logistics field wall', () => {
  it('keeps built-ins fixed and appends only custom fields explicitly shared with the band', () => {
    const view = mapBandPortalView(
      baseInput({
        booking: {
          title: null,
          date: new Date('2027-01-01'),
          logistics: {
            arrivalTime: {
              value: '17:00',
              shareWithBand: false,
              shareWithClient: false,
            },
            customField1: {
              label: 'Parking instructions',
              value: 'Use the south gate.',
              shareWithBand: true,
              shareWithClient: false,
            },
            customField2: {
              label: 'Organiser note',
              value: 'Keep this private.',
              shareWithBand: false,
              shareWithClient: true,
            },
            customField3: {
              value: 'Missing label',
              shareWithBand: true,
              shareWithClient: false,
            },
            customField4: {
              label: 'No explicit sharing choice',
              value: 'Keep this private too.',
              shareWithClient: true,
            },
          },
        },
      }),
    );

    expect(view.roster.logistics).toEqual([
      { key: 'arrivalTime', label: 'Arrival time', value: '17:00' },
      { key: 'customField1', label: 'Parking instructions', value: 'Use the south gate.' },
    ]);
  });

  it('crosses only the declared band-facing built-ins, in canonical order', () => {
    const view = mapBandPortalView(
      baseInput({
        booking: {
          title: null,
          date: new Date('2027-01-01'),
          logistics: {
            finishTime: { value: '23:00' },
            arrivalTime: { value: '17:00' },
            dressCode: { value: 'Black Tie' },
            customField: { value: 'ignored' },
          },
        },
      }),
    );
    expect(view.roster.logistics).toEqual([
      { key: 'arrivalTime', label: 'Arrival time', value: '17:00' },
      { key: 'finishTime', label: 'Finish time', value: '23:00' },
    ]);
  });

  it('never crosses dressCode — only the leader\'s own outfits implementation of it', () => {
    const view = mapBandPortalView(
      baseInput({
        booking: {
          title: null,
          date: new Date('2027-01-01'),
          logistics: { dressCode: { value: 'Cocktail' } },
        },
      }),
    );
    expect(view.roster.logistics).toEqual([]);
  });

  it('skips an empty or missing value for a shared key', () => {
    const view = mapBandPortalView(
      baseInput({
        booking: {
          title: null,
          date: new Date('2027-01-01'),
          logistics: { arrivalTime: { value: '' }, soundCheckTime: {} },
        },
      }),
    );
    expect(view.roster.logistics).toEqual([]);
  });

  it('is empty when the booking has no logistics at all', () => {
    const view = mapBandPortalView(baseInput({ booking: { title: null, date: new Date('2027-01-01'), logistics: null } }));
    expect(view.roster.logistics).toEqual([]);
  });
});

describe('mapBandPortalView — no fee leak (ADR-0073)', () => {
  it('never lets another member\'s fee reach the roster, no matter how many chairs/members exist', () => {
    const view = mapBandPortalView(
      baseInput({
        self: { memberId: 'member-self', status: 'CONFIRMED', sessionFee: '150.00' },
        chairs: [
          { id: 'chair-self', role: 'Vocals', lineupId: 'l1', memberId: 'member-self', memberName: 'Me', memberStatus: 'CONFIRMED' },
          { id: 'chair-other-1', role: 'Guitar', lineupId: 'l1', memberId: 'member-other-1', memberName: 'Other One', memberStatus: 'CONFIRMED' },
          { id: 'chair-other-2', role: 'Bass', lineupId: 'l1', memberId: 'member-other-2', memberName: 'Other Two', memberStatus: 'CONFIRMED' },
        ],
      }),
    );
    // The mapper input type has no field for another chair's member's fee at all — this assertion
    // documents that guarantee: the only "sessionFee" string anywhere in the output is self's own.
    const serialised = JSON.stringify(view);
    const feeOccurrences = serialised.match(/"sessionFee":"[^"]*"|"sessionFee":null/g) ?? [];
    expect(feeOccurrences).toEqual(['"sessionFee":"150.00"']);
  });
});
