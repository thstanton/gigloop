import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { MemoryRouter } from 'react-router-dom';
import { BandGigSheet } from './BandGigSheet';
import type { BandPortalData, BandPortalRosterLineup } from '@/types/api';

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
      { key: 'travelPlan', value: 'Free parking behind the barn — text James on arrival.' },
    ],
  },
  self: {
    responseMessage: "You've confirmed you're playing this gig.",
    canRespond: false,
    sessionFee: '150.00',
    ownChairIds: ['chair-sax'],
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
    responseMessage: 'Are you in for this gig?',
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
    responseMessage: "You've declined this gig.",
    canRespond: false,
    ownChairIds: [],
  },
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
// confirmation-gated names render. ACTIVE_DATA has an answered response, so Unanswered/Confirmed/
// Declined below cover the response bar itself.
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Sophie & Tom's Wedding")).toBeVisible();
    await expect(canvas.getByText('The Old Barn')).toBeVisible();
    await expect(canvas.getByText('Drinks Reception & Evening Party · Duo')).toBeVisible();
    await expect(canvas.getByText("Names appear once each player has confirmed.")).toBeVisible();
    await expect(canvas.getByText('You')).toBeVisible();
    await expect(canvas.queryByText('Dave Player')).not.toBeInTheDocument();
    await expect(canvas.getByText('tbc')).toBeVisible();
    await expect(canvas.queryByText('Vacant')).not.toBeInTheDocument();
    await expect(canvas.queryByText('Status')).not.toBeInTheDocument();
    await expect(canvas.getByText('£150.00')).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Download call sheet/i })).toBeVisible();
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

export const ViewerInvited: Story = {
  args: { data: VIEWER_INVITED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Are you in for this gig?')).toBeVisible();
    await expect(canvas.getByText('Drinks Reception & Evening Party · Trio')).toBeVisible();
    await expect(canvas.getByText('You')).toBeVisible();
    await expect(canvas.queryByText('Dave Player')).not.toBeInTheDocument();
    await expect(canvas.getByText('Mila Drums')).toBeVisible();
    await expect(canvas.getAllByText('tbc')).toHaveLength(1);
    await expect(canvas.queryByText('Vacant')).not.toBeInTheDocument();
  },
};

// #892's story task: the sticky response bar in its three states.
export const Unanswered: Story = {
  args: { data: INVITED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Are you in for this gig?')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Confirm' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Decline' })).toBeVisible();
  },
};

export const Confirmed: Story = {
  args: { data: ACTIVE_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You've confirmed you're playing this gig.")).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
  },
};

export const Declined: Story = {
  args: { data: DECLINED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You've declined this gig.")).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
  },
};

export const Cancelled: Story = {
  args: { data: CANCELLED_DATA },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('This gig has been cancelled.')).toBeVisible();
    expect(canvas.queryByText('Band')).not.toBeInTheDocument();
    expect(canvas.queryByText('Are you in for this gig?')).not.toBeInTheDocument();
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
    await expect(canvas.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Decline' })).toBeDisabled();
  },
};
