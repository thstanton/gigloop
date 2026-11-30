import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { MemoryRouter } from 'react-router-dom';
import { BandGigSheet } from './BandGigSheet';
import type {
  BandPortalData,
  BandPortalRosterLineup,
  BandPortalRosterView,
} from '@/types/api';

type ActiveBandPortalData = Extract<BandPortalData, { cancelled: false }>;

const BRANDING: BandPortalData['branding'] = {
  businessName: 'The Aurora Quartet',
  displayName: 'James',
  logoUrl: null,
  brandColour: '#1a1a1a',
  portalTheme: 'LIGHT_MODERN',
  email: 'james@auroraquartet.co.uk',
  phone: '07700 900123',
};

const TRIO_LINEUP = {
  id: 'lineup-trio',
  label: 'Trio',
  packageLabels: ['Drinks Reception', 'Evening Party'],
  chairIds: ['chair-sax', 'chair-drums', 'chair-keys'],
} satisfies BandPortalRosterLineup;

const UNNAMED_TRIO_LINEUP = { ...TRIO_LINEUP, label: null } satisfies BandPortalRosterLineup;

const ACTIVE_DATA: ActiveBandPortalData = {
  cancelled: false,
  branding: BRANDING,
  roster: {
    bookingTitle: "Sophie & Tom's Wedding",
    bookingDate: '2027-06-12T00:00:00.000Z',
    venueName: 'The Old Barn',
    venueAddress: {
      line1: '1 Barn Lane',
      line2: null,
      city: 'Bath',
      county: 'Somerset',
      postcode: 'BA1 1AA',
      country: 'GB',
    },
    venueLatitude: null,
    venueLongitude: null,
    venueParkingInfo: null,
    venueAccessInfo: null,
    sets: [
      { order: 0, label: null, startTime: '17:30', duration: 30, packageId: 'pkg-drinks' },
      { order: 1, label: 'First set', startTime: '19:00', duration: 45, packageId: 'pkg-evening' },
      { order: 2, label: 'Second set', startTime: '20:00', duration: 45, packageId: 'pkg-evening' },
    ],
    segments: [
      { id: 'pkg-drinks', label: 'Drinks Reception', icon: 'wine', order: 0 },
      { id: 'pkg-evening', label: 'Evening Party', icon: 'music', order: 1 },
    ],
    lineups: [{ ...TRIO_LINEUP, id: 'lineup-duo', label: 'Duo', chairIds: ['chair-sax', 'chair-drums'] }],
    chairs: [
      {
        id: 'chair-sax',
        role: 'Saxophone',
        memberName: 'Dave Player',
        callTimes: [
          { segmentId: 'pkg-drinks', segmentLabel: 'Drinks Reception', startTime: '17:30' },
          { segmentId: 'pkg-evening', segmentLabel: 'Evening Party', startTime: '19:00' },
        ],
      },
      {
        id: 'chair-drums',
        role: 'Drums',
        memberName: null,
        callTimes: [{ segmentId: 'pkg-evening', segmentLabel: 'Evening Party', startTime: '19:00' }],
      },
    ],
    logistics: [
      { key: 'arrivalTime', value: '16:30' },
      { key: 'soundCheckTime', value: '17:00' },
      { key: 'finishTime', value: '23:00' },
      { key: 'travelPlan', value: 'Free parking behind the barn — text James on arrival.' },
    ],
  },
  self: {
    responseMessage: "You're confirmed for this gig.",
    canRespond: false,
    sessionFee: '150.00',
    ownChairIds: ['chair-sax'],
    parts: [{ role: 'Saxophone', packageLabels: ['Drinks Reception', 'Evening Party'] }],
    firstPlayingTime: '17:30',
  },
};

// The custom-entry label is part of the upcoming portal projection. Keep it local to this
// story-first fixture rather than widening the API type before the projection is implemented.
const ON_THE_DAY_WITH_CUSTOM_LOGISTICS: Array<
  BandPortalRosterView['logistics'][number] & { label?: string }
> = [
  { key: 'arrivalTime', value: '16:30' },
  { key: 'customField1', label: 'Parking instructions', value: 'Use the south gate.' },
];

