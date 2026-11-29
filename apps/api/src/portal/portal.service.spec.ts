/**
 * Integration tests for PortalService PDF flows — real pdfmake, mocked DB/storage/email.
 * Verifies font loading and PDF generation for signContract and submitMusicForm.
 */
import { PortalService, isPortalVisibleDocument } from './portal.service';
import { DocumentsService } from '../documents/documents.service';
import { StorageService } from '../storage/storage.service';
import { DocumentsRepository } from '../documents/documents.repository';
import { PrismaService } from '../prisma/prisma.service';
import type { Request } from 'express';

// DocumentsService imports pdfmake and configures fonts at module load time.

const userId = 'u1';
const bookingId = 'b1';
const contractId = 'c1';
const token = 'portal-token';

const publicProfile = {
  businessName: 'Test Musician',
  displayName: 'Test Musician',
  email: 'musician@example.com',
  logoUrl: null,
  clientPortalConfig: { brandColour: '#1a1a1a' },
  bio: null,
  phone: null,
  photo: null,
};

function makeDocumentsService(putObjectMock: jest.Mock) {
  const mockPrisma = {
    publicProfile: {
      findUnique: jest.fn().mockResolvedValue(publicProfile),
    },
  } as unknown as PrismaService;

  const mockStorage = {
    putDocument: putObjectMock,
    getPublicUrl: jest.fn().mockReturnValue('https://example.com/doc.pdf'),
  } as unknown as StorageService;

  const mockDocsRepo = {
    findByInvoice: jest.fn().mockResolvedValue(null),
    findSongListForBooking: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({ id: 'd1' }),
    delete: jest.fn(),
  } as unknown as DocumentsRepository;

  return new DocumentsService(mockPrisma, mockDocsRepo, mockStorage);
}

describe('isPortalVisibleDocument', () => {
  const activeContractId = 'c-active';
  // Every case in this block is a booking-owned, non-cancelled scenario — the two trailing args
  // are required (not defaulted) on this portal-facing wrapper (#848), so they are always passed.
  const owned = (doc: Parameters<typeof isPortalVisibleDocument>[0]) =>
    isPortalVisibleDocument(doc, activeContractId, false, true);

  it('shows the active contract document, hides superseded ones', () => {
    expect(owned({ type: 'CONTRACT', contractId: activeContractId })).toBe(true);
    expect(owned({ type: 'CONTRACT', contractId: 'c-old' })).toBe(false);
  });

  it('shows invoice documents only when the invoice is SENT or PAID', () => {
    for (const status of ['SENT', 'PAID']) {
      expect(owned({ type: 'INVOICE', invoice: { status } })).toBe(true);
    }
  });

  it('hides invoice documents for unsent (DRAFT/ISSUED) and VOID invoices', () => {
    for (const status of ['DRAFT', 'ISSUED', 'VOID']) {
      expect(owned({ type: 'INVOICE', invoice: { status } })).toBe(false);
    }
  });

  it('hides an invoice document whose invoice link has been cleared', () => {
    expect(owned({ type: 'INVOICE', invoice: null })).toBe(false);
  });

  it('always shows non-contract, non-invoice documents (e.g. song lists)', () => {
    expect(owned({ type: 'SONG_LIST' })).toBe(true);
  });

  it('never shows UPLOAD documents — they are private musician paperwork (#579)', () => {
    expect(owned({ type: 'UPLOAD' })).toBe(false);
  });

  // #848: the required (not defaulted) 4th arg is what makes a call site fail to compile rather
  // than fail open when it forgets to compute ownership.
  it('hides a document not owned by this booking, whatever its own state', () => {
    expect(isPortalVisibleDocument({ type: 'INVOICE', invoice: { status: 'SENT' } }, activeContractId, false, false)).toBe(
      false,
    );
  });
});

