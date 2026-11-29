import type { TDocumentDefinitions, Content } from 'pdfmake/interfaces';
import { buildDocumentTitle, buildPdfHeader, buildPdfFooter } from './pdf-shared';

export interface InvoiceLineItemData {
  description: string;
  amount: string;
}

export interface InvoicePdfData {
  businessName: string;
  musicianName: string;
  email: string;
  address: string | null;
  bankDetails: string | null;
  vatNumber: string | null;
  vatRate: number | null;
  logoUrl: string | null;
  brandColour: string;

  invoiceNumber: string;
  issueDate: string;
  dueDate: string | null;
  isDeposit: boolean;

  clientName: string;
  /** The bill-to contact's newline-separated address (formatAddress), or null when none is on file. */
  clientAddress: string | null;
  lineItems: InvoiceLineItemData[];
  depositTotal: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(amount: string): string {
  const n = parseFloat(amount);
  return isNaN(n) ? amount : `£${n.toFixed(2)}`;
}

function sumLineItems(items: InvoiceLineItemData[]): number {
  return items.reduce((sum, i) => sum + parseFloat(i.amount || '0'), 0);
}

function metaRow(label: string, value: string): Content {
  return {
    columns: [
      { text: label, style: 'metaLabel', width: 72 },
      { text: value, alignment: 'right', width: 80 },
    ],
    columnGap: 0,
    margin: [0, 0, 0, 2],
  };
}

// ─── Section builders ─────────────────────────────────────────────────────────

// #1096: the bill-to contact's name, then one row per address line. With no address, only the name.
function buildBillTo(data: InvoicePdfData): Content {
  const addressLines: Content[] = (data.clientAddress ?? '')
    .split('\n')
    .filter(Boolean)
    .map((line) => ({ text: line }));
  return {
    stack: [{ text: data.clientName, style: 'clientName' }, ...addressLines],
    margin: [0, 0, 0, 24],
  };
}

function totalRow(label: string, value: string, style?: string): Content {
  return {
    columns: [
      { text: label, style: style ?? 'totalLabel', width: '*', alignment: 'right' },
      { text: value, style: style, width: 80, alignment: 'right' },
    ],
    margin: [0, 0, 0, 3],
  };
}

function buildTotalsSection(
  data: InvoicePdfData,
  subtotal: number,
  depositAmount: number | null,
  balanceDue: number,
): Content[] {
  const showDepositDeduction = !data.isDeposit && depositAmount !== null;
  const vatAmount = data.vatRate !== null ? (subtotal * data.vatRate) / 100 : 0;
  const showVat = data.vatRate !== null;
  const separator: Content = { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.5, lineColor: '#e5e5e5' }], alignment: 'right', margin: [0, 0, 0, 4] };

  if (showDepositDeduction) {
    const vatRows: Content[] = showVat
      ? [
          totalRow('Balance', formatCurrency(balanceDue.toFixed(2))),
          totalRow(`VAT @ ${data.vatRate}%`, formatCurrency(vatAmount.toFixed(2))),
          separator,
          totalRow('Total inc. VAT', formatCurrency((balanceDue + vatAmount).toFixed(2)), 'totalDueValue'),
        ]
      : [totalRow('Balance due', formatCurrency(balanceDue.toFixed(2)), 'totalDueValue')];
    return [
      totalRow('Subtotal', formatCurrency(subtotal.toFixed(2))),
      totalRow('Less deposit', `-${formatCurrency(depositAmount!.toFixed(2))}`),
      separator,
      ...vatRows,
    ];
  }

  const vatRows: Content[] = showVat
    ? [
        totalRow('Subtotal', formatCurrency(subtotal.toFixed(2))),
        totalRow(`VAT @ ${data.vatRate}%`, formatCurrency(vatAmount.toFixed(2))),
        separator,
        totalRow('Total inc. VAT', formatCurrency((subtotal + vatAmount).toFixed(2)), 'totalDueValue'),
      ]
    : [totalRow('Total due', formatCurrency(subtotal.toFixed(2)), 'totalDueValue')];
  return [separator, ...vatRows];
}

