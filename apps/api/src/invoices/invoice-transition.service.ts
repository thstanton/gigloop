import { BadRequestException, Injectable } from '@nestjs/common';
import type { Invoice } from '@prisma/client';
import { InvoicesRepository } from './invoices.repository';
import { DocumentsService } from '../documents/documents.service';
import { CommunicationsService } from '../communications/communications.service';
import { ChecklistReevaluator } from '../checklist/checklist-reevaluator.service';
import { ChecklistRepository } from '../checklist/checklist.repository';
import { isEmptyDraft, isIssuable, isRepairableIssue, isSendable, isVoidable, isPayable, isPaymentCorrectable, InvoiceForRules } from './invoice-transition-rules';
import type { SendInvoiceDto } from './dto/send-invoice.dto';
import type { IssueInvoiceDto } from './dto/issue-invoice.dto';
import type { MarkSentDto } from './dto/mark-sent.dto';
import type { MarkPaidDto } from './dto/mark-paid.dto';

/**
 * The Invoice fields the transition service derives every side-effect from. Invoice is one
 * polymorphic entity (ADR-0029): exactly one of `bookingId` / `seriesId` is set. Every
 * booking-shaped side-effect — deposit stamp, checklist reset, affected-booking re-evaluation,
 * and number allocation — reads these fields, so a series invoice (`bookingId` null) no-ops the
 * booking-shaped ones *by construction* (ADR-0063).
 */
export type TransitionInvoice = InvoiceForRules & {
  id: string;
  bookingId: string | null;
  seriesId: string | null;
  isDeposit: boolean;
  lineItems: unknown[];
};

/**
 * The single home for an Invoice's lifecycle transitions — issue / send / mark-sent / mark-paid /
 * void — and their side-effects. Owner services (booking, series) fetch the owner-scoped invoice
 * and hand it here; the transition and everything it triggers happen in one place, field-derived,
 * with zero owner-specific callbacks (ADR-0063). It deliberately does *not* own `create` or the
 * create-time "one active invoice" guard — those genuinely differ between owners.
 */
@Injectable()
export class InvoiceTransitionService {
  constructor(
    private invoicesRepo: InvoicesRepository,
    private documents: DocumentsService,
    private comms: CommunicationsService,
    private reeval: ChecklistReevaluator,
    private checklistRepo: ChecklistRepository,
  ) {}

  /**
   * Resolve the issue/due dates for an issue transition. Issue date defaults to today; due date
   * defaults to issue date + the user's payment terms (skipped when terms are 0). Shared by both
   * owners — previously copy-pasted into each owner service.
   */
  private async resolveIssueDates(
    userId: string,
    dto: IssueInvoiceDto,
  ): Promise<{ issueDate: Date; dueDate: Date | null }> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const issueDate = dto.issueDate ? new Date(dto.issueDate) : today;

