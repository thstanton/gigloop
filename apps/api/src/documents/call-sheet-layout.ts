import type { Content, ContentTable } from 'pdfmake/interfaces';
import type { BandPortalLogisticsEntry, BandPortalRosterChair, BandPortalRosterLineup } from '../portal/band-portal-fields';
import { toCallSheetDayAnchor, type CallSheetDayAnchor, type CallSheetPdfData } from './call-sheet-document';
import { parseTimeToMinutes } from '../common/time';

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

function buildRunningOrder(data: CallSheetPdfData): Content {
  const packageById = new Map(data.segments.map((segment) => [segment.id, segment]));
  const rows: Array<{ time: string; minutes: number | null; order: number; item: Content }> = [
    ...data.logistics
      .map(toCallSheetDayAnchor)
      .filter((anchor): anchor is CallSheetDayAnchor => anchor !== null)
      .map((anchor, index) => ({
        time: anchor.startTime,
        minutes: parseTimeToMinutes(anchor.startTime),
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
        minutes: set.startTime ? parseTimeToMinutes(set.startTime) : null,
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

function lineupName(lineup: BandPortalRosterLineup, partCount: number): string {
  if (lineup.label) return lineup.label;
  if (partCount === 1) return 'Solo';
  if (partCount === 2) return 'Duo';
  if (partCount === 3) return 'Trio';
  return `${partCount}-piece`;
}

function firstPlaying(chairs: BandPortalRosterChair[]): string {
  return chairs
    .flatMap((chair) => chair.callTimes.map(({ startTime }) => startTime))
    .filter((time) => parseTimeToMinutes(time) !== null)
    .sort((a, b) => (parseTimeToMinutes(a) ?? 0) - (parseTimeToMinutes(b) ?? 0))[0] ?? '—';
}

function makeChairRow(chair: BandPortalRosterChair, lineupFirstPlaying: string): Content[] {
  return [
    { text: chair.role, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
    chair.memberName
      ? { text: chair.memberName, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink }
      : { text: 'tbc', font: 'Commissioner', fontSize: 8, italics: true, color: CALL_SHEET_COLORS.muted },
    { text: lineupFirstPlaying, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
  ];
}

function confirmedRolePlayerKey(chair: BandPortalRosterChair): string | null {
  return chair.memberName ? JSON.stringify([chair.role, chair.memberName]) : null;
}

function makeLineupRows(chairs: BandPortalRosterChair[], earlierPairs: Set<string>): Content[][] {
  const lineupFirstPlaying = firstPlaying(chairs);
  const repeatedChairs = chairs.filter((chair) => {
    const pairKey = confirmedRolePlayerKey(chair);
    return pairKey !== null && earlierPairs.has(pairKey);
  });
  const rows: Content[][] = [];
  let repeatedPartsAdded = false;
  for (const chair of chairs) {
    const pairKey = confirmedRolePlayerKey(chair);
    if (pairKey === null || !earlierPairs.has(pairKey)) {
      rows.push(makeChairRow(chair, lineupFirstPlaying));
      continue;
    }

    if (!repeatedPartsAdded) {
      rows.push([
        {
          text: `${repeatedChairs.map(({ role }) => role).join(', ')} — as above`,
          font: 'Commissioner',
          fontSize: 8,
          color: CALL_SHEET_COLORS.ink,
        },
        { text: '' },
        { text: lineupFirstPlaying, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
      ]);
      repeatedPartsAdded = true;
    }
  }
  return rows;
}

function buildLineupTable(chairs: BandPortalRosterChair[], earlierPairs: Set<string>): Content {
  return {
    table: {
      widths: ['*', '*', 48],
      body: [
        [
          { text: 'PART', style: 'tableHeader' },
          { text: 'PLAYER', style: 'tableHeader' },
          { text: 'First playing', style: 'tableHeader' },
        ],
        ...makeLineupRows(chairs, earlierPairs),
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
  const earlierPairs = new Set<string>();
  const content: Content[] = [];
  for (const lineup of data.lineups) {
    const chairs = lineup.chairIds
      .map((chairId) => chairById.get(chairId))
      .filter((chair): chair is BandPortalRosterChair => chair !== undefined);
    if (chairs.length === 0) continue;

    const packageHeading = lineup.packageLabels.length ? lineup.packageLabels.join(' & ') : 'The gig';
    const heading: Content = {
      text: `${packageHeading} · ${lineupName(lineup, chairs.length)}`,
      font: 'Commissioner',
      bold: true,
      fontSize: 8,
      color: CALL_SHEET_COLORS.ink,
      margin: [0, 4, 0, 5],
    };
    const table = buildLineupTable(chairs, earlierPairs);
    content.push(heading, table);
    for (const chair of chairs) {
      const pairKey = confirmedRolePlayerKey(chair);
      if (pairKey) earlierPairs.add(pairKey);
    }
  }
  return content;
}

function onTheDayRows(data: CallSheetPdfData): Content[][] {
  const rows: Content[][] = data.logistics
    .filter((entry) => toCallSheetDayAnchor(entry) === null)
    .map((entry: BandPortalLogisticsEntry) => [
      { text: entry.label ?? entry.key, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
      { text: entry.value, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
    ]);

  if (data.venueParkingInfo) {
    rows.push([
      { text: 'Parking', font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
      { text: data.venueParkingInfo, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
    ]);
  }
  if (data.venueAccessInfo) {
    rows.push([
      { text: 'Access', font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.muted },
      { text: data.venueAccessInfo, font: 'Commissioner', fontSize: 8, color: CALL_SHEET_COLORS.ink },
    ]);
  }
  return rows;
}

function buildOnTheDay(data: CallSheetPdfData): Content[] {
  const rows = onTheDayRows(data);
  if (rows.length === 0) return [];
  return [
    sectionHeading('On the day', 515),
    {
      table: { widths: [100, '*'], body: rows },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingTop: () => 3,
        paddingBottom: () => 3,
        paddingLeft: () => 0,
        paddingRight: () => 4,
      },
      margin: [0, 0, 0, 14],
    },
  ];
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
    ...buildOnTheDay(data),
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