// ─── Document definition ──────────────────────────────────────────────────────

export function buildInvoiceDefinition(data: InvoicePdfData): TDocumentDefinitions {
  const subtotal = sumLineItems(data.lineItems);
  const depositAmount = data.depositTotal ? parseFloat(data.depositTotal) : null;
  const balanceDue = depositAmount !== null ? subtotal - depositAmount : subtotal;
  const invoiceTypeLabel = data.isDeposit ? 'Deposit Invoice' : 'Invoice';

  const metaRows: Content[] = [
    metaRow('Number', data.invoiceNumber),
    metaRow('Issue date', data.issueDate),
    ...(data.dueDate ? [metaRow('Due date', data.dueDate)] : []),
  ];

  const tableBody: Content[][] = [
    [
      { text: 'Description', style: 'tableHeader' },
      { text: 'Amount', style: 'tableHeader', alignment: 'right' },
    ],
    ...data.lineItems.map((item) => [
      { text: item.description },
      { text: formatCurrency(item.amount), alignment: 'right' as const },
    ]),
  ];

  const paymentContent: Content[] = data.bankDetails
    ? [
        { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 487, y2: 0, lineWidth: 0.5, lineColor: '#e5e5e5' }], margin: [0, 16, 0, 12] },
        { text: 'Payment details', style: 'sectionLabel', margin: [0, 0, 0, 4] },
        ...data.bankDetails.split('\n').map((line): Content => ({ text: line, style: 'paymentText' })),
        { text: `Please use invoice number ${data.invoiceNumber} as your payment reference.`, style: 'paymentText', margin: [0, 4, 0, 0] },
      ]
    : [];

  return {
    pageSize: 'A4',
    pageMargins: [54, 48, 54, 60],
    defaultStyle: { font: 'Commissioner', fontSize: 10, color: '#1a1a1a' },

    content: [
      ...buildPdfHeader({ logoUrl: data.logoUrl, businessName: data.businessName, email: data.email, address: data.address, vatNumber: data.vatNumber }, data.brandColour),
      buildDocumentTitle(invoiceTypeLabel),
      { columns: [{ text: '' }, { stack: metaRows, alignment: 'right' }], margin: [0, 0, 0, 12] },
      { text: 'Bill to', style: 'sectionLabel', margin: [0, 0, 0, 4] },
      buildBillTo(data),
      {
        table: { widths: ['*', 80], headerRows: 1, body: tableBody },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0,
          hLineColor: (i: number) => (i <= 1 ? '#e5e5e5' : '#f0f0f0'),
          fillColor: (i: number) => (i === 0 ? '#f5f5f5' : null),
          paddingLeft: () => 10,
          paddingRight: () => 10,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
        margin: [0, 0, 0, 20],
      },
      ...buildTotalsSection(data, subtotal, depositAmount, balanceDue),
      ...paymentContent,
    ],

    footer: buildPdfFooter(),

    styles: {
      headerBusinessName: { font: 'Commissioner', fontSize: 12, bold: true },
      headerMuted: { font: 'Commissioner', fontSize: 9, color: '#666666' },
      muted: { color: '#666666' },
      metaLabel: { color: '#666666' },
      sectionLabel: { font: 'Commissioner', fontSize: 8, bold: true, color: '#888888', characterSpacing: 0.8 },
      clientName: { fontSize: 11, bold: true },
      tableHeader: { fontSize: 8, bold: true, color: '#888888', characterSpacing: 0.6 },
      totalLabel: { color: '#666666' },
      totalDueLabel: { bold: true },
      totalDueValue: { bold: true, fontSize: 11 },
      paymentText: { color: '#444444', lineHeight: 1.4 },
    },
  };
}