    let dueDate: Date | null = null;
    if (dto.dueDate) {
      dueDate = new Date(dto.dueDate);
    } else {
      const terms = await this.invoicesRepo.getUserPaymentTerms(userId);
      if (terms > 0) {
        dueDate = new Date(issueDate);
        dueDate.setDate(dueDate.getDate() + terms);
      }
    }
    return { issueDate, dueDate };
  }

  /**
   * Issue a draft invoice: resolve dates, allocate the invoice number + mark ISSUED, generate +
   * store the PDF, and re-evaluate the affected booking. Number allocation is field-derived —
   * a series invoice allocates on its series, a booking invoice on its booking + isDeposit.
   *
   * The write returns the fully-hydrated invoice (same shape as the owner's findOne), so callers
   * return it directly without re-fetching (#591); PDF generation reads it but never mutates it.
   *
   * A non-draft invoice falls to the repair path (#849, ADR-0070): if it is ISSUED with no backing
   * Document — a prior issue committed the number/dates but a downstream PDF/storage failure never
   * produced the artifact — this regenerates only the missing Document and runs the same tail
   * (checklist re-evaluation) the interrupted issue never reached. The number, issue date and due
   * date are never reallocated. Any other non-draft invoice is refused, unchanged.
   *
   * A DRAFT with zero line items is refused outright, before any number is allocated (#851,
   * ADR-0043 amended 2026-08-18) — a drained draft is for the musician to delete or refill, never
   * to issue as a numbered £0.00 document.
   */
  async issueInvoice(userId: string, invoice: TransitionInvoice, dto: IssueInvoiceDto) {
    if (isEmptyDraft(invoice, invoice.lineItems.length)) {
      throw new BadRequestException('Cannot issue an invoice with no line items — add a line, or delete the draft');
    }

    if (!isIssuable(invoice)) {
      // Only an ISSUED invoice can possibly be repairable — skip the Document lookup for
      // SENT/PAID/VOID, where the answer is always "no".
      const hasDocument = invoice.status === 'ISSUED' && !!(await this.documents.findByInvoice(userId, invoice.id));
      if (!isRepairableIssue(invoice, hasDocument)) {
        throw new BadRequestException('Only draft invoices can be issued');
      }
      await this.documents.generateAndStoreInvoicePdf(userId, invoice.id, undefined, invoice.bookingId ?? undefined);
      if (invoice.bookingId) {
        await this.reeval.onBookingChanged(invoice.bookingId);
      }
      return invoice;
    }

    const { issueDate, dueDate } = await this.resolveIssueDates(userId, dto);

    const issued = invoice.seriesId
      ? await this.invoicesRepo.assignSeriesAndMarkIssued(userId, {
          id: invoice.id,
          seriesId: invoice.seriesId,
          issueDate,
          dueDate,
        })
      : await this.invoicesRepo.assignAndMarkIssued(userId, {
          id: invoice.id,
          // Polymorphic invariant (ADR-0029): no seriesId ⇒ bookingId is set.
          bookingId: invoice.bookingId!,
          isDeposit: invoice.isDeposit,
          issueDate,
          dueDate,
        });

    await this.documents.generateAndStoreInvoicePdf(
      userId,
      issued.id,
      issued,
      invoice.bookingId ?? undefined,
    );

    if (invoice.bookingId) {
      await this.reeval.onBookingChanged(invoice.bookingId);
    }

    return issued;
  }

  /**
   * Send or resend an invoice: retrieve the stored PDF and email it to the client.
   *
   * ISSUED invoices transition to SENT after a successful send. Resending a SENT or PAID invoice
   * does not change invoice or checklist state; every send is recorded by CommunicationsService.
   * The PDF is reused from issue time, so what was previewed = what is in Documents = what the
   * client receives.
   */
  async send(userId: string, invoice: TransitionInvoice, dto: SendInvoiceDto): Promise<void> {
    if (!isSendable(invoice)) {
      throw new BadRequestException('Only issued, sent, or paid invoices can be sent');
    }
    const result = await this.documents.getStoredInvoicePdfBuffer(userId, invoice.id);
    if (!result) throw new BadRequestException('Issued invoice has no stored PDF — cannot send');
    await this.comms.sendEmail({
      userId,
      bookingId: invoice.bookingId ?? undefined,
      seriesId: invoice.seriesId ?? undefined,
      contactId: dto.contactId,
      to: dto.to,
      subject: dto.subject,
      body: dto.body,
      templateId: dto.templateId,
      attachments: [{ filename: `${invoice.invoiceNumber ?? 'invoice'}.pdf`, content: result.buffer }],
      documentId: result.documentId ?? undefined,
    });
    if (invoice.status === 'ISSUED') {
      await this.invoicesRepo.markSentById(invoice.id);
    }
  }

  /**
   * Mark an ISSUED invoice as sent without emailing.
   * Number and dates are already set at issue time — this simply transitions to SENT.
   */
  async markSent(invoice: TransitionInvoice, _dto: MarkSentDto): Promise<Invoice> {
    if (invoice.status !== 'ISSUED') {
      throw new BadRequestException('Only issued invoices can be marked as sent');
    }
    return this.invoicesRepo.markSentById(invoice.id);
  }

  /**
   * Mark a SENT invoice as paid, recording the date the payment was *received* (ADR-0068) plus an
   * optional reference — not the moment the button was tapped. The one side-effect is checklist
   * re-evaluation: a PAID deposit or balance invoice auto-completes its `*_received` step (both read
   * the live invoice status; TIM-47 retired the deposit's `depositReceivedAt` write). A series
   * invoice (bookingId null) has no booking to re-evaluate, by construction.
   */
  async markPaid(invoice: TransitionInvoice, dto: MarkPaidDto): Promise<Invoice> {
    if (!isPayable(invoice)) {
      throw new BadRequestException('Only sent invoices can be marked as paid');
    }
    const paidAt = new Date(dto.paidAt);
    const result = await this.invoicesRepo.markPaidBase(invoice.id, paidAt, dto.paymentReference ?? null);
    if (invoice.bookingId) {
      await this.reeval.onBookingChanged(invoice.bookingId);
    }
    return result;
  }

  /**
   * Correct the payment already recorded on a PAID invoice (ADR-0068 / TIM-46): its received date
   * and optional reference. This is *not* a lifecycle transition — the status stays PAID and the
   * document (line items, number, issue/due dates) is untouched; only the correctable money fact
   * changes. No checklist side-effect: the invoice is already PAID, so its `*_received` step is
   * unchanged (TIM-47 retired the deposit's `depositReceivedAt` mirror).
   */
  async correctPayment(invoice: TransitionInvoice, dto: MarkPaidDto): Promise<Invoice> {
    if (!isPaymentCorrectable(invoice)) {
      throw new BadRequestException('Only paid invoices can have their payment corrected');
    }
    const paidAt = new Date(dto.paidAt);
    return this.invoicesRepo.updatePaymentDetails(invoice.id, paidAt, dto.paymentReference ?? null);
  }

  /**
   * Void an invoice. Side-effects are field-derived: for a booking invoice, if no active invoice
   * of the same type remains, reset its create-invoice checklist item, then re-evaluate. A series
   * invoice (bookingId null) touches no checklist, by construction — there is no booking-shaped
   * side-effect for it to have.
   */
  async voidInvoice(invoice: TransitionInvoice): Promise<Invoice> {
    if (!isVoidable(invoice)) {
      if (invoice.status === 'VOID') {
        throw new BadRequestException('Invoice is already VOID');
      }
      throw new BadRequestException('Draft invoices cannot be voided — delete them instead');
    }
    const result = await this.invoicesRepo.voidInvoice(invoice.id);
    if (invoice.bookingId) {
      await this.reopenCreateInvoiceItemIfLast(invoice.bookingId, invoice.isDeposit);
      await this.reeval.onBookingChanged(invoice.bookingId);
    }
    return result;
  }

  /**
   * After voiding a booking invoice, re-open its create-invoice checklist item if no active
   * invoice of that type remains — so the musician is prompted to raise a replacement.
   */
  private async reopenCreateInvoiceItemIfLast(bookingId: string, isDeposit: boolean): Promise<void> {
    const remaining = await this.invoicesRepo.countActiveByType(bookingId, isDeposit);
    if (remaining === 0) {
      const checklistKey = isDeposit ? 'create_deposit_invoice' : 'create_balance_invoice';
      await this.checklistRepo.resetItemByKey(bookingId, checklistKey);
    }
  }
}