const PRIYA_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    segments: ACTIVE_DATA.roster.segments.map((segment) =>
      segment.id === 'pkg-evening' ? { ...segment, label: 'Evening' } : segment,
    ),
    sets: [
      { order: 0, label: 'First set', startTime: '19:30', duration: 45, packageId: 'pkg-evening' },
      { order: 1, label: 'Second set', startTime: '20:15', duration: 45, packageId: 'pkg-evening' },
    ],
    lineups: [
      { id: 'lineup-evening', label: 'Solo', packageLabels: ['Evening'], chairIds: ['chair-guitar'] },
    ],
    chairs: [
      {
        id: 'chair-guitar',
        role: 'Guitar',
        memberName: 'Priya',
        callTimes: [{ segmentId: 'pkg-evening', segmentLabel: 'Evening', startTime: '19:30' }],
      },
    ],
  },
  self: {
    ...ACTIVE_DATA.self,
    ownChairIds: ['chair-guitar'],
    parts: [{ role: 'Guitar', packageLabels: ['Evening'] }],
    firstPlayingTime: '19:30',
  },
};

const INVITED_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    chairs: ACTIVE_DATA.roster.chairs.map((chair) =>
      chair.id === 'chair-sax' ? { ...chair, memberName: null } : chair,
    ),
  },
  self: {
    ...ACTIVE_DATA.self,
    responseMessage: 'Can you play this gig?',
    canRespond: true,
  },
};

const DECLINED_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    chairs: ACTIVE_DATA.roster.chairs.map((chair) =>
      chair.id === 'chair-sax' ? { ...chair, memberName: null } : chair,
    ),
  },
  self: {
    ...ACTIVE_DATA.self,
    responseMessage: "You said you can't make this one.",
    canRespond: false,
    ownChairIds: [],
    parts: [],
    firstPlayingTime: null,
  },
};

const NO_FEE_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  self: { ...ACTIVE_DATA.self, sessionFee: null },
};

const NO_SET_TIMES_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    sets: ACTIVE_DATA.roster.sets.map((set) => ({ ...set, startTime: null })),
    chairs: ACTIVE_DATA.roster.chairs.map((chair) => ({ ...chair, callTimes: [] })),
  },
  self: { ...ACTIVE_DATA.self, firstPlayingTime: null },
};

// These fixtures are already-projected portal views: an unconfirmed player's name is absent from
// `memberName`, and no member status is included in the roster shape.
const MIXED_ANSWERS_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    chairs: [
      ...ACTIVE_DATA.roster.chairs,
      { id: 'chair-keys', role: 'Keys', memberName: 'Jo Keys', callTimes: [] },
    ],
    lineups: [TRIO_LINEUP],
  },
};

const ALL_CONFIRMED_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    chairs: [
      ACTIVE_DATA.roster.chairs[0],
      { ...ACTIVE_DATA.roster.chairs[1], memberName: 'Mila Drums' },
      { id: 'chair-keys', role: 'Keys', memberName: 'Jo Keys', callTimes: [] },
    ],
    lineups: [UNNAMED_TRIO_LINEUP],
  },
};

const VIEWER_INVITED_DATA: ActiveBandPortalData = {
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    chairs: [
      { ...ACTIVE_DATA.roster.chairs[0], memberName: null },
      { ...ACTIVE_DATA.roster.chairs[1], memberName: 'Mila Drums' },
      { id: 'chair-keys', role: 'Keys', memberName: null, callTimes: [] },
    ],
    lineups: [TRIO_LINEUP],
  },
  self: { ...INVITED_DATA.self, ownChairIds: ['chair-sax'] },
};

const venueStoryData = (venue: {
  venueLatitude: number | null;
  venueLongitude: number | null;
  venueParkingInfo: string | null;
  venueAccessInfo: string | null;
}) => ({
  ...ACTIVE_DATA,
  roster: {
    ...ACTIVE_DATA.roster,
    ...venue,
  },
});

const WITH_MAP_DATA = venueStoryData({
  venueLatitude: 51.3813,
  venueLongitude: -2.359,
  venueParkingInfo: 'Guest parking is available beside the south entrance.',
  venueAccessInfo: 'Use the step-free entrance on the east side.',
});

const NO_COORDINATES_DATA = venueStoryData({
  venueLatitude: null,
  venueLongitude: null,
  venueParkingInfo: 'Guest parking is available beside the south entrance.',
  venueAccessInfo: 'Use the step-free entrance on the east side.',
});

const NO_PARKING_OR_ACCESS_DATA = venueStoryData({
  venueLatitude: 51.3813,
  venueLongitude: -2.359,
  venueParkingInfo: null,
  venueAccessInfo: null,
});

const CANCELLED_DATA: BandPortalData = {
  cancelled: true,
  branding: BRANDING,
};

const meta = {
  title: 'Portal/BandGigSheet',
  component: BandGigSheet,
  tags: ['ai-generated'],
  // Only the Preview story's PreviewBanner needs a Router (its "Back to booking" `Link`), but the
  // wrapper is harmless for the rest, so it sits on the shared meta rather than one story.
  decorators: [(Story) => <MemoryRouter><Story /></MemoryRouter>],
  args: {
    data: ACTIVE_DATA,
    token: 'story-token',
    onConfirm: fn(),
    onDecline: fn(),
    pendingResponse: null,
  },
} satisfies Meta<typeof BandGigSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

