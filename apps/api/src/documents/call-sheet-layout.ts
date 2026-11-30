import type { Content, ContentTable } from 'pdfmake/interfaces';
import type { BandPortalRosterChair, BandPortalRosterLineup } from '../portal/band-portal-fields';
import type { CallSheetPdfData } from './call-sheet-document';

export const CALL_SHEET_COLORS = {
  primary: '#234d3a',
  ink: '#242424',
  muted: '#858585',
  rule: '#d9dedb',
} as const;

function sectionHeading(label: string, ruleWidth: number): Content {
  return {
    stack: [
      {
        text: label.toUpperCase(),
        font: 'Commissioner',
        bold: true,
        fontSize: 8,
        characterSpacing: 1.1,
        color: CALL_SHEET_COLORS.primary,
        margin: [0, 0, 0, 5],
      },
      {
        canvas: [
          { type: 'line', x1: 0, y1: 0, x2: ruleWidth, y2: 0, lineWidth: 0.7, lineColor: CALL_SHEET_COLORS.primary },
        ],
        margin: [0, 0, 0, 9],
      },
    ],
    margin: [0, 0, 0, 5],
  };
}

function asMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function buildRunningOrder(data: CallSheetPdfData): Content {
  const packageById = new Map(data.segments.map((segment) => [segment.id, segment]));
  const rows: Array<{ time: string; minutes: number | null; order: number; item: Content }> = [
    ...data.dayAnchors.map((anchor, index) => ({
      time: anchor.startTime,
      minutes: asMinutes(anchor.startTime),
      order: -3 + index,
      item: { text: anchor.label, font: 'Commissioner', fontSize: 8 } satisfies Content,
    })),
    ...data.sets.map((set) => {
      const packageLabel = set.packageId ? packageById.get(set.packageId)?.label : null;
      const itemLabel = set.label ?? `Set ${set.order + 1}`;
      const packageRun = packageLabel
        ? [{ text: packageLabel, bold: true }, ...(itemLabel === packageLabel ? [] : [{ text: ' · ' }])]
        : [];
      const itemRuns = itemLabel === packageLabel ? [] : [{ text: itemLabel }];
      return {
        time: set.startTime ?? '—',
        minutes: set.startTime ? asMinutes(set.startTime) : null,
        order: set.order,
        item: {
          text: [...packageRun, ...itemRuns, { text: ` (${set.duration} min)`, color: CALL_SHEET_COLORS.muted }],
          font: 'Commissioner',
          fontSize: 8,
        } satisfies Content,
      };
    }),
  ];
  rows.sort((a, b) => {
    if (a.minutes !== null && b.minutes !== null) return a.minutes - b.minutes || a.order - b.order;
    if (a.minutes !== null) return -1;
    if (b.minutes !== null) return 1;
    return a.order - b.order;
  });

  const body: Content[][] = [
    [{ text: 'TIME', style: 'tableHeader' }, { text: 'ITEM', style: 'tableHeader' }],
    ...rows.map((row) => [
      { text: row.time, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
      row.item,
    ]),
  ];
  const table: ContentTable = {
    table: { widths: [40, '*'], body },
    layout: {
      hLineWidth: (index: number) => (index === 0 ? 0 : 0.35),
      hLineColor: () => CALL_SHEET_COLORS.rule,
      vLineWidth: () => 0,
      paddingTop: () => 5,
      paddingBottom: () => 5,
      paddingLeft: () => 0,
      paddingRight: () => 4,
    },
  };
  return table;
}

function firstPlaying(chair: BandPortalRosterChair): string {
  return chair.callTimes
    .map(({ startTime }) => startTime)
    .filter((time) => asMinutes(time) !== null)
    .sort((a, b) => (asMinutes(a) ?? 0) - (asMinutes(b) ?? 0))[0] ?? '—';
}

function lineupName(lineup: BandPortalRosterLineup, partCount: number): string {
  if (lineup.label) return lineup.label;
  if (partCount === 1) return 'Solo';
  if (partCount === 2) return 'Duo';
  if (partCount === 3) return 'Trio';
  return `${partCount}-piece`;
}

function makeChairRow(chair: BandPortalRosterChair): Content[] {
  return [
    { text: chair.role, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
    chair.memberName
      ? { text: chair.memberName, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink }
      : { text: 'tbc', font: 'Commissioner', fontSize: 8, italics: true, color: CALL_SHEET_COLORS.muted },
    { text: firstPlaying(chair), font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
  ];
}

function makeLineupRows(chairs: BandPortalRosterChair[], alreadyShown: Set<string>): Content[][] {
  const repeatedRoles: string[] = [];
  const rows = chairs.flatMap((chair) => {
    const repeatedKey = chair.memberName ? `${chair.role}\u0000${chair.memberName}` : null;
    if (repeatedKey && alreadyShown.has(repeatedKey)) {
      repeatedRoles.push(chair.role);
      return [];
    }
    if (repeatedKey) alreadyShown.add(repeatedKey);
    return [makeChairRow(chair)];
  });
  if (repeatedRoles.length > 0) {
    rows.push([
      {
        text: `${repeatedRoles.join(', ')} — as above`,
        font: 'Commissioner',
        fontSize: 8,
        italics: true,
        color: CALL_SHEET_COLORS.muted,
      },
      { text: '' },
      { text: '' },
    ]);
  }
  return rows;
}

function buildLineupTable(chairs: BandPortalRosterChair[], alreadyShown: Set<string>): Content {
  return {
    table: {
      widths: ['*', '*', 48],
      body: [
        [
          { text: 'PART', style: 'tableHeader' },
          { text: 'PLAYER', style: 'tableHeader' },
          { text: 'FIRST PLAYING', style: 'tableHeader' },
        ],
        ...makeLineupRows(chairs, alreadyShown),
      ],
    },
    layout: {
      hLineWidth: (index: number) => (index === 0 ? 0 : 0.25),
      hLineColor: () => CALL_SHEET_COLORS.rule,
      vLineWidth: () => 0,
      paddingTop: () => 4,
      paddingBottom: () => 4,
      paddingLeft: () => 0,
      paddingRight: () => 2,
    },
    margin: [0, 0, 0, 6],
  };
}

function buildLineupTables(data: CallSheetPdfData): Content[] {
  const chairById = new Map(data.chairs.map((chair) => [chair.id, chair]));
  const alreadyShown = new Set<string>();
  return data.lineups.flatMap((lineup) => {
    const chairs = lineup.chairIds
      .map((chairId) => chairById.get(chairId))
      .filter((chair): chair is BandPortalRosterChair => chair !== undefined);
    if (chairs.length === 0) return [];

    const packageHeading = lineup.packageLabels.length ? lineup.packageLabels.join(' & ') : 'The gig';
    const heading: Content = {
      text: `${packageHeading} · ${lineupName(lineup, chairs.length)}`,
      font: 'Commissioner',
      bold: true,
      fontSize: 8,
      color: CALL_SHEET_COLORS.ink,
      margin: [0, 4, 0, 5],
    };
    return [heading, buildLineupTable(chairs, alreadyShown)];
  });
}

function buildContact(data: CallSheetPdfData): Content[] {
  const rows: Content[][] = [
    [
      { text: 'Name', font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
      { text: data.branding.musicianName, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
    ],
    ...(data.branding.email
      ? [[
          { text: 'Email', font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
          { text: data.branding.email, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
        ]]
      : []),
    ...(data.branding.phone
      ? [[
          { text: 'Phone', font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
          { text: data.branding.phone, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
        ]]
      : []),
  ];
  return [
    sectionHeading('Contact', 515),
    {
      table: { widths: [68, '*'], body: rows },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingTop: () => 3,
        paddingBottom: () => 3,
        paddingLeft: () => 0,
        paddingRight: () => 4,
      },
    },
  ];
}

export function buildCallSheetBody(data: CallSheetPdfData): Content[] {
  return [
    {
      columns: [
        { width: '*', stack: [sectionHeading('Running order', 230), buildRunningOrder(data)] },
        { width: '*', stack: [sectionHeading("Who's playing", 250), ...buildLineupTables(data)] },
      ],
      columnGap: 20,
      margin: [0, 0, 0, 16],
    },
    ...buildContact(data),
  ];
}

export function buildCallSheetFooter(generatedAt: string): (currentPage: number, pageCount: number) => Content {
  return () => ({
    stack: [
      {
        canvas: [
          { type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: CALL_SHEET_COLORS.rule },
        ],
        margin: [0, 0, 0, 6],
      },
      {
        text: `Generated ${generatedAt} — details can change: check your portal for the latest.`,
        alignment: 'center',
        font: 'Commissioner',
        fontSize: 7,
        color: CALL_SHEET_COLORS.muted,
      },
      {
        text: [
          { text: 'Powered by ', font: 'Commissioner' },
          { text: 'GigLoop', font: 'MajorMonoDisplay' },
        ],
        alignment: 'center',
        fontSize: 7,
        color: '#c4bdb4',
        margin: [0, 3, 0, 0],
      },
    ],
    margin: [0, 0, 0, 0],
  });
}