describe('PortalService.signContract (integration)', () => {
  let service: PortalService;
  let markContractSignedMock: jest.Mock;
  let putObjectMock: jest.Mock;

  const booking = {
    id: bookingId,
    userId,
    date: new Date('2026-08-15'),
    title: 'Wedding',
    status: 'PROVISIONAL',
    customer: { name: 'Test Client', greetingName: null },
    venue: { name: 'Test Venue' },
    contracts: [{
      id: contractId,
      status: 'SENT',
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'This is the contract.' }] }] },
    }],
    invoices: [],
    documents: [],
    musicFormConfig: null,
    musicFormResponse: null,
    depositReceivedAt: null,
    packages: [],
    sets: [],
  };

  const emailContext = {
    customerName: 'Test Client', greetingName: 'Test', bookingDate: '2026-08-15',
    venueName: 'Test Venue', bookingFee: '1000.00', setsSchedule: '',
    musicianName: 'Test Musician', musicianEmail: 'musician@example.com',
    portalLink: 'https://example.com/portal/test',
    issueDate: '', invoiceTotal: '', invoiceDueDate: '',
  };

  beforeEach(() => {
    putObjectMock = jest.fn().mockResolvedValue(undefined);
    const documents = makeDocumentsService(putObjectMock);

    markContractSignedMock = jest.fn().mockResolvedValue({ id: contractId, status: 'SIGNED' });

    service = new PortalService(
      { findBookingByToken: jest.fn().mockResolvedValue(booking) } as unknown as import('./portal.repository').PortalRepository,
      { findByUserId: jest.fn().mockResolvedValue(publicProfile) } as unknown as import('../user-profile/public-profile.repository').PublicProfileRepository,
      {} as unknown as import('../songs/songs.repository').SongsRepository,
      {
        findDepositInvoice: jest.fn().mockResolvedValue(null),
        hasPaidDepositInvoice: jest.fn().mockResolvedValue(false),
      } as unknown as import('../invoices/invoices.repository').InvoicesRepository,
      { buildContext: jest.fn().mockResolvedValue(emailContext), send: jest.fn().mockResolvedValue(undefined) } as unknown as import('../mail/mail.service').MailService,
      documents,
      { getPublicUrl: jest.fn() } as unknown as StorageService,
      { onBookingChanged: jest.fn().mockResolvedValue(undefined) } as unknown as import('../checklist/checklist-reevaluator.service').ChecklistReevaluator,
      { markContractSigned: markContractSignedMock } as unknown as import('../bookings/contract.repository').ContractRepository,
      {} as unknown as import('../bookings/music-form-config.repository').MusicFormConfigRepository,
    );
  });

  it('generates a signed contract PDF and calls markContractSigned', async () => {
    const mockReq = { ip: '127.0.0.1' } as Request;
    // Minimal valid 1×1 transparent PNG required — pdfmake decodes signature image
    const sig = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await service.signContract(token, sig, mockReq);

    expect(putObjectMock).toHaveBeenCalledWith(
      expect.stringContaining('contracts/'),
      expect.any(Buffer),
      'application/pdf',
    );
    const [, buffer] = putObjectMock.mock.calls[0];
    expect(buffer.slice(0, 4).toString()).toBe('%PDF');
    expect(buffer.length).toBeGreaterThan(0);

    expect(markContractSignedMock).toHaveBeenCalledWith(contractId, '127.0.0.1', sig);
  });
});

describe('PortalService.submitMusicForm (integration)', () => {
  let service: PortalService;
  let putObjectMock: jest.Mock;

  const bookingData = {
    id: bookingId,
    userId,
    // #533: a submittable form must be published — the gate rejects a draft.
    musicFormConfig: { keyMoments: [], enabledGenres: ['Pop'], publishedAt: new Date() },
    musicFormResponse: null,
  };

  const bookingForSongList = {
    id: bookingId,
    date: new Date('2026-08-15'),
    title: 'Wedding',
    customer: { name: 'Test Client' },
    venue: null,
  };

  const song = { id: 's1', title: 'Perfect', artist: 'Ed Sheeran', genre: 'Pop' };

  const dto = {
    selectedSongIds: ['s1'],
    specialRequests: [],
    notes: undefined,
  };

  beforeEach(() => {
    putObjectMock = jest.fn().mockResolvedValue(undefined);
    const documents = makeDocumentsService(putObjectMock);

    service = new PortalService(
      { findMusicFormDataByToken: jest.fn().mockResolvedValue(bookingData) } as unknown as import('./portal.repository').PortalRepository,
      { findByUserId: jest.fn().mockResolvedValue(publicProfile) } as unknown as import('../user-profile/public-profile.repository').PublicProfileRepository,
      {
        findByIds: jest.fn().mockResolvedValue([song]),
        findAll: jest.fn().mockResolvedValue([song]),
      } as unknown as import('../songs/songs.repository').SongsRepository,
      {} as unknown as import('../invoices/invoices.repository').InvoicesRepository,
      { send: jest.fn().mockResolvedValue(undefined) } as unknown as import('../mail/mail.service').MailService,
      documents,
      { getPublicUrl: jest.fn() } as unknown as StorageService,
      { onBookingChanged: jest.fn().mockResolvedValue(undefined) } as unknown as import('../checklist/checklist-reevaluator.service').ChecklistReevaluator,
      {} as unknown as import('../bookings/contract.repository').ContractRepository,
      {
        upsertMusicFormResponse: jest.fn().mockResolvedValue(undefined),
        findBookingForSongList: jest.fn().mockResolvedValue(bookingForSongList),
      } as unknown as import('../bookings/music-form-config.repository').MusicFormConfigRepository,
    );
  });

  it('generates and stores a song list PDF', async () => {
    await service.submitMusicForm(token, dto);
    // Fire-and-forget uses pdfmake stream internally — wait for event loop to flush
    await new Promise(resolve => setTimeout(resolve, 500));

    expect(putObjectMock).toHaveBeenCalledWith(
      expect.stringContaining('song-lists/'),
      expect.any(Buffer),
      'application/pdf',
    );
    const songListCall = putObjectMock.mock.calls.find(([key]) => key.includes('song-lists'));
    expect(songListCall).toBeDefined();
    const [, buffer] = songListCall!;
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.slice(0, 4).toString()).toBe('%PDF');
  });
});