// Page-level smoke (ADR-0024) — gig identity, running order, grouped roster, logistics, and
// confirmation-gated names render. ACTIVE_DATA has an answered response, so Invited/Confirmed/
// Declined below cover the response bar itself.
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Sophie & Tom's Wedding")).toBeVisible();
    await expect(canvas.getByText('The Old Barn')).toBeVisible();
    await expect(canvas.getByText('The Aurora Quartet invites you to play')).toBeVisible();
    await expect(canvas.getByText("You're down to play")).toBeVisible();
    await expect(canvas.getByText('Drinks Reception & Evening Party · Duo')).toBeVisible();
    await expect(canvas.getByText("Names appear once each player has confirmed.")).toBeVisible();
    await expect(canvas.getByText('You')).toBeVisible();
    await expect(canvas.queryByText('Dave Player')).not.toBeInTheDocument();
    await expect(canvas.getByText('tbc')).toBeVisible();
    await expect(canvas.queryByText('Vacant')).not.toBeInTheDocument();
    await expect(canvas.queryByText('Status')).not.toBeInTheDocument();
    await expect(canvas.queryByText('Your details')).not.toBeInTheDocument();
    await expect(canvas.getByText('Saxophone — Drinks Reception and Evening Party')).toBeVisible();
    await expect(canvas.getByText('First playing at 17:30 · finish 23:00')).toBeVisible();
    await expect(canvas.getByText('Your fee: £150')).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Call sheet' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Add to calendar' })).toBeVisible();
    await expect(canvas.getByText('Arrive')).toBeVisible();
    await expect(canvas.getByText('Soundcheck')).toBeVisible();
    await expect(canvas.getByText('Finish')).toBeVisible();
  },
};

export const OnTheDayWithCustom: Story = {
  name: 'On the day lists built-in details and a shared custom field',
  args: {
    data: {
      ...ACTIVE_DATA,
      roster: {
        ...ACTIVE_DATA.roster,
        logistics: ON_THE_DAY_WITH_CUSTOM_LOGISTICS,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('On the day')).toBeVisible();
    await expect(canvas.getByText('Arrival time')).toBeVisible();
    await expect(canvas.getByText('16:30')).toBeVisible();
    await expect(canvas.getByText('Parking instructions')).toBeVisible();
    await expect(canvas.getByText('Use the south gate.')).toBeVisible();
  },
};

export const MixedAnswers: Story = {
  args: { data: MIXED_ANSWERS_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Drinks Reception & Evening Party · Trio')).toBeVisible();
    await expect(canvas.getByText('You')).toBeVisible();
    await expect(canvas.queryByText('Dave Player')).not.toBeInTheDocument();
    await expect(canvas.getByText('Jo Keys')).toBeVisible();
    await expect(canvas.getByText('tbc')).toBeVisible();
    await expect(canvas.queryByText('Vacant')).not.toBeInTheDocument();
  },
};

export const AllConfirmed: Story = {
  args: { data: ALL_CONFIRMED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Drinks Reception & Evening Party · Trio')).toBeVisible();
    await expect(canvas.getByText('You')).toBeVisible();
    await expect(canvas.queryByText('Dave Player')).not.toBeInTheDocument();
    await expect(canvas.getByText('Mila Drums')).toBeVisible();
    await expect(canvas.getByText('Jo Keys')).toBeVisible();
    await expect(canvas.queryByText('tbc')).not.toBeInTheDocument();
  },
};

export const Invited: Story = {
  args: { data: VIEWER_INVITED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Can you play this gig?')).toBeVisible();
    await expect(canvas.getByRole('button', { name: "Yes, I'm in" })).toBeVisible();
    await expect(canvas.getByRole('button', { name: "I can't make it" })).toBeVisible();
    await expect(canvas.getByText('Drinks Reception & Evening Party · Trio')).toBeVisible();
    await expect(canvas.getByText('You')).toBeVisible();
    await expect(canvas.queryByText('Dave Player')).not.toBeInTheDocument();
    await expect(canvas.getByText('Mila Drums')).toBeVisible();
    await expect(canvas.getAllByText('tbc')).toHaveLength(1);
    await expect(canvas.queryByText('Vacant')).not.toBeInTheDocument();
  },
};

export const NoFee: Story = {
  args: { data: NO_FEE_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You're confirmed for this gig.")).toBeVisible();
    await expect(canvas.getByText('Saxophone — Drinks Reception and Evening Party')).toBeVisible();
    await expect(canvas.queryByText('Your fee: £150')).not.toBeInTheDocument();
  },
};

export const Confirmed: Story = {
  args: { data: PRIYA_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You're confirmed for this gig.")).toBeVisible();
    await expect(canvas.getByText('Guitar — Evening')).toBeVisible();
    await expect(canvas.getByText('First playing at 19:30 · finish 23:00')).toBeVisible();
    await expect(canvas.getByText('Your fee: £150')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: "Yes, I'm in" })).not.toBeInTheDocument();
  },
};

