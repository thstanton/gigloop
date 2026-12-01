import { Meta, StoryObj } from '@storybook/react';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { expect } from 'storybook/test';
import { BookingDetailDesktop } from './BookingDetailDesktop';
import type { BookingDetail, Invoice, UserProfile } from '@/types/api';

const meta: Meta<typeof BookingDetailDesktop> = {
  component: BookingDetailDesktop,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

const mockContact = {
  id: 'c1',
  createdAt: '2026-05-01T00:00:00Z',
  updatedAt: '2026-05-01T00:00:00Z',
  name: 'Sarah Johnson',
  greetingName: null,
  email: 'sarah@example.com',
  phone: '555-1234',
  notes: null,
  addressLine1: null,
  addressLine2: null,
  city: null,
  county: null,
  postcode: null,
  country: null,
  latitude: null,
  longitude: null,
  placeId: null,
  travelTimeMinutes: null,
  travelDistanceMetres: null,
  travelTimeCalculatedAt: null,
  travelMode: null,
  parkingInfo: null,
  accessInfo: null,
  equipmentAvailable: null,
  website: null,
  commissionArrangement: null,
  primaryRole: null,
  primaryBandRole: null,
  instruments: [],
  travelNotes: null,
  equipmentNotes: null,
  outfitNotes: null,
  availabilityNotes: null,
};

const mockVenue = {
  ...mockContact,
  id: 'v1',
  name: 'The Grand Ballroom',
  email: 'contact@ballroom.com',
  phone: '555-5678',
  addressLine1: '123 Main St',
  city: 'City',
  country: 'State',
};

const mockBooking: BookingDetail = {
  id: 'b1',
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
  status: 'CONFIRMED',
  eventType: 'WEDDING',
  date: '2026-08-15T18:00:00Z',
  title: 'Wedding Reception',
  fee: '2500',
  notes: null,
  customerId: 'c1',
  customer: mockContact,
  venueId: 'v1',
  venue: mockVenue,
  bookingAgentId: null,
  bookingAgent: null,
  sets: [],
  series: null,
  seriesId: null,
  packages: [],
  portalToken: 'portal-token-123',
  hasMusicFormConfig: false,
  hasMusicFormResponse: false,
  portalVisibility: { contract: null, musicForm: null },
  bandPortalVisibility: { itinerary: { visible: false, reason: 'no_players_yet' }, venue: null, logistics: {} },
  band: { lineups: [], chairs: [], members: [] },
  logistics: null,
  activeContract: null,
};

const mockUserProfile: UserProfile = {
  id: 'user1',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  addressLine1: null,
  addressLine2: null,
  city: null,
  county: null,
  postcode: null,
  country: null,
  latitude: null,
  longitude: null,
  placeId: null,
  travelBaseAddressLine1: null,
  travelBaseAddressLine2: null,
  travelBaseCity: null,
  travelBaseCounty: null,
  travelBasePostcode: null,
  travelBaseCountry: null,
  travelBaseLatitude: null,
  travelBaseLongitude: null,
  travelBasePlaceId: null,
  bankDetails: null,
  vatNumber: 'GB123456789',
  vatRate: 20,
  defaultPaymentTermsDays: 14,
  invoiceNumberSequence: 1,
  invoiceSequenceYear: 2026,
  depositPercentage: 50,
  digestEmailEnabled: false,
  songRequestFormEnabled: false,
  preferences: {},
  onboardingCompletedAt: null,
};

const mockInvoice = (id: string, status: 'VOID' | 'SENT' | 'PAID', number: string): Invoice => ({
  id,
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
  status,
  isDeposit: false,
  invoiceNumber: number,
  issueDate: '2026-06-02T00:00:00Z',
  dueDate: '2026-06-16T00:00:00Z',
  paidAt: status === 'PAID' ? '2026-06-10T00:00:00Z' : null,
  paymentReference: null,
  bookingId: 'b1',
  seriesId: null,
  billToContactId: 'c1',
  billToContact: mockContact,
  lineItems: [
    { id: `${id}-l1`, createdAt: '2026-06-01T00:00:00Z', updatedAt: '2026-06-01T00:00:00Z', description: 'Performance fee', amount: '2500', order: 0, sourceBookingId: null },
  ],
});

export const Confirmed: Story = {
  args: {
    bookingId: 'b1',
  },
  parameters: {
    msw: {
      handlers: [
        http.get('/api/bookings/b1', () => HttpResponse.json(mockBooking)),
        http.get('/api/bookings/b1/checklist', () => HttpResponse.json([])),
        http.get('/api/bookings/b1/communications', () => HttpResponse.json([])),
        http.get('/api/bookings/b1/documents', () => HttpResponse.json([])),
        http.get('/api/bookings/b1/music-form-config', () => HttpResponse.json(null)),
        http.get('/api/bookings/b1/invoices', () => HttpResponse.json([])),
        http.get('/api/me', () => HttpResponse.json(mockUserProfile)),
        http.get('/api/series', () => HttpResponse.json([])),
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('For the day')).toBeVisible();
    await expect(canvas.getByText('People')).toBeVisible();
  },
};

// Visual regression for the two-column collapse: a tall right column (several invoices,
// incl. voided) must NOT push the left column's Notes down with a gap. jsdom can't compute
// grid heights, so this is a Chromatic/visual story — the play only asserts both columns render.
export const VoidedInvoicesTallRight: Story = {
  args: {
    bookingId: 'b1',
  },
  parameters: {
    msw: {
      handlers: [
        http.get('/api/bookings/b1', () => HttpResponse.json({ ...mockBooking, notes: 'Load-in from 4pm via the rear entrance.' })),
        http.get('/api/bookings/b1/checklist', () => HttpResponse.json([])),
        http.get('/api/bookings/b1/communications', () => HttpResponse.json([])),
        http.get('/api/bookings/b1/documents', () => HttpResponse.json([])),
        http.get('/api/bookings/b1/music-form-config', () => HttpResponse.json(null)),
        http.get('/api/bookings/b1/invoices', () =>
          HttpResponse.json([
            mockInvoice('i1', 'VOID', 'INV-001'),
            mockInvoice('i2', 'VOID', 'INV-002'),
            mockInvoice('i3', 'VOID', 'INV-003'),
            mockInvoice('i4', 'SENT', 'INV-004'),
            mockInvoice('i5', 'PAID', 'INV-005'),
          ]),
        ),
        http.get('/api/me', () => HttpResponse.json(mockUserProfile)),
        http.get('/api/series', () => HttpResponse.json([])),
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('For the day')).toBeVisible();
    await expect(canvas.getByText('People')).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Notes' })).toBeVisible();
  },
};