// #691: notes / freeText come from the unauthenticated portal submit and land in an email sent as
// HTML. Unescaped, anyone with the portal link can inject markup into the musician's inbox.
describe('PortalService.submitMusicForm notification escaping (#691)', () => {
  const keyMoment = { label: 'First Dance', section: 'Ceremony' };

  const bookingData = {
    id: bookingId,
    userId,
    musicFormConfig: { keyMoments: [keyMoment], enabledGenres: ['Pop'], publishedAt: new Date() },
    musicFormResponse: null,
  };

  const bookingForSongList = {
    id: bookingId,
    date: new Date('2026-08-15'),
    title: 'Wedding',
    customer: { name: 'Test Client' },
    venue: null,
  };

  const song = { id: 's1', title: 'Perfect', artist: 'Ed Sheeran', genre: 'Pop' };

  it('escapes notes and freeText in the song-list email body', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const service = new PortalService(
      { findMusicFormDataByToken: jest.fn().mockResolvedValue(bookingData) } as unknown as import('./portal.repository').PortalRepository,
      { findByUserId: jest.fn().mockResolvedValue(publicProfile) } as unknown as import('../user-profile/public-profile.repository').PublicProfileRepository,
      {
        findByIds: jest.fn().mockResolvedValue([song]),
        findAll: jest.fn().mockResolvedValue([song]),
      } as unknown as import('../songs/songs.repository').SongsRepository,
      {} as unknown as import('../invoices/invoices.repository').InvoicesRepository,
      { send } as unknown as import('../mail/mail.service').MailService,
      makeDocumentsService(jest.fn().mockResolvedValue(undefined)),
      { getPublicUrl: jest.fn() } as unknown as StorageService,
      { onBookingChanged: jest.fn().mockResolvedValue(undefined) } as unknown as import('../checklist/checklist-reevaluator.service').ChecklistReevaluator,
      {} as unknown as import('../bookings/contract.repository').ContractRepository,
      {
        upsertMusicFormResponse: jest.fn().mockResolvedValue(undefined),
        findBookingForSongList: jest.fn().mockResolvedValue(bookingForSongList),
      } as unknown as import('../bookings/music-form-config.repository').MusicFormConfigRepository,
    );

    await service.submitMusicForm(token, {
      selectedSongIds: ['s1'],
      specialRequests: [{ key: keyMoment.label, freeText: '<b>freetext</b>' }],
      notes: '<b>notes</b><a href="https://evil.example">click</a>',
    });
    // The notification is fire-and-forget behind PDF generation — let the event loop flush.
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(send).toHaveBeenCalledTimes(1);
    const { body } = send.mock.calls[0][0] as { body: string };
    expect(body).toContain('&lt;b&gt;notes&lt;/b&gt;');
    expect(body).toContain('&lt;b&gt;freetext&lt;/b&gt;');
    expect(body).not.toContain('<b>');
    expect(body).not.toContain('<a href');
    // Escaping must not eat the plain-text line breaks the body relies on.
    expect(body).toContain('<br>');
  });
});