export const Declined: Story = {
  args: { data: DECLINED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You said you can't make this one.")).toBeVisible();
    await expect(canvas.queryByRole('button', { name: "I can't make it" })).not.toBeInTheDocument();
  },
};

export const NoSetTimes: Story = {
  args: { data: NO_SET_TIMES_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Running order')).toBeVisible();
    await expect(canvas.getByText('First set')).toBeVisible();
    await expect(canvas.getByText('Second set')).toBeVisible();
    await expect(canvas.queryByText('First playing at')).not.toBeInTheDocument();
    await expect(canvas.getByText('finish 23:00')).toBeVisible();
    await expect(canvas.queryByText('17:30')).not.toBeInTheDocument();
    await expect(canvas.queryByText('19:00')).not.toBeInTheDocument();
    await expect(canvas.queryByText('20:00')).not.toBeInTheDocument();
  },
};

export const Cancelled: Story = {
  args: { data: CANCELLED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('This gig has been cancelled.')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Add to calendar' })).not.toBeInTheDocument();
    expect(canvas.queryByText('Band')).not.toBeInTheDocument();
    expect(canvas.queryByText('Can you play this gig?')).not.toBeInTheDocument();
  },
};

// #980 — the organiser's admin preview of a dep's own unanswered view: the privacy-filtered
// projection does not reveal the invited player's name, and the response bar is visible but inert.
export const Preview: Story = {
  args: {
    data: INVITED_DATA,
    isPreview: true,
    previewFrom: '/admin/bookings/booking-1',
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText((_, element) => element?.textContent === 'Preview — this is what your player sees'),
    ).toBeVisible();
    await expect(canvas.queryByText('Dave Player')).not.toBeInTheDocument();
    await expect(canvas.getByText('Preview only — response disabled')).toBeVisible();
    await expect(canvas.getByRole('button', { name: "Yes, I'm in" })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: "I can't make it" })).toBeDisabled();
  },
};

/** Venue has coordinates and both practical notes; the portal shows the complete Where section. */
export const WithMap: Story = {
  args: { data: WITH_MAP_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Where', { exact: true })).toBeVisible();
    await expect(canvas.getByText('The Old Barn', { exact: true })).toBeVisible();
    await expect(canvas.getByText('1 Barn Lane, Bath, Somerset, BA1 1AA, GB')).toBeVisible();
    await expect(canvas.getByText('Parking', { exact: true })).toBeVisible();
    await expect(canvas.getByText('Guest parking is available beside the south entrance.')).toBeVisible();
    await expect(canvas.getByText('Access', { exact: true })).toBeVisible();
    await expect(canvas.getByText('Use the step-free entrance on the east side.')).toBeVisible();
    await expect(canvas.getByRole('region', { name: 'Map of The Old Barn' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Open in Maps' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=51.3813%2C-2.359',
    );
  },
};

/** Missing coordinates omit the map while retaining the address and map-launch action. */
export const NoCoordinates: Story = {
  args: { data: NO_COORDINATES_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Where', { exact: true })).toBeVisible();
    await expect(canvas.getByText('1 Barn Lane, Bath, Somerset, BA1 1AA, GB')).toBeVisible();
    await expect(canvas.getByText('Guest parking is available beside the south entrance.')).toBeVisible();
    await expect(canvas.getByText('Use the step-free entrance on the east side.')).toBeVisible();
    await expect(canvas.queryByRole('region', { name: 'Map of The Old Barn' })).not.toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: 'Open in Maps' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=1%20Barn%20Lane%2C%20Bath%2C%20Somerset%2C%20BA1%201AA%2C%20GB',
    );
  },
};

/** Empty parking and access values omit their rows; the venue map and address remain available. */
export const NoParkingOrAccess: Story = {
  args: { data: NO_PARKING_OR_ACCESS_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Where', { exact: true })).toBeVisible();
    await expect(canvas.getByText('The Old Barn', { exact: true })).toBeVisible();
    await expect(canvas.queryByText('Parking', { exact: true })).not.toBeInTheDocument();
    await expect(canvas.queryByText('Access', { exact: true })).not.toBeInTheDocument();
    await expect(canvas.getByRole('region', { name: 'Map of The Old Barn' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Open in Maps' })).toBeVisible();
  },
};
