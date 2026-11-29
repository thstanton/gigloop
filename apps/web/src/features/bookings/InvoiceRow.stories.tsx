import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { MemoryRouter } from 'react-router-dom';
import InvoiceRow from './InvoiceRow';
import type { Invoice } from '@/types/api';

const customer = { id: 'c1', name: 'Jane Smith', email: 'jane@example.com', phone: null, addressLine1: null, addressLine2: null, city: null, county: null, postcode: null, country: null, latitude: null, longitude: null, placeId: null, travelTimeMinutes: null, travelDistanceMetres: null, travelTimeCalculatedAt: null, travelMode: null, notes: null, greetingName: 'Jane', primaryRole: 'CUSTOMER', parkingInfo: null, accessInfo: null, equipmentAvailable: null, website: null, commissionArrangement: null, primaryBandRole: null, instruments: [], travelNotes: null, equipmentNotes: null, outfitNotes: null, availabilityNotes: null, createdAt: '2030-01-01T00:00:00Z', updatedAt: '2030-01-01T00:00:00Z' };

const lineItem = { id: 'li1', createdAt: '2030-04-01T00:00:00Z', updatedAt: '2030-04-01T00:00:00Z', description: 'Performance fee', amount: '1500.00', order: 0, sourceBookingId: null };

const baseInvoice: Invoice = {
  id: 'inv1',
  createdAt: '2030-04-01T10:00:00Z',
  updatedAt: '2030-04-01T10:00:00Z',
  status: 'DRAFT',
  isDeposit: true,
  invoiceNumber: 'INV-001',
  issueDate: '2030-04-01',
  dueDate: '2030-05-01',
  paidAt: null,
  paymentReference: null,
  bookingId: 'b1',
  seriesId: null,
  billToContactId: 'c1',
  billToContact: customer,
  lineItems: [lineItem],
};

const noop = () => {};

// InvoiceRow is presentational (#687): it takes a handlers object + pending map, not 14 flat props.
const defaultPending = {
  isDeletePending: false,
  isVoidPending: false,
  isIssuePending: false,
  isMarkSentPending: false,
  isMarkPaidPending: false,
};

const defaultHandlers = {
  onEdit: noop,
  onPreview: noop,
  onIssue: noop,
  onDelete: noop,
  onSend: noop,
  onMarkSent: noop,
  onMarkPaid: noop,
  onEditPayment: noop,
  onVoid: noop,
};

const meta = {
  component: InvoiceRow,
  tags: ['ai-generated'],
  decorators: [(Story) => React.createElement(MemoryRouter, {}, React.createElement(Story))],
  args: {
    pdfUrl: null,
    pending: defaultPending,
    handlers: defaultHandlers,
  },
} satisfies Meta<typeof InvoiceRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DepositDraft: Story = {
  args: { invoice: { ...baseInvoice, status: 'DRAFT', isDeposit: true, invoiceNumber: null, issueDate: null, dueDate: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Deposit')).toBeVisible();
    await expect(canvas.getByText('Draft')).toBeVisible();
    // Mobile trigger
    await expect(canvas.getByRole('button', { name: 'Actions' })).toBeVisible();
  },
};

export const BalanceDraft: Story = {
  args: { invoice: { ...baseInvoice, status: 'DRAFT', isDeposit: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Balance')).toBeVisible();
    await expect(canvas.getByText('Draft')).toBeVisible();
  },
};

// A series invoice (seriesId set, isDeposit false) labels as "Series invoice", not "Balance" (#687).
export const SeriesInvoice: Story = {
  args: { invoice: { ...baseInvoice, status: 'ISSUED', isDeposit: false, seriesId: 'ser1', bookingId: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Series invoice')).toBeVisible();
    await expect(canvas.queryByText('Balance')).toBeNull();
  },
};

export const DraftIssuing: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'DRAFT', isDeposit: true },
    pending: { ...defaultPending, isIssuePending: true },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Creating…')).toBeVisible();
  },
};

export const IssuedVoiding: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'ISSUED', isDeposit: true },
    pending: { ...defaultPending, isVoidPending: true },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Voiding…')).toBeVisible();
  },
};

export const IssuedMarkingSent: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'ISSUED', isDeposit: true },
    pending: { ...defaultPending, isMarkSentPending: true },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Marking sent…')).toBeVisible();
  },
};