// #579: the portal token stays valid on a cancelled booking, so the signing endpoints themselves —
// not just the CTA — must refuse. Guards the real leak: a stale tab / direct POST signing a
// cancelled gig's contract.
describe('PortalService contract-signing guards on a cancelled booking (#579)', () => {
  function makeService(bookingOver: Record<string, unknown>) {
    const booking = {
      id: bookingId,
      userId,
      status: 'CANCELLED',
      customer: { name: 'Test Client' },
      contracts: [{ id: contractId, status: 'SENT', content: { type: 'doc', content: [] } }],
      ...bookingOver,
    };
    return new PortalService(
      { findBookingByToken: jest.fn().mockResolvedValue(booking) } as unknown as import('./portal.repository').PortalRepository,
      { findByUserId: jest.fn() } as unknown as import('../user-profile/public-profile.repository').PublicProfileRepository,
      {} as unknown as import('../songs/songs.repository').SongsRepository,
      {} as unknown as import('../invoices/invoices.repository').InvoicesRepository,
      { send: jest.fn() } as unknown as import('../mail/mail.service').MailService,
      {} as unknown as DocumentsService,
      {} as unknown as StorageService,
      {} as unknown as import('../checklist/checklist-reevaluator.service').ChecklistReevaluator,
      { markContractSigned: jest.fn() } as unknown as import('../bookings/contract.repository').ContractRepository,
      {} as unknown as import('../bookings/music-form-config.repository').MusicFormConfigRepository,
    );
  }

  it('getContractContent rejects a SENT contract on a cancelled booking', async () => {
    await expect(makeService({}).getContractContent(token)).rejects.toThrow('Contract not found');
  });

  it.each(['SENT', 'SIGNED'])('signContract rejects a %s contract on a cancelled booking', async (status) => {
    const service = makeService({ contracts: [{ id: contractId, status, content: { type: 'doc', content: [] } }] });
    await expect(service.signContract(token, 'sig', { ip: '127.0.0.1' } as Request)).rejects.toThrow(
      'Contract not found',
    );
  });
});

