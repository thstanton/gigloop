import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { MemoryRouter } from 'react-router-dom';
import ContractCard from './ContractCard';
import type { BookingDetail, Document } from '@/types/api';

const baseBooking: BookingDetail = {
  id: 'b1',
  createdAt: '2030-04-01T10:00:00Z',
  updatedAt: '2030-04-01T10:00:00Z',
  status: 'CONFIRMED',
  eventType: 'WEDDING',
  date: '2030-09-15T15:00:00Z',
  title: 'Smith Wedding',
  fee: '2000.00',
  notes: null,
  customerId: 'c1',
  customer: { id: 'c1', name: 'Jane Smith', email: 'jane@example.com', phone: null, addressLine1: null, addressLine2: null, city: null, county: null, postcode: null, country: null, latitude: null, longitude: null, placeId: null, travelTimeMinutes: null, travelDistanceMetres: null, travelTimeCalculatedAt: null, travelMode: null, notes: null, greetingName: 'Jane', primaryRole: 'CUSTOMER', parkingInfo: null, accessInfo: null, equipmentAvailable: null, website: null, commissionArrangement: null, primaryBandRole: null, instruments: [], travelNotes: null, equipmentNotes: null, outfitNotes: null, availabilityNotes: null, createdAt: '2030-01-01T00:00:00Z', updatedAt: '2030-01-01T00:00:00Z' },
  venueId: null,
  venue: null,
  bookingAgentId: null,
  bookingAgent: null,
  sets: [],
  packages: [],
  activeContract: null,
  portalToken: 'tok_abc',
  hasMusicFormConfig: false,
  hasMusicFormResponse: false,
  portalVisibility: { contract: null, musicForm: null },
  bandPortalVisibility: { itinerary: { visible: false, reason: 'no_players_yet' }, venue: null, logistics: {} },
  band: { lineups: [], chairs: [], members: [] },
  seriesId: null,
  series: null,
  logistics: null,
};

const contractDoc: Document = {
  id: 'd1',
  createdAt: '2030-04-02T10:00:00Z',
  type: 'CONTRACT',
  url: 'https://example.com/contract.pdf',
  invoiceId: null,
  contractStatus: 'SIGNED',
  name: null,
  isSeriesInvoice: false,
  portalVisibility: { visible: true },
};

const noop = () => {};

const meta = {
  component: ContractCard,
  tags: ['ai-generated'],
  decorators: [(Story) => React.createElement(MemoryRouter, {}, React.createElement(Story))],
  args: {
    isCreating: false,
    isVoidingContract: false,
    isDeletingContract: false,
    onCreateContract: noop,
    onEdit: noop,
    onPreview: noop,
    onSend: noop,
    onResend: fn(),
    contractShortcutType: 'contract_cover',
    onVoid: noop,
    onDelete: noop,
    documents: [],
  },
} satisfies Meta<typeof ContractCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: { booking: { ...baseBooking, activeContract: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No contracts yet')).toBeVisible();
    await expect(canvas.getByText('Create contract')).toBeVisible();
  },
};

export const Draft: Story = {
  args: {
    booking: {
      ...baseBooking,
      activeContract: {
        id: 'con1',
        createdAt: '2030-04-02T10:00:00Z',
        updatedAt: '2030-04-02T10:00:00Z',
        status: 'DRAFT',
        content: {},
        signedAt: null,
      },
      portalVisibility: { contract: { visible: false, reason: 'until_sent' }, musicForm: null },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Draft')).toBeVisible();
    await expect(canvas.getByLabelText('Actions')).toBeVisible();
    await expect(canvas.getByLabelText('Send')).toBeVisible();
    await expect(canvas.getByText('Not visible until sent')).toBeVisible();
  },
};

export const Sent: Story = {
  args: {
    onResend: fn(),
    booking: {
      ...baseBooking,
      activeContract: {
        id: 'con1',
        createdAt: '2030-04-02T10:00:00Z',
        updatedAt: '2030-04-03T10:00:00Z',
        status: 'SENT',
        content: {},
        signedAt: null,
      },
      portalVisibility: { contract: { visible: true }, musicForm: null },
    },
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText('Sent')).toBeVisible();
    await expect(canvas.getByText('Visible on Client Portal')).toBeVisible();
    await expect(canvas.getByLabelText('More actions')).toBeVisible();
    await userEvent.click(canvas.getByLabelText('More actions'));
    const menu = within(document.body);
    await expect(await menu.findByText('Preview')).toBeVisible();
    await userEvent.click(await menu.findByText('Resend'));
    await expect(args.onResend).toHaveBeenCalledWith('contract_cover');
  },
};

export const Signed: Story = {
  args: {
    onResend: fn(),
    booking: {
      ...baseBooking,
      activeContract: {
        id: 'con1',
        createdAt: '2030-04-02T10:00:00Z',
        updatedAt: '2030-04-04T10:00:00Z',
        status: 'SIGNED',
        content: {},
        signedAt: '2030-04-04T10:00:00Z',
      },
    },
    documents: [contractDoc],
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText('Signed')).toBeVisible();
    await expect(canvas.getByLabelText('More actions')).toBeVisible();
    await userEvent.click(canvas.getByLabelText('More actions'));
    const menu = within(document.body);
    await expect(await menu.findByText('Preview')).toBeVisible();
    await userEvent.click(await menu.findByText('Resend'));
    await expect(args.onResend).toHaveBeenCalledWith('contract_received');
  },
};

export const Void: Story = {
  args: {
    booking: {
      ...baseBooking,
      activeContract: {
        id: 'con1',
        createdAt: '2030-04-02T10:00:00Z',
        updatedAt: '2030-04-05T10:00:00Z',
        status: 'VOID',
        content: {},
        signedAt: null,
      },
    },
  },
  play: async ({ canvas }) => {
    const voidPill = canvas.getByText('Void');
    await expect(voidPill).toBeVisible();
    // #1004: VOID's label uses the darker text-void token, not text-muted — text-muted
    // composited over VOID's own bg-muted/20 wash fails AA contrast.
    await expect(voidPill).toHaveClass('text-void');
    await expect(canvas.getByText('Create contract')).toBeVisible();
    await expect(canvas.queryByLabelText('Actions')).not.toBeInTheDocument();
    await expect(canvas.queryByLabelText('More actions')).not.toBeInTheDocument();
  },
};

export const ConfirmVoidSignedFlow: Story = {
  args: {
    booking: {
      ...baseBooking,
      activeContract: {
        id: 'con1',
        createdAt: '2030-04-02T10:00:00Z',
        updatedAt: '2030-04-04T10:00:00Z',
        status: 'SIGNED',
        content: {},
        signedAt: '2030-04-04T10:00:00Z',
      },
    },
    documents: [contractDoc],
  },
  play: async ({ canvas }) => {
    const moreBtn = canvas.getByLabelText('More actions');
    await userEvent.click(moreBtn);
    const voidMenuItem = await within(document.body).findByText('Void');
    await userEvent.click(voidMenuItem);
    await expect(within(document.body).getByText('Void signed contract?')).toBeVisible();
  },
};
