import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type {
  BandPortalRosterChair,
  BandPortalRosterLineup,
  BandPortalRunningOrderSet,
  BandPortalSegment,
  BandPortalLogisticsEntry,
  BandPortalVenueAddress,
} from '../portal/band-portal-fields';
import {
  buildCallSheetBody,
  buildCallSheetFooter,
  CALL_SHEET_COLORS,
} from './call-sheet-layout';

export interface CallSheetBranding {
  businessName: string;
  musicianName: string;
  email?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  brandColour: string;
}

export interface CallSheetDayAnchor {
  label: 'Arrive' | 'Soundcheck' | 'Finish';
  startTime: string;
}

export interface CallSheetPdfData {
  branding: CallSheetBranding;
  bookingTitle: string | null;
  bookingDate: string;
  venueName: string | null;
  venueAddress: BandPortalVenueAddress | null;
  venueParkingInfo: string | null;
  venueAccessInfo: string | null;
  segments: BandPortalSegment[];
  sets: BandPortalRunningOrderSet[];
  lineups: BandPortalRosterLineup[];
  chairs: BandPortalRosterChair[];
  /** The portal's ordered roster projection; never reconstruct this list for the call sheet. */
  logistics: BandPortalLogisticsEntry[];
  /** Pre-formatted display timestamp — the self-dating footer text (ADR-0073 §4). */
  generatedAt: string;
}

export function toCallSheetDayAnchor(entry: BandPortalLogisticsEntry): CallSheetDayAnchor | null {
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

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

function formatVenueAddress(address: BandPortalVenueAddress | null): string | null {
  if (!address) return null;
  return [address.line1, address.line2, address.city, address.county, address.postcode, address.country]
    .filter((part): part is string => !!part)
    .join(', ');
}

function buildHeader(data: CallSheetPdfData): Content[] {
  const title = data.bookingTitle ?? 'Gig details';
  const address = formatVenueAddress(data.venueAddress);
  const leftIdentity: Content = data.branding.logoUrl
    ? {
        columns: [
          { image: data.branding.logoUrl, width: 42, fit: [42, 34] },
          {
            text: `${data.branding.businessName} · CALL SHEET`,
            font: 'Commissioner',
            fontSize: 8,
            characterSpacing: 1,
            color: CALL_SHEET_COLORS.muted,
            margin: [9, 10, 0, 0],
          },
        ],
        columnGap: 0,
      }
    : {
        text: `${data.branding.businessName} · CALL SHEET`,
        font: 'Commissioner',
        fontSize: 8,
        characterSpacing: 1,
        color: CALL_SHEET_COLORS.muted,
      };
  const rightStack: Content[] = [
    {
      text: formatDate(data.bookingDate),
      font: 'Commissioner',
      bold: true,
      fontSize: 10,
      alignment: 'right',
      color: CALL_SHEET_COLORS.ink,
    },
  ];
  if (data.venueName) {
    rightStack.push({
      text: data.venueName,
      font: 'Commissioner',
      bold: true,
      fontSize: 9,
      alignment: 'right',
      color: CALL_SHEET_COLORS.ink,
      margin: [0, 4, 0, 0],
    });
  }
  if (address) {
    rightStack.push({
      text: address,
      font: 'Commissioner',
      fontSize: 8,
      alignment: 'right',
      color: CALL_SHEET_COLORS.muted,
      margin: [0, 2, 0, 0],
    });
  }

  return [
    {
      columns: [
        {
          width: '*',
          stack: [
            leftIdentity,
            { text: title, font: 'PlayfairDisplay', fontSize: 24, color: CALL_SHEET_COLORS.ink, margin: [0, 8, 12, 0] },
          ],
        },
        { width: 205, stack: rightStack },
      ],
      columnGap: 16,
      margin: [0, 0, 0, 13],
    },
    {
      canvas: [
        { type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.4, lineColor: CALL_SHEET_COLORS.ink },
      ],
      margin: [0, 0, 0, 17],
    },
  ];
}

export function buildCallSheetDefinition(data: CallSheetPdfData): TDocumentDefinitions {
  return {
    pageSize: 'A4',
    pageMargins: [40, 38, 40, 54],
    defaultStyle: {
      font: 'Commissioner',
      fontSize: 9,
      color: CALL_SHEET_COLORS.ink,
      lineHeight: 1.25,
    },
    styles: {
      tableHeader: {
        font: 'Commissioner',
        fontSize: 7,
        bold: true,
        characterSpacing: 0.5,
        color: CALL_SHEET_COLORS.muted,
      },
    },
    content: [...buildHeader(data), ...buildCallSheetBody(data)],
    footer: buildCallSheetFooter(data.generatedAt),
  };
}