// Regression net for the ADR-0054 refactor (#578): getBookingData's contract + music-form
// visibility outputs must not change when the derivation is routed through the authority.
describe('PortalService.getBookingData (visibility outputs)', () => {
  function makeBookingData(over: Record<string, unknown> = {}) {
    return {
      id: bookingId,
      userId,
      date: new Date('2026-08-15'),
      fee: 1000,
      title: 'Wedding',
      status: 'PROVISIONAL',
      customer: { name: 'Test Client', greetingName: null },
      venue: { name: 'Test Venue' },
      sets: [],
      packages: [],
      invoices: [],
      contracts: [],
      documents: [],
      musicFormConfig: null,
      musicFormResponse: null,
      ...over,
    };
  }

  function makeService(bookingOver: Record<string, unknown> = {}) {
    return new PortalService(
      { findBookingByToken: jest.fn().mockResolvedValue(makeBookingData(bookingOver)) } as unknown as import('./portal.repository').PortalRepository,
      { findByUserId: jest.fn().mockResolvedValue(publicProfile) } as unknown as import('../user-profile/public-profile.repository').PublicProfileRepository,
      {} as unknown as import('../songs/songs.repository').SongsRepository,
      {} as unknown as import('../invoices/invoices.repository').InvoicesRepository,
      {} as unknown as import('../mail/mail.service').MailService,
      {} as unknown as DocumentsService,
      { getPublicUrl: jest.fn().mockReturnValue('https://example.com/doc.pdf') } as unknown as StorageService,
      {} as unknown as import('../checklist/checklist-reevaluator.service').ChecklistReevaluator,
      {} as unknown as import('../bookings/contract.repository').ContractRepository,
      {} as unknown as import('../bookings/music-form-config.repository').MusicFormConfigRepository,
    );
  }

  it.each([
    ['DRAFT', null],
    ['SENT', 'SENT'],
    ['SIGNED', 'SIGNED'],
    ['VOID', null],
  ])('exposes contractStatus for a %s contract as %s', async (status, expected) => {
    const service = makeService({ contracts: [{ id: contractId, status }] });
    const result = await service.getBookingData(token);
    expect(result.contractStatus).toBe(expected);
  });

  it('exposes contractStatus null when there is no contract', async () => {
    const service = makeService({ contracts: [] });
    const result = await service.getBookingData(token);
    expect(result.contractStatus).toBeNull();
  });

  // #533: hasMusicForm gates on *published*, not mere config existence. A draft (unpublished) form
  // reads false — the client sees no link.
  it('sets hasMusicForm true only when the music form config is published', async () => {
    const published = await makeService({
      musicFormConfig: { id: 'mfc1', publishedAt: new Date() },
    }).getBookingData(token);
    const draft = await makeService({
      musicFormConfig: { id: 'mfc1', publishedAt: null },
    }).getBookingData(token);
    const off = await makeService({ musicFormConfig: null }).getBookingData(token);
    expect(published.hasMusicForm).toBe(true);
    expect(draft.hasMusicForm).toBe(false);
    expect(off.hasMusicForm).toBe(false);
  });

  // #579 leak fixes: UPLOAD documents are never client-visible, and a cancelled booking hides the
  // whole contract concern (status, signed download, contract doc row) while keeping other docs.
  function doc(over: Record<string, unknown>) {
    return { id: 'd', storageKey: 'k', createdAt: new Date('2026-07-01'), bookingId, ...over };
  }
  const contractDoc = doc({ id: 'dc', type: 'CONTRACT', contractId: 'c1' });
  const invoiceDoc = doc({
    id: 'di',
    type: 'INVOICE',
    invoice: { status: 'SENT', invoiceNumber: 'INV-1', isDeposit: false },
  });
  const uploadDoc = doc({ id: 'du', type: 'UPLOAD' });

  it('excludes UPLOAD documents from the portal, keeping other visible documents (#579)', async () => {
    const service = makeService({ documents: [uploadDoc, invoiceDoc] });
    const result = await service.getBookingData(token);
    const types = result.documents.map((d) => d.type);
    expect(types).toEqual(['INVOICE']);
  });

  it.each(['SENT', 'SIGNED'])(
    'hides the whole contract concern on a cancelled booking with a %s contract (#579)',
    async (contractStatus) => {
      const service = makeService({
        status: 'CANCELLED',
        contracts: [{ id: 'c1', status: contractStatus }],
        documents: [contractDoc, invoiceDoc],
      });
      const result = await service.getBookingData(token);

      expect(result.contractStatus).toBeNull();
      expect(result.signedContractUrl).toBeNull();
      // Contract doc row is dropped; the unrelated invoice document is untouched.
      expect(result.documents.map((d) => d.type)).toEqual(['INVOICE']);
    },
  );

  it('keeps the contract concern visible on a non-cancelled booking with a SENT contract', async () => {
    const service = makeService({
      status: 'PROVISIONAL',
      contracts: [{ id: 'c1', status: 'SENT' }],
      documents: [contractDoc, invoiceDoc],
    });
    const result = await service.getBookingData(token);

    expect(result.contractStatus).toBe('SENT');
    expect(result.signedContractUrl).toBe('/booking/portal-token/signed-contract');
    expect(result.documents.map((d) => d.type)).toEqual(['CONTRACT', 'INVOICE']);
    expect(result.documents.map((d) => d.url)).toEqual([
      '/booking/portal-token/documents/dc',
      '/booking/portal-token/documents/di',
    ]);
  });

  // ADR-0054 amendment (2026-08-18) / #848: a BookingSeries invoice document has `bookingId: null`
  // and is unioned onto every member booking's admin Documents list, but must never surface on any
  // member booking's portal. This exercises the real getBookingData filter with a document whose
  // bookingId does not match the requested booking — the scenario a future query widening could
  // introduce — rather than only the pure authority in isolation, so a regression here fails a test
  // that touches the actual portal path, not just resolveDocumentVisibility.
  it.each(['SENT', 'PAID'])(
    'excludes a document not owned by this booking from the portal, at any invoice status (%s, #848)',
    async (status) => {
      const seriesInvoiceDoc = doc({
        id: 'dsi',
        type: 'INVOICE',
        bookingId: null,
        invoice: { status, invoiceNumber: 'SI-1', isDeposit: false },
      });
      const service = makeService({ documents: [invoiceDoc, seriesInvoiceDoc] });
      const result = await service.getBookingData(token);
      expect(result.documents.map((d) => d.id)).toEqual(['di']);
    },
  );
});
