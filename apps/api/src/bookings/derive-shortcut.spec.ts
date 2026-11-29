import { deriveShortcut } from './bookings.service';

describe('deriveShortcut', () => {
  it('maps the send_balance_invoice rule to a send_email/balance_invoice_cover shortcut (#586)', () => {
    expect(
      deriveShortcut({ type: 'communicationSent', templateTypes: ['balance_invoice_cover'] }, []),
    ).toEqual({ shortcutType: 'send_email', shortcutTemplateType: 'balance_invoice_cover' });
  });

  it('maps a generic communicationSent rule to its first template type', () => {
    expect(
      deriveShortcut({ type: 'communicationSent', templateTypes: ['quote'] }, []),
    ).toEqual({ shortcutType: 'send_email', shortcutTemplateType: 'quote' });
  });

  describe('contract send template selection (#1000)', () => {
    const contractSendRule = {
      type: 'communicationSent',
      templateTypes: ['contract_cover', 'contract_and_deposit_cover'],
    };

    it('bundles an expected deposit before its send step is complete', () => {
      expect(
        deriveShortcut(contractSendRule, [
          {
            key: 'get_deposit_paid',
            steps: [{ key: 'send_deposit_invoice', state: 'PENDING' }],
          },
        ]),
      ).toEqual({
        shortcutType: 'send_email',
        shortcutTemplateType: 'contract_and_deposit_cover',
      });
    });

    it('uses contract-only after the deposit send step is complete', () => {
      expect(
        deriveShortcut(contractSendRule, [
          {
            key: 'get_deposit_paid',
            steps: [{ key: 'send_deposit_invoice', state: 'COMPLETE' }],
          },
        ]),
      ).toEqual({ shortcutType: 'send_email', shortcutTemplateType: 'contract_cover' });
    });

    it('uses contract-only for a completed legacy deposit-received item', () => {
      expect(
        deriveShortcut(contractSendRule, [{ key: 'deposit_received', state: 'COMPLETE' }]),
      ).toEqual({ shortcutType: 'send_email', shortcutTemplateType: 'contract_cover' });
    });

    it('uses contract-only when there is no deposit checklist item', () => {
      expect(deriveShortcut(contractSendRule, [])).toEqual({
        shortcutType: 'send_email',
        shortcutTemplateType: 'contract_cover',
      });
    });
  });

  it('maps a balance invoicePaid rule to the mark_balance_received shortcut (#653)', () => {
    expect(deriveShortcut({ type: 'invoicePaid', isDeposit: false }, [])).toEqual({
      shortcutType: 'mark_balance_received',
    });
  });

  it('maps a deposit invoicePaid rule to the mark_deposit_received shortcut (#653)', () => {
    expect(deriveShortcut({ type: 'invoicePaid', isDeposit: true }, [])).toEqual({
      shortcutType: 'mark_deposit_received',
    });
  });

  // TIM-47 flipped deposit_received's catalog rule to invoicePaid, but deriveShortcut reads the
  // *row's* stored rule — pre-existing step rows keep `bookingField depositReceivedAt`, which must
  // still resolve to "Mark as paid" or in-flight deposits lose their CTA.
  it('still maps a pre-existing bookingField depositReceivedAt rule to mark_deposit_received', () => {
    expect(
      deriveShortcut({ type: 'bookingField', field: 'depositReceivedAt', operator: 'notNull' }, []),
    ).toEqual({ shortcutType: 'mark_deposit_received' });
  });

  it('maps a per-member final-details rule to the brief_band_member shortcut (#901)', () => {
    expect(
      deriveShortcut({ type: 'bandMemberCommunicationSent', templateTypes: ['band_final_details'] }, []),
    ).toEqual({ shortcutType: 'brief_band_member' });
  });

  it('returns no shortcut for a null rule', () => {
    expect(deriveShortcut(null, [])).toEqual({});
  });
});