export const SentMarkingPaid: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'SENT' },
    pending: { ...defaultPending, isMarkPaidPending: true },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Marking paid…')).toBeVisible();
  },
};

export const DepositIssued: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'ISSUED', isDeposit: true },
    pdfUrl: 'https://example.com/invoice.pdf',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Deposit')).toBeVisible();
    await expect(canvas.getByText('Issued')).toBeVisible();
    // Send is the primary action for ISSUED
    await expect(canvas.getByRole('button', { name: 'Send' })).toBeVisible();
  },
};

// A prior issue committed the number/dates but a downstream PDF/storage failure left the invoice
// ISSUED with no Document — stranded, un-sendable (#849, ADR-0070). Issue is re-offered to repair
// it; Send and Download are absent since there is nothing yet to send or download.
export const IssuedDocumentMissing: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'ISSUED', isDeposit: true },
    pdfUrl: null,
    handlers: { ...defaultHandlers, onIssue: fn() },
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText('Issued')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Send' })).toBeNull();
    await expect(canvas.queryByRole('button', { name: 'Download' })).toBeNull();
    // Issue has no icon (matching "Create invoice" on a DRAFT row), so it lives in the overflow
    // menu rather than as a primary desktop shortcut.
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }), { pointerEventsCheck: 0 });
    await userEvent.click(await within(document.body).findByText('Issue'), { pointerEventsCheck: 0 });
    await expect(args.handlers.onIssue).toHaveBeenCalledWith(args.invoice);
  },
};

export const IssuedWithPdf: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'ISSUED' },
    pdfUrl: 'https://example.com/invoice.pdf',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Issued')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Send' })).toBeVisible();
  },
};

export const Sent: Story = {
  args: { invoice: { ...baseInvoice, status: 'SENT' } },
  play: async ({ canvas }) => {
    // Desktop primary shortcut for SENT = Mark as paid
    await expect(canvas.getByRole('button', { name: 'Mark as paid' })).toBeVisible();
  },
};

export const SentWithPdf: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'SENT' },
    pdfUrl: 'https://example.com/invoice.pdf',
  },
  play: async ({ canvas }) => {
    // Download is secondary (not primary shortcut) for SENT — primary remains Mark as paid
    await expect(canvas.getByRole('button', { name: 'Mark as paid' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'More actions' })).toBeVisible();
  },
};

export const SentResend: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'SENT' },
    pdfUrl: 'https://example.com/invoice.pdf',
    handlers: { ...defaultHandlers, onSend: fn() },
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }), { pointerEventsCheck: 0 });
    await userEvent.click(await within(document.body).findByText('Resend'), { pointerEventsCheck: 0 });
    await expect(args.handlers.onSend).toHaveBeenCalledWith(args.invoice);
  },
};

export const SentOverdue: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'SENT', dueDate: '2029-01-01' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Overdue')).toBeVisible();
  },
};

export const IssuedPastDueNotOverdue: Story = {
  args: {
    // ISSUED past its due date should NOT show as overdue — overdue only applies to SENT
    invoice: { ...baseInvoice, status: 'ISSUED', dueDate: '2029-01-01' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Issued')).toBeVisible();
  },
};

export const Paid: Story = {
  args: {
    invoice: { ...baseInvoice, status: 'PAID', paidAt: '2030-05-02T10:00:00Z', paymentReference: 'BACS-4417' },
    pdfUrl: 'https://example.com/invoice.pdf',
    handlers: { ...defaultHandlers, onEditPayment: fn() },
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText('Paid')).toBeVisible();
    // The recorded money facts are visible on the paid invoice (ADR-0068).
    await expect(canvas.getByText('Date received')).toBeVisible();
    await expect(canvas.getByText('BACS-4417')).toBeVisible();
    // The Edit affordance re-opens the record dialog to correct the payment (TIM-46).
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
    await expect(args.handlers.onEditPayment).toHaveBeenCalledWith(args.invoice);
    // Download is primary action for PAID with pdfUrl
    await expect(canvas.getByRole('button', { name: 'Download' })).toBeVisible();
  },
};

export const Voided: Story = {
  args: { invoice: { ...baseInvoice, status: 'VOID' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Void')).toBeVisible();
  },
};
