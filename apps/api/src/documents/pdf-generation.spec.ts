import { join, dirname } from 'path';
import { createRequire } from 'module';
import { writeFile } from 'fs/promises';
import { buildInvoiceDefinition, type InvoicePdfData } from './invoice-document';
import { buildSongListDefinition, type SongListPdfData } from './song-list-document';
import { buildCallSheetDefinition, type CallSheetPdfData } from './call-sheet-document';
import { callSheetWeddingFixture } from './call-sheet-wedding.fixture';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pdfmake: any;

beforeAll(() => {
  const require_ = createRequire(__filename);
  pdfmake = require_('pdfmake');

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
    MajorMonoDisplay: {
      normal: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
      bold: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
      italics: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
      bolditalics: join(customFontsDir, 'MajorMonoDisplay-Regular.ttf'),
    },
  });
  pdfmake.setLocalAccessPolicy(() => true);
});

const invoiceData: InvoicePdfData = {
  businessName: 'Test Musician',
  musicianName: 'Test Musician',
  email: 'test@example.com',
  address: null,
  bankDetails: null,
  vatNumber: null,
  vatRate: null,
  logoUrl: null,
  brandColour: '#1a1a1a',
  invoiceNumber: 'INV-001',
  issueDate: '2024-01-01',
  dueDate: null,
  isDeposit: false,
  clientName: 'Test Client',
  clientAddress: null,
  lineItems: [{ description: 'Wedding performance', amount: '1500.00' }],
  depositTotal: null,
};

const songListData: SongListPdfData = {
  musicianName: 'Test Musician',
  businessName: 'Test Musician',
  email: 'test@example.com',
  brandColour: '#1a1a1a',
  customerName: 'Test Client',
  bookingDate: '2024-06-01',
  venueName: null,
  specialRequests: [],
  selectedSongs: [
    { id: 's1', title: 'Perfect', artist: 'Ed Sheeran', genre: 'Pop' },
  ],
  notes: null,
  submittedAt: '2024-05-01 10:00:00 UTC',
};

