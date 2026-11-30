import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { join, dirname } from 'path';
import { existsSync } from 'fs';
import { randomUUID } from 'crypto';
import { createRequire } from 'module';
import type { Document } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { DocumentsRepository } from './documents.repository';
import { buildInvoiceDefinition, type InvoicePdfData } from './invoice-document';
import { buildSongListDefinition, type SongListPdfData } from './song-list-document';
import { buildCallSheetDefinition, type CallSheetDayAnchor, type CallSheetPdfData } from './call-sheet-document';
import { renderTiptapToPdfmake } from '../mail/tiptap-pdfmake';
import { buildDocumentTitle, buildPdfHeader, buildPdfFooter } from './pdf-shared';
import { buildLetterhead, formatAddress, type PostalAddress } from './letterhead';
import type { EmailContext } from '../mail/mail.service';
import { substituteTiptapVariables } from '../mail/tiptap-substitute';
import {
  resolveDocumentVisibility,
  type DocumentPortalVisibilityVerdict,
} from '../portal/portal-visibility';
import { buildRosterView, type BandPortalLogisticsEntry } from '../portal/band-portal-fields';
import { bandPortalVenueSelect, bandPortalChairSelect, bandPortalLineupSelect } from '../portal/band-portal.repository';
import { setSelect, packageSelect } from '../bookings/bookings.repository';
import type { BandMemberStatus } from '../bookings/band-member-status';

// Resolve pdfmake relative to this file so font paths work correctly
// regardless of where the process was started from.
const require_ = createRequire(__filename);
const pdfmake = require_('pdfmake');

function toCallSheetDayAnchor(entry: BandPortalLogisticsEntry): CallSheetDayAnchor | null {
  switch (entry.key) {
    case 'arrivalTime':
      return { label: 'Arrive', startTime: entry.value };
    case 'soundCheckTime':
      return { label: 'Soundcheck', startTime: entry.value };
    case 'finishTime':
      return { label: 'Finish', startTime: entry.value };
    default:
      return null;
  }
}

const fontDir = join(dirname(require_.resolve('pdfmake/package.json')), 'build/fonts/Roboto');
const customFontsDir = join(dirname(__filename), 'fonts');

pdfmake.addFonts({
  Roboto: {
    normal: join(fontDir, 'Roboto-Regular.ttf'),
    bold: join(fontDir, 'Roboto-Medium.ttf'),
    italics: join(fontDir, 'Roboto-Italic.ttf'),
    bolditalics: join(fontDir, 'Roboto-MediumItalic.ttf'),
  },
  PlayfairDisplay: {
    normal: join(customFontsDir, 'PlayfairDisplay-Medium.ttf'),
    bold: join(customFontsDir, 'PlayfairDisplay-SemiBold.ttf'),
    italics: join(customFontsDir, 'PlayfairDisplay-Medium.ttf'),
    bolditalics: join(customFontsDir, 'PlayfairDisplay-SemiBold.ttf'),
  },
  Commissioner: {
    normal: join(customFontsDir, 'Commissioner-Regular.ttf'),
    bold: join(customFontsDir, 'Commissioner-Medium.ttf'),
    italics: join(customFontsDir, 'Commissioner-Regular.ttf'),
    bolditalics: join(customFontsDir, 'Commissioner-Medium.ttf'),
  },
  // Official Google Fonts asset; SIL OFL 1.1 license is bundled alongside the font file.
  MajorMonoDisplay: {
    normal: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
    bold: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
    italics: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
    bolditalics: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
  },
});
pdfmake.setLocalAccessPolicy(() => true);
pdfmake.setUrlAccessPolicy(() => true);