describe('PDF generation', () => {
  it('generates invoice PDF using Commissioner + PlayfairDisplay fonts', async () => {
    const docDef = buildInvoiceDefinition(invoiceData);
    const buffer: Buffer = await pdfmake.createPdf(docDef).getBuffer();
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('generates song list PDF using Commissioner + PlayfairDisplay fonts', async () => {
    const docDef = buildSongListDefinition(songListData);
    const buffer: Buffer = await pdfmake.createPdf(docDef).getBuffer();
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('generates deposit invoice PDF', async () => {
    const depositData: InvoicePdfData = {
      ...invoiceData,
      invoiceNumber: 'DEP-001',
      isDeposit: true,
    };
    const docDef = buildInvoiceDefinition(depositData);
    const buffer: Buffer = await pdfmake.createPdf(docDef).getBuffer();
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('generates call sheet PDF using Commissioner font', async () => {
    const docDef = buildCallSheetDefinition(callSheetWeddingFixture);
    const buffer: Buffer = await pdfmake.createPdf(docDef).getBuffer();
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
    // Opt-in scratchpad output for the artboard review gate; normal test runs remain side-effect free.
    const reviewPath = process.env.CALL_SHEET_REVIEW_PDF_PATH;
    if (reviewPath) await writeFile(reviewPath, buffer);
  });
});

// Recursively collect every `text` string in a pdfmake definition node, so a rendered row can be
// asserted without a fragile positional path into the content tree.
function collectText(node: unknown): string[] {
  if (typeof node === 'string') return [];
  if (Array.isArray(node)) return node.flatMap(collectText);
  if (node && typeof node === 'object') {
    const n = node as Record<string, unknown>;
    const here = typeof n.text === 'string' ? [n.text] : [];
    return [...here, ...Object.values(n).flatMap(collectText)];
  }
  return [];
}

// The render-time consumer of the invoiced-deposit rule (CONTEXT.md → Invoice → "Invoiced deposit —
// one rule, two consumers"): the "less deposit" deduction is driven by depositTotal, which the
// service derives from the active (non-VOID) deposit invoice. buildInvoiceDefinition is pure, so the
// deduction row and its gating are tested directly here.
describe('balance invoice deposit deduction', () => {
  it('renders a "Less deposit" row and the reduced balance when a deposit was invoiced', () => {
    const def = buildInvoiceDefinition({ ...invoiceData, depositTotal: '150.00' });
    const texts = collectText(def.content);
    expect(texts).toContain('Less deposit');
    expect(texts).toContain('-£150.00');
    expect(texts).toContain('£1350.00'); // 1500 subtotal − 150 deposit = 1350 balance due
  });

  it('renders no deduction row when there is no deposit (depositTotal null)', () => {
    const def = buildInvoiceDefinition({ ...invoiceData, depositTotal: null });
    const texts = collectText(def.content);
    expect(texts).not.toContain('Less deposit');
    expect(texts).toContain('£1500.00'); // full total due, no deduction
  });
});

// The letterhead is assembled by the shared buildPdfHeader, so a field can be present on
// InvoicePdfData, computed by the service, and still never reach the page if the call site stops
// passing it — which is exactly how the business address and VAT number were silently dropped in the
// PDF redesign (0e170b6). These assert the rendered rows, not the call signature.
describe('invoice letterhead', () => {
  const withLetterhead: InvoicePdfData = {
    ...invoiceData,
    address: '12 Example Street\nSuite 4\nLondon\nSW1A 1AA',
    vatNumber: 'GB123456789',
  };

  it('renders every business address line', () => {
    const texts = collectText(buildInvoiceDefinition(withLetterhead).content);
    expect(texts).toContain('12 Example Street');
    expect(texts).toContain('Suite 4');
    expect(texts).toContain('London');
    expect(texts).toContain('SW1A 1AA');
  });

  it('renders the VAT registration number', () => {
    const texts = collectText(buildInvoiceDefinition(withLetterhead).content);
    expect(texts).toContain('VAT: GB123456789');
  });

  it('omits both rows when the profile has neither', () => {
    const texts = collectText(buildInvoiceDefinition(invoiceData).content);
    expect(texts).not.toContain('12 Example Street');
    expect(texts.some((t) => t.startsWith('VAT: '))).toBe(false);
  });
});

// #1096: the Bill to block prints the bill-to contact's address (pre-formatted by formatAddress)
// one line per row under the name, and nothing extra when there is none.
describe('invoice bill-to address', () => {
  function billToTexts(data: InvoicePdfData): string[] {
    const texts = collectText(buildInvoiceDefinition(data).content);
    return texts.slice(texts.indexOf('Bill to') + 1, texts.indexOf('Description'));
  }

  it('renders the name, then each address line in order', () => {
    const data = { ...invoiceData, clientAddress: '5 High Street\nBath\nSomerset\nBA1 1AA\nIE' };
    expect(billToTexts(data)).toEqual(['Test Client', '5 High Street', 'Bath', 'Somerset', 'BA1 1AA', 'IE']);
  });

  it('renders only the name when the contact has no address', () => {
    expect(billToTexts(invoiceData)).toEqual(['Test Client']);
  });
});

describe('call sheet document definition shape', () => {
  it('uses A4 portrait and places its two-column day/players block before Contact', () => {
    const definition = buildCallSheetDefinition(callSheetWeddingFixture);
    const content = definition.content as unknown as Array<Record<string, unknown>>;
    const twoColumnBlock = content.find((item) => {
      const labels = collectText(item);
      return labels.includes('RUNNING ORDER') && labels.includes("WHO'S PLAYING");
    });
    const allText = collectText(content);

    expect(definition.pageSize).toBe('A4');
    expect((twoColumnBlock?.columns as unknown[] | undefined)).toHaveLength(2);
    expect(allText.indexOf('RUNNING ORDER')).toBeLessThan(allText.indexOf("WHO'S PLAYING"));
    expect(allText.indexOf("WHO'S PLAYING")).toBeLessThan(allText.indexOf('CONTACT'));
  });

  it('prints package-grouped running order and lineup headings with the roster columns', () => {
    const allText = collectText(buildCallSheetDefinition(callSheetWeddingFixture).content);

    expect(allText).toContain('TIME');
    expect(allText).toContain('ITEM');
    expect(allText).toContain('PART');
    expect(allText).toContain('PLAYER');
    expect(allText).toContain('First playing');
    expect(allText).toContain('Drinks & Wedding breakfast · Trio');
    expect(allText).toContain('20:00');
    expect(allText).toContain('Saturday 14 November');
    expect(allText).not.toContain('— as above');
  });

  it('prints one earliest scheduled time per lineup, shared across every part row', () => {
    const allText = collectText(buildCallSheetDefinition(callSheetWeddingFixture).content);

    expect(allText.filter((text) => text === '15:00')).toHaveLength(4);
    expect(allText.filter((text) => text === '20:00')).toHaveLength(6);
    expect(allText).not.toContain('15:00 · 17:00');
    expect(allText.some((text) => /First playing at/i.test(text))).toBe(false);
  });

  it('prints shared logistics in portal order, followed by venue parking and access', () => {
    const allText = collectText(buildCallSheetDefinition(callSheetWeddingFixture).content);
    const onTheDayIndex = allText.indexOf('ON THE DAY');
    const performanceSpaceIndex = allText.indexOf('Performance space');
    const foodProvidedIndex = allText.indexOf('Food provided');
    const travelPlanIndex = allText.indexOf('Travel plan');
    const outfitsIndex = allText.indexOf('Outfits');
    const loadInIndex = allText.indexOf('Load-in');
    const parkingIndex = allText.indexOf('Parking');
    const accessIndex = allText.indexOf('Access');

    expect(allText).toContain('Performance space');
    expect(allText).toContain('Travel plan');
    expect(allText).toContain('Load-in');
    expect(onTheDayIndex).toBeLessThan(performanceSpaceIndex);
    expect(performanceSpaceIndex).toBeLessThan(foodProvidedIndex);
    expect(foodProvidedIndex).toBeLessThan(travelPlanIndex);
    expect(travelPlanIndex).toBeLessThan(outfitsIndex);
    expect(outfitsIndex).toBeLessThan(loadInIndex);
    expect(loadInIndex).toBeLessThan(parkingIndex);
    expect(parkingIndex).toBeLessThan(accessIndex);
    expect(allText).toContain('Use the south gate for player parking.');
    expect(allText).toContain('Step-free entrance on the east side.');
    expect(allText).toContain('Alex Hartley');
    expect(allText).toContain('alex@example.com');
    expect(allText).toContain('+44 7700 900123');
  });

  it('collapses repeated confirmed role/player pairs from earlier lineups', () => {
    const repeatedLineupFixture: CallSheetPdfData = {
      ...callSheetWeddingFixture,
      lineups: [
        ...callSheetWeddingFixture.lineups,
        {
          id: 'repeat',
          label: 'Evening trio',
          packageLabels: ['Late set'],
          chairIds: ['repeat-keys', 'repeat-bass', 'repeat-sax'],
        },
      ],
      chairs: [
        ...callSheetWeddingFixture.chairs,
        { id: 'repeat-keys', role: 'Keys', memberName: 'Morgan Lee', callTimes: [] },
        { id: 'repeat-bass', role: 'Bass', memberName: 'Jamie Park', callTimes: [] },
        { id: 'repeat-sax', role: 'Sax', memberName: 'Taylor Reed', callTimes: [] },
      ],
    };
    const allText = collectText(buildCallSheetDefinition(repeatedLineupFixture).content);

    expect(allText).toContain('Keys, Bass, Sax — as above');
    expect(allText.filter((text) => text === 'Morgan Lee')).toHaveLength(2);
    expect(allText.filter((text) => text === 'Jamie Park')).toHaveLength(2);
    expect(allText.filter((text) => text === 'Taylor Reed')).toHaveLength(2);
  });

  it('keeps distinct parts and tbc rows while showing the later lineup first-playing time', () => {
    const repeatedLineupFixture: CallSheetPdfData = {
      ...callSheetWeddingFixture,
      lineups: [
        ...callSheetWeddingFixture.lineups,
        {
          id: 'late-set',
          label: 'Late set lineup',
          packageLabels: ['Late set'],
          chairIds: [
            'repeat-keys',
            'repeat-bass',
            'repeat-sax',
            'distinct-trumpet',
            'distinct-keys',
            'repeat-guitar',
            'repeat-drums',
          ],
        },
      ],
      chairs: [
        ...callSheetWeddingFixture.chairs,
        {
          id: 'repeat-keys',
          role: 'Keys',
          memberName: 'Morgan Lee',
          callTimes: [{ segmentId: 'late', segmentLabel: 'Late set', startTime: '18:00' }],
        },
        {
          id: 'repeat-bass',
          role: 'Bass',
          memberName: 'Jamie Park',
          callTimes: [{ segmentId: 'late', segmentLabel: 'Late set', startTime: '18:00' }],
        },
        {
          id: 'repeat-sax',
          role: 'Sax',
          memberName: 'Taylor Reed',
          callTimes: [{ segmentId: 'late', segmentLabel: 'Late set', startTime: '18:00' }],
        },
        {
          id: 'distinct-trumpet',
          role: 'Trumpet',
          memberName: 'Morgan Lee',
          callTimes: [{ segmentId: 'late', segmentLabel: 'Late set', startTime: '18:00' }],
        },
        {
          id: 'distinct-keys',
          role: 'Keys',
          memberName: 'Casey Gray',
          callTimes: [{ segmentId: 'late', segmentLabel: 'Late set', startTime: '18:00' }],
        },
        {
          id: 'repeat-guitar',
          role: 'Guitar',
          memberName: null,
          callTimes: [{ segmentId: 'late', segmentLabel: 'Late set', startTime: '18:00' }],
        },
        {
          id: 'repeat-drums',
          role: 'Drums',
          memberName: null,
          callTimes: [{ segmentId: 'late', segmentLabel: 'Late set', startTime: '18:00' }],
        },
      ],
    };
    const allText = collectText(buildCallSheetDefinition(repeatedLineupFixture).content);

    expect(allText).toContain('Keys, Bass, Sax — as above');
    expect(allText.filter((text) => text === 'Keys')).toHaveLength(3);
    expect(allText.filter((text) => text === 'Trumpet')).toHaveLength(1);
    expect(allText.filter((text) => text === 'Morgan Lee')).toHaveLength(3);
    expect(allText).toContain('Casey Gray');
    expect(allText.filter((text) => text === 'tbc')).toHaveLength(4);
    expect(allText.filter((text) => text === '18:00')).toHaveLength(5);
  });

  it('marks unconfirmed players as tbc and excludes fee/status data and retired copy', () => {
    const definition = buildCallSheetDefinition(callSheetWeddingFixture);
    const allText = collectText(definition.content);
    const serialized = JSON.stringify(definition);

    expect(allText).toContain('tbc');
    expect(serialized).toContain('"italics":true');
    expect(allText.some((text) => text.includes('£'))).toBe(false);
    expect(serialized).not.toMatch(/"[^"]*status[^"]*"\s*:/i);
    expect(serialized).not.toMatch(/"(?:ADDED|INVITED|CONFIRMED|DECLINED|REMOVED)"/);
    expect(allText).not.toContain('Vacant');
    expect(allText.some((text) => /call time/i.test(text))).toBe(false);
    expect(allText.some((text) => /First playing at/i.test(text))).toBe(false);
  });

  it('uses the self-dating footer with the current generation notice', () => {
    const definition = buildCallSheetDefinition(callSheetWeddingFixture);
    const footer =
      typeof definition.footer === 'function'
        ? definition.footer(1, 1, { width: 595, height: 842, orientation: 'portrait' })
        : definition.footer;

    expect(collectText(footer)).toContain(
      'Generated 14 Nov 2026, 10:00 — details can change: check your portal for the latest.',
    );
    expect(collectText(footer)).toContain('Powered by ');
    expect(collectText(footer)).toContain('GigLoop');
    expect(JSON.stringify(footer)).toContain('"font":"MajorMonoDisplay"');
  });
});