// Fail fast at startup if custom fonts are missing (e.g. not copied to dist/ after build).
// Without this check, missing fonts cause opaque 500s on the first PDF request.
const requiredFonts = [
  join(customFontsDir, 'Commissioner-Regular.ttf'),
  join(customFontsDir, 'Commissioner-Medium.ttf'),
  join(customFontsDir, 'PlayfairDisplay-Medium.ttf'),
  join(customFontsDir, 'PlayfairDisplay-SemiBold.ttf'),
  join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
];
for (const font of requiredFonts) {
  if (!existsSync(font)) {
    throw new Error(`Required PDF font missing: ${font} — run 'nest build' to copy fonts to dist/`);
  }
}

// SSRF guard. Musician logo/photo assets are only ever served from our own R2 public bucket,
// but logoUrl is a user-settable profile field. Without this allowlist a user could set it to an
// internal / link-local / cloud-metadata URL and make the server issue that request while
// embedding the "logo" into a generated PDF. Compare origins so path tricks can't slip through.
export function assertOwnAssetUrl(url: string): void {
  const base = process.env.R2_PUBLIC_URL;
  if (!base) throw new Error('R2_PUBLIC_URL is not configured');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Refusing to fetch asset from an invalid URL`);
  }
  if (parsed.origin !== new URL(base).origin) {
    throw new Error(`Refusing to fetch asset from non-allowlisted host: ${parsed.origin}`);
  }
}

async function fetchAsDataUrl(url: string): Promise<string> {
  assertOwnAssetUrl(url);
  // redirect: 'error' — the origin allowlist only vets the initial URL, so refuse to follow a
  // 3xx that could hop to an internal host. R2 public-object GETs return 200 directly.
  const res = await fetch(url, { redirect: 'error' });
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status} ${url}`);
  const contentType = res.headers.get('content-type') ?? 'image/png';
  if (!contentType.startsWith('image/')) {
    throw new Error(`Refusing to embed non-image asset (content-type: ${contentType})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return `data:${contentType};base64,${buffer.toString('base64')}`;
}

export type DocumentWithUrl = Document & {
  url: string;
  contract?: { status: string } | null;
  invoice?: { status: string } | null;
};

// A document in the admin list, carrying its per-row portal-visibility verdict (ADR-0054 / #580)
// and whether it is a series invoice's document (#848) — the one Document with no owning booking,
// unioned into every member booking's list but discoverable-only (never portal-visible there).
export type DocumentListItem = DocumentWithUrl & {
  portalVisibility: DocumentPortalVisibilityVerdict;
  isSeriesInvoice: boolean;
};

// Minimal shape needed to build PDF data from an already-fetched invoice.
// Accepts Prisma Decimal for amount (hence the any — Number() handles it).
export type PreloadedInvoice = {
  invoiceNumber: string | null;
  issueDate: Date | null;
  dueDate: Date | null;
  isDeposit: boolean;
  bookingId: string | null;
  billToContact: { name: string } & PostalAddress;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lineItems: Array<{ description: string; amount: any; order: number }>;
};

@Injectable()
export class DocumentsService {
  constructor(
    private prisma: PrismaService,
    private repo: DocumentsRepository,
    private storage: StorageService,
  ) {}

  // Documents (unlike public assets) are no longer handed out as bare public R2
  // URLs. The `url` field is an access-controlled app route; the admin frontend
  // fetches it with the Clerk JWT, and the endpoint resolves the real storage
  // URL only after an ownership check (ADR-0059, #654). API-relative — the web
  // client prepends its API base and attaches auth.
  private documentDownloadRoute(id: string): string {
    return `/documents/${id}/download`;
  }

  // Resolve the caller's own document to a fetchable URL. Ownership is enforced
  // in-query by repo.findById(id, userId); another user's id → 404. The URL is a
  // short-TTL presigned GET against the private documents bucket, minted only
  // after the ownership check passes (ADR-0059, #656).
  async resolveDownloadTarget(userId: string, id: string): Promise<{ url: string }> {
    const doc = await this.repo.findById(id, userId);
    if (!doc) throw new NotFoundException('Document not found');
    return { url: await this.storage.getPresignedDownloadUrl(doc.storageKey) };
  }

  // The invoiced deposit for the balance PDF's "less deposit" deduction: the line-item total of the
  // booking's active (non-VOID) deposit invoice, or null when there is none (null gates the whole
  // deduction section off — see buildTotalsSection). Never derived from depositPercentage. A booking
  // may hold several VOID deposits alongside one live one, so the lookup excludes VOID and orders
  // deterministically. See CONTEXT.md → Invoice → "Invoiced deposit — one rule, two consumers".
  private async getDepositTotal(userId: string, bookingId: string): Promise<string | null> {
    const depositInvoice = await this.prisma.invoice.findFirst({
      where: { bookingId, userId, isDeposit: true, status: { not: 'VOID' } },
      orderBy: { createdAt: 'desc' },
      include: { lineItems: true },
    });
    if (!depositInvoice) return null;
    const total = depositInvoice.lineItems.reduce((sum, item) => sum + Number(item.amount), 0);
    return total.toFixed(2);
  }

  // ─── PDF: private ──────────────────────────────────────────────────────────

  private async buildInvoicePdfData(
    userId: string,
    invoiceId: string,
    preloaded?: PreloadedInvoice,
    previewNumber?: string,
  ): Promise<InvoicePdfData> {
    const invoice = preloaded ?? await this.prisma.invoice.findFirst({
      where: { id: invoiceId, userId },
      include: {
        lineItems: { orderBy: { order: 'asc' } },
        billToContact: true,
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    // Uninvoiced drafts have no number yet — show the provisional number it would receive
    // on issue (matches the InvoiceSheet preview), falling back to a placeholder.
    const invoiceNumber = invoice.invoiceNumber ?? previewNumber ?? 'DRAFT';

    const [publicProfile, userProfile] = await Promise.all([
      this.prisma.publicProfile.findUnique({ where: { userId } }),
      this.prisma.userProfile.findUnique({ where: { userId } }),
    ]);

    if (!publicProfile) throw new NotFoundException('Public profile not found');

    const depositTotal = (!invoice.isDeposit && invoice.bookingId)
      ? await this.getDepositTotal(userId, invoice.bookingId)
      : null;

    const brandColour = (publicProfile.clientPortalConfig as { brandColour?: string } | null)?.brandColour ?? '#1a1a1a';
    const letterhead = buildLetterhead(userProfile);

    return {
      businessName: publicProfile.businessName,
      musicianName: publicProfile.displayName ?? publicProfile.businessName,
      email: publicProfile.email ?? '',
      address: letterhead.address,
      bankDetails: letterhead.bankDetails,
      vatNumber: letterhead.vatNumber,
      vatRate: letterhead.vatRate,
      logoUrl: publicProfile.logoUrl ?? null,
      brandColour,

      invoiceNumber,
      issueDate: invoice.issueDate ? invoice.issueDate.toISOString().split('T')[0] : '',
      dueDate: invoice.dueDate ? invoice.dueDate.toISOString().split('T')[0] : null,
      isDeposit: invoice.isDeposit,

      clientName: invoice.billToContact.name,
      // Printed as on file at issue; the stored PDF is never regenerated (ADR-0042, #1096).
      clientAddress: formatAddress(invoice.billToContact),

      lineItems: invoice.lineItems.map((item) => ({
        description: item.description,
        amount: Number(item.amount).toFixed(2),
      })),

      depositTotal,
    };
  }

  private async generatePdfBuffer(data: InvoicePdfData): Promise<Buffer> {
    // pdfmake's Node.js image loader only handles file paths and data URLs,
    // not remote HTTPS URLs. Fetch the logo and convert to a data URL first.
    if (data.logoUrl) {
      data.logoUrl = await fetchAsDataUrl(data.logoUrl);
    }
    const docDef = buildInvoiceDefinition(data);
    return pdfmake.createPdf(docDef).getBuffer() as Promise<Buffer>;
  }

  // ─── PDF: public ───────────────────────────────────────────────────────────

  async generateAndStoreInvoicePdf(
    userId: string,
    invoiceId: string,
    preloaded?: PreloadedInvoice,
    bookingId?: string,
  ): Promise<{ buffer: Buffer; documentId: string }> {
    const data = await this.buildInvoicePdfData(userId, invoiceId, preloaded);
    const buffer = await this.generatePdfBuffer(data);
    // Series invoices have no bookingId — store under a flat per-invoice path.
    const key = bookingId
      ? `invoices/${userId}/${bookingId}/${invoiceId}.pdf`
      : `invoices/${userId}/series/${invoiceId}.pdf`;
    await this.storage.putDocument(key, buffer, 'application/pdf');
    // Replace any existing document record (idempotent on retry)
    const existing = await this.repo.findByInvoice(userId, invoiceId);
    if (existing) await this.repo.delete(existing.id);
    const doc = await this.repo.create(userId, bookingId, 'INVOICE', key, invoiceId);
    return { buffer, documentId: doc.id };
  }

  async generatePreviewPdf(userId: string, invoiceId: string, previewNumber?: string): Promise<Buffer> {
    const data = await this.buildInvoicePdfData(userId, invoiceId, undefined, previewNumber);
    return this.generatePdfBuffer(data);
  }

  /** Retrieve the stored INVOICE Document with its PDF buffer (used when sending an issued invoice). */
  async getStoredInvoicePdfBuffer(userId: string, invoiceId: string): Promise<{ buffer: Buffer; documentId: string } | null> {
    const doc = await this.repo.findByInvoice(userId, invoiceId);
    if (!doc) return null;
    const buffer = await this.storage.getDocument(doc.storageKey);
    return { buffer, documentId: doc.id };
  }

  // ─── Signed contract PDF ───────────────────────────────────────────────────

  async generateAndStoreSignedContractPdf(
    userId: string,
    bookingId: string,
    contractId: string,
    tiptapContent: unknown,
    context: EmailContext,
    musicianName: string,
    customerName: string,
    signatureBase64: string,
    signedAt: Date,
    signedFromIp: string,
  ): Promise<DocumentWithUrl> {
    const substituted = substituteTiptapVariables(tiptapContent, context);
    const contractContent = renderTiptapToPdfmake(substituted);

    const publicProfile = await this.prisma.publicProfile.findUnique({ where: { userId } });
    if (!publicProfile) throw new NotFoundException('Public profile not found');

    const brandColour = (publicProfile.clientPortalConfig as { brandColour?: string } | null)?.brandColour ?? '#1a1a1a';
    let logoDataUrl: string | undefined;
    if (publicProfile.logoUrl) {
      logoDataUrl = await fetchAsDataUrl(publicProfile.logoUrl);
    }

    const signatureDataUrl = signatureBase64.startsWith('data:')
      ? signatureBase64
      : `data:image/png;base64,${signatureBase64}`;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const docDef: any = {
      pageSize: 'A4',
      pageMargins: [54, 48, 54, 60],
      defaultStyle: { font: 'Commissioner', fontSize: 10, color: '#1a1a1a', lineHeight: 1.4 },
      content: [
        ...buildPdfHeader(
          {
            logoUrl: logoDataUrl,
            businessName: publicProfile.businessName,
            email: publicProfile.email ?? undefined,
          },
          brandColour,
        ),
        buildDocumentTitle('Contract'),
        ...contractContent,
        { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 487, y2: 0, lineWidth: 0.5, lineColor: '#e5e5e5' }], margin: [0, 16, 0, 16] },
        { text: 'Electronic Signature', font: 'Commissioner', bold: true, fontSize: 11, margin: [0, 0, 0, 8] },
        { text: `Signed by: ${customerName}`, font: 'Commissioner', margin: [0, 0, 0, 2] },
        { text: `Date: ${signedAt.toISOString().split('T')[0]}`, font: 'Commissioner', margin: [0, 0, 0, 2] },
        { text: `IP address: ${signedFromIp}`, font: 'Commissioner', color: '#666666', margin: [0, 0, 0, 12] },
        { image: signatureDataUrl, width: 200, margin: [0, 0, 0, 4] },
      ],
      footer: buildPdfFooter(),
    };

    const buffer: Buffer = await (pdfmake.createPdf(docDef).getBuffer() as Promise<Buffer>);
    return this.storeSignedContractPdf(userId, bookingId, contractId, buffer);
  }

  // ─── Storage: public ───────────────────────────────────────────────────────

  async storeContractPdf(
    userId: string,
    bookingId: string,
    buffer: Buffer,
  ): Promise<DocumentWithUrl> {
    const key = `contracts/${userId}/${bookingId}.pdf`;
    await this.storage.putDocument(key, buffer, 'application/pdf');
    const doc = await this.repo.create(userId, bookingId, 'CONTRACT', key);
    return { ...doc, url: this.documentDownloadRoute(doc.id) };
  }

  async storeSignedContractPdf(
    userId: string,
    bookingId: string,
    contractId: string,
    buffer: Buffer,
  ): Promise<DocumentWithUrl> {
    const key = `contracts/${userId}/${bookingId}/${contractId}-signed.pdf`;
    await this.storage.putDocument(key, buffer, 'application/pdf');
    const doc = await this.repo.create(userId, bookingId, 'CONTRACT', key, undefined, contractId);
    return { ...doc, url: this.documentDownloadRoute(doc.id) };
  }

  // Unions the booking's own documents with its series invoice's document, if any (#848) — the one
  // Document with no owning booking, listed on every member booking's card because it covers all
  // of them. `ownedByBooking` is computed here, from the document's own `bookingId` against the
  // booking asked about, and threaded into the authority explicitly rather than assumed — the
  // series document is never portal-visible through this (or any member) booking's portal
  // regardless of its invoice's state (ADR-0054 amendment).
  async findByBooking(userId: string, bookingId: string): Promise<DocumentListItem[]> {
    const [docs, ctx] = await Promise.all([
      this.repo.findByBooking(userId, bookingId),
      this.repo.findBookingVisibilityContext(userId, bookingId),
    ]);
    const activeContractId = ctx?.contracts[0]?.id ?? null;
    const bookingCancelled = ctx?.status === 'CANCELLED';
    const seriesDoc = ctx?.seriesId
      ? await this.repo.findActiveSeriesInvoiceDocument(userId, ctx.seriesId)
      : null;
    const allDocs = seriesDoc ? [...docs, seriesDoc] : docs;
    return allDocs.map((d) => ({
      ...d,
      url: this.documentDownloadRoute(d.id),
      isSeriesInvoice: d.bookingId === null,
      // The call-sheet row is the one admin-list document asked about with `audience: 'BAND'`
      // (ADR-0073 §7) — its verdict is a CLIENT concern for every other type.
      portalVisibility: resolveDocumentVisibility(
        d,
        activeContractId,
        d.type === 'CALL_SHEET' ? 'BAND' : 'CLIENT',
        bookingCancelled,
        d.bookingId === bookingId,
      ),
    }));
  }

  async findByInvoice(userId: string, invoiceId: string): Promise<DocumentWithUrl | null> {
    const doc = await this.repo.findByInvoice(userId, invoiceId);
    if (!doc) return null;
    return { ...doc, url: this.documentDownloadRoute(doc.id) };
  }

  async findContractForBooking(userId: string, bookingId: string): Promise<DocumentWithUrl | null> {
    const doc = await this.repo.findContractForBooking(userId, bookingId);
    if (!doc) return null;
    return { ...doc, url: this.documentDownloadRoute(doc.id) };
  }

  // Returns a DocumentListItem — the same verdict-bearing shape findByBooking returns — so both
  // document-producing paths hand the controller one type and it stays a pure mapper (#802).
  // The verdict comes from the ADR-0054 authority rather than a literal: previously the controller
  // asserted `not_shared` itself, which made it a second place deciding what an UPLOAD is worth on
  // the portal. That agreed with the authority, but only until the UPLOAD rule gains a condition.
  //
  // An UPLOAD's verdict is independent of the active contract and the booking's cancelled state,
  // so those are passed as "no context" rather than paying for a read purely to source them — the
  // point is that the authority decides, not that this caller pre-computes.
  async uploadDocument(
    userId: string,
    bookingId: string,
    buffer: Buffer,
    name: string,
  ): Promise<DocumentListItem> {
    const documentId = randomUUID();
    const key = `uploads/${userId}/${bookingId}/${documentId}.pdf`;
    await this.storage.putDocument(key, buffer, 'application/pdf');
    const doc = await this.repo.create(userId, bookingId, 'UPLOAD', key, undefined, undefined, name);
    return {
      ...doc,
      url: this.documentDownloadRoute(doc.id),
      isSeriesInvoice: false,
      portalVisibility: resolveDocumentVisibility(doc, null, 'CLIENT'),
    };
  }

  async deleteDocument(userId: string, id: string): Promise<void> {
    const doc = await this.repo.findById(id, userId);
    if (!doc) throw new NotFoundException('Document not found');
    if (doc.type !== 'UPLOAD') throw new ForbiddenException('System-generated documents cannot be deleted');
    await this.storage.deleteDocument(doc.storageKey);
    await this.repo.delete(id);
  }

  async generateAndStoreSongListPdf(
    userId: string,
    bookingId: string,
    data: SongListPdfData,
  ): Promise<{ buffer: Buffer; url: string }> {
    // pdfmake's Node.js image loader only handles file paths and data URLs, not remote
    // HTTPS URLs — a raw logo URL throws ENOENT. Fetch and convert first, exactly as the
    // invoice/contract generators do. fetchAsDataUrl also applies the SSRF origin guard
    // (assertOwnAssetUrl), so the logo fetch is vetted like the others. (#769)
    if (data.logoUrl) {
      data.logoUrl = await fetchAsDataUrl(data.logoUrl);
    }
    const docDef = buildSongListDefinition(data);
    const buffer: Buffer = await (pdfmake.createPdf(docDef).getBuffer() as Promise<Buffer>);

    const key = `song-lists/${userId}/${bookingId}.pdf`;
    await this.storage.putDocument(key, buffer, 'application/pdf');

    // Replace any existing SONG_LIST document
    const existing = await this.repo.findSongListForBooking(userId, bookingId);
    if (existing) await this.repo.delete(existing.id);

    const doc = await this.repo.create(userId, bookingId, 'SONG_LIST', key);
    return { buffer, url: this.documentDownloadRoute(doc.id) };
  }

  // ─── Call sheet (#893, ADR-0073 §4) ────────────────────────────────────────

  private formatGeneratedAt(date: Date): string {
    return date.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  // Fetched with the same narrow selects the band portal itself uses (`band-portal.repository.ts`)
  // and mapped through `buildRosterView` — the same field wall (`BAND_PORTAL_FIELDS`) — so the call
  // sheet and the portal cannot drift apart (ADR-0073 §1). Only the three whole-booking time
  // anchors are passed into this ticket's running order; B7 adds the rest of the shared logistics
  // block to the printed "On the day" section.
  private async buildCallSheetPdfData(userId: string, bookingId: string): Promise<CallSheetPdfData> {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, userId },
      select: {
        title: true,
        date: true,
        logistics: true,
        venue: { select: bandPortalVenueSelect },
        sets: { select: setSelect, orderBy: { order: 'asc' } },
        packages: { select: packageSelect, orderBy: { order: 'asc' } },
        lineups: { select: bandPortalLineupSelect, orderBy: { createdAt: 'asc' } },
        bandChairs: { select: bandPortalChairSelect, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
      },
    });
    if (!booking) throw new NotFoundException('Booking not found');

    const roster = buildRosterView({
      booking: { title: booking.title, date: booking.date, logistics: booking.logistics },
      venue: booking.venue,
      sets: booking.sets,
      packages: booking.packages,
      lineups: booking.lineups.map((lineup) => ({
        id: lineup.id,
        label: lineup.label,
        packageIds: lineup.packages.map((p) => p.packageId),
      })),
      chairs: booking.bandChairs.map((chair) => ({
        id: chair.id,
        role: chair.role,
        lineupId: chair.lineupId,
        memberId: chair.memberId,
        memberName: chair.member?.contact.name ?? null,
        memberStatus: chair.member ? (chair.member.status as BandMemberStatus) : null,
      })),
    });

    const publicProfile = await this.prisma.publicProfile.findUnique({ where: { userId } });
    if (!publicProfile) throw new NotFoundException('Public profile not found');
    const brandColour = (publicProfile.clientPortalConfig as { brandColour?: string } | null)?.brandColour ?? '#1a1a1a';

    return {
      branding: {
        businessName: publicProfile.businessName,
        musicianName: publicProfile.displayName ?? publicProfile.businessName,
        email: publicProfile.email,
        phone: publicProfile.phone,
        logoUrl: publicProfile.logoUrl,
        brandColour,
      },
      bookingTitle: roster.bookingTitle,
      bookingDate: roster.bookingDate,
      venueName: roster.venueName,
      venueAddress: roster.venueAddress,
      segments: roster.segments,
      sets: roster.sets,
      lineups: roster.lineups,
      chairs: roster.chairs,
      dayAnchors: roster.logistics
        .map(toCallSheetDayAnchor)
        .filter((anchor): anchor is CallSheetDayAnchor => anchor !== null),
      generatedAt: this.formatGeneratedAt(new Date()),
    };
  }

  private async buildCallSheetBuffer(userId: string, bookingId: string): Promise<Buffer> {
    const data = await this.buildCallSheetPdfData(userId, bookingId);
    if (data.branding.logoUrl) {
      data.branding.logoUrl = await fetchAsDataUrl(data.branding.logoUrl);
    }
    const docDef = buildCallSheetDefinition(data);
    return pdfmake.createPdf(docDef).getBuffer() as Promise<Buffer>;
  }

  // The band-portal download (unstored, on demand — ADR-0073 §4): "the link is current by
  // construction". No `Document` row is created here; only a send (`generateAndStoreCallSheetPdf`,
  // #881) does.
  generateCallSheetPdfBuffer(userId: string, bookingId: string): Promise<Buffer> {
    return this.buildCallSheetBuffer(userId, bookingId);
  }

  // The row-on-send capability (#881 calls this): one `Document` of type `CALL_SHEET` per send, no
  // replace-existing — unlike the invoice/song-list generators, a call sheet is never versioned
  // (ADR-0073 §4), so each send is its own row, listed as "Call sheet — sent {date}".
  async generateAndStoreCallSheetPdf(userId: string, bookingId: string): Promise<{ buffer: Buffer; documentId: string }> {
    const buffer = await this.buildCallSheetBuffer(userId, bookingId);
    const key = `call-sheets/${userId}/${bookingId}/${randomUUID()}.pdf`;
    await this.storage.putDocument(key, buffer, 'application/pdf');
    const doc = await this.repo.create(userId, bookingId, 'CALL_SHEET', key);
    return { buffer, documentId: doc.id };
  }

  /** Remove the artifact for an email attempt that failed before delivery. */
  async discardUnsentCallSheet(userId: string, bookingId: string, documentId: string): Promise<void> {
    const doc = await this.repo.findById(documentId, userId);
    if (!doc) throw new NotFoundException('Call sheet document not found');
    this.assertCallSheetBelongsToBooking(doc, bookingId);
    await this.storage.deleteDocument(doc.storageKey);
    await this.repo.delete(doc.id);
  }

  private assertCallSheetBelongsToBooking(doc: Document, bookingId: string): void {
    if (doc.bookingId !== bookingId) throw new NotFoundException('Call sheet document not found');
    if (doc.type !== 'CALL_SHEET') throw new NotFoundException('Call sheet document not found');
  }
}
