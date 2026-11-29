import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { http, HttpResponse } from 'msw';
import { BandAtom } from './BandAtom';
import { bandMember, contact, lineupTemplate } from '@/test/factories';
import type { BookingBandChair, BookingLineup, BookingPackageSummary, PerformanceSet } from '@/types/api';

// #1059 (ADR-0084 §2, design contract artboard 3): the Band atom is **structure only** — one block
// per package in itinerary order, each with its lineup and parts. Presentational: it owns no
// mutation and no fetch; the host (BandSheet, BandSection) wires every edit via a callback.
//
// The six named states are the canvas's: FullGig, PartMenuOpen, SharedLineupExpanded, DecideLater,
// PackagelessGig, ParkedLineup. The fixture is the canvas wedding.

const CER = 'pkg-ceremony';
const DRINKS = 'pkg-drinks';
const BREAKFAST = 'pkg-breakfast';
const EVENING = 'pkg-evening';

const weddingPackages: BookingPackageSummary[] = [
  { id: CER, order: 1, label: 'Ceremony', icon: 'guitar' },
  { id: DRINKS, order: 2, label: 'Drinks', icon: 'guitar' },
  { id: BREAKFAST, order: 3, label: 'Wedding breakfast', icon: 'guitar' },
  { id: EVENING, order: 4, label: 'Evening', icon: 'guitar' },
];

const set = (id: string, packageId: string | null, startTime: string | null, order: number): PerformanceSet => ({
  id,
  order,
  duration: 45,
  startTime,
  label: null,
  packageId,
});

const weddingSets: PerformanceSet[] = [
  set('s1', CER, '13:00', 1),
  set('s2', DRINKS, '14:00', 2),
  set('s3', BREAKFAST, '16:00', 3),
  set('s4', EVENING, '19:30', 4),
];

const chair = (id: string, role: string, order: number, lineupId: string, memberId: string | null): BookingBandChair => ({
  id,
  role,
  order,
  lineupId,
  memberId,
  callTimes: [],
});

const you = bandMember({
  id: 'm-you',
  contactId: 'c-you',
  contact: { id: 'c-you', name: 'Tim Stanton', email: null },
  status: 'CONFIRMED',
  isSelf: true,
});
const ana = bandMember({
  id: 'm-ana',
  contactId: 'c-ana',
  contact: { id: 'c-ana', name: 'Ana Rossi', email: 'ana@example.com' },
  status: 'CONFIRMED',
});
const ben = bandMember({
  id: 'm-ben',
  contactId: 'c-ben',
  contact: { id: 'c-ben', name: 'Ben Carter', email: 'ben@example.com' },
  status: 'CONFIRMED',
});
const priya = bandMember({
  id: 'm-priya',
  contactId: 'c-priya',
  contact: { id: 'c-priya', name: 'Priya Shah', email: 'priya@example.com' },
  status: 'INVITED',
});

// The canvas wedding: a solo ceremony, a trio that plays the drinks AND the wedding breakfast (one
// lineup, three parts — not six), and a five-piece evening with one part still empty.
const weddingLineups: BookingLineup[] = [
  { id: 'lu-solo', label: 'Solo', packageIds: [CER] },
  { id: 'lu-trio', label: 'Trio', packageIds: [DRINKS, BREAKFAST] },
  { id: 'lu-five', label: '5-piece', packageIds: [EVENING] },
];
const weddingChairs: BookingBandChair[] = [
  chair('ch-piano', 'Piano', 1, 'lu-solo', 'm-you'),
  chair('ch-keys', 'Keys', 1, 'lu-trio', 'm-you'),
  chair('ch-bass', 'Bass', 2, 'lu-trio', 'm-ana'),
  chair('ch-sax', 'Sax', 3, 'lu-trio', 'm-ben'),
  chair('ch-e-keys', 'Keys', 1, 'lu-five', 'm-you'),
  chair('ch-e-bass', 'Bass', 2, 'lu-five', 'm-ana'),
  chair('ch-e-sax', 'Sax', 3, 'lu-five', 'm-ben'),
  chair('ch-guitar', 'Guitar', 4, 'lu-five', 'm-priya'),
  chair('ch-drums', 'Drums', 5, 'lu-five', null),
];

const lineupTemplates = [
  lineupTemplate({
    id: 'lt-trio',
    label: 'My trio',
    slots: ['Keys', 'Bass', 'Sax'].map((role, i) => ({ id: `ls${i}`, role, order: i })),
  }),
];

const meta = {
  component: BandAtom,
  tags: ['ai-generated'],
  args: {
    lineups: weddingLineups,
    chairs: weddingChairs,
    members: [you, ana, ben, priya],
    packages: weddingPackages,
    sets: weddingSets,
    venue: null,
    instrumentVocabulary: ['Bass', 'Drums', 'Guitar', 'Keys', 'Sax'],
    lineupTemplates,
    lineupTemplatesLoading: false,
    onApplyLineup: fn(),
    isApplyingLineup: false,
    onSetPackageLineup: fn(async () => undefined),
    isSettingPackageLineup: false,
    onRenamePart: fn(async () => undefined),
    renamingChairId: null,
    onOrderParts: fn(async () => undefined),
    orderingLineupId: null,
    onRemoveLineup: fn(),
    removingLineupId: null,
    onAddChair: fn(),
    isAddingChair: false,
    onRemoveChair: fn(),
    onAssignChair: fn(),
    assigningChairId: null,
  },
} satisfies Meta<typeof BandAtom>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── FullGig · artboard 3 ─────────────────────────────────────────────────────
export const FullGig: Story = {
  name: 'FullGig — the canvas wedding: one block per package, a shared lineup collapsed on its second block',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // One block per package, in itinerary order, each with its first set's start time.
    const blocks = canvas.getAllByRole('region');
    await expect(blocks.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Ceremony',
      'Drinks',
      'Wedding breakfast',
      'Evening',
    ]);
    for (const time of ['13:00', '14:00', '16:00', '19:30']) {
      await expect(canvas.getByText(time)).toBeVisible();
    }

    // The trio plays two packages: both blocks say so, and only the first lists its parts.
    await expect(canvas.getByText('also plays Wedding breakfast')).toBeVisible();
    await expect(canvas.getByText('also plays Drinks')).toBeVisible();
    await expect(
      canvas.getByText(/Same three parts as Drinks — Keys: You · Bass: Ana Rossi · Sax: Ben Carter\./),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Show parts' })).toBeVisible();

    // The unfilled lineup says how many; the empty part is an amber "Needs a player".
    await expect(canvas.getByText('1 still to fill')).toBeVisible();
    await expect(canvas.getByRole('button', { name: /Needs a player/ })).toBeVisible();

    // A player the musician is still waiting on says so; "You" is plain text, not a name button.
    await expect(canvas.getByText('waiting')).toBeVisible();
    await expect(canvas.getAllByText('You').length).toBeGreaterThan(0);

    // "+ Add a part" at the foot of every block that lists parts — three, not four.
    await expect(canvas.getAllByRole('button', { name: 'Add a part' })).toHaveLength(3);

    // Must not: relationship controls, the retired cards, or retired words.
    await expect(canvas.queryByRole('button', { name: /invit/i })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /fee/i })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: /portal/i })).not.toBeInTheDocument();
    await expect(canvas.queryByText(/Parts to fill|Who plays what|Players/)).not.toBeInTheDocument();
    await expect(canvas.queryByText(/segment|whole day/i)).not.toBeInTheDocument();
  },
};

// ── PartMenuOpen · artboard 3 ────────────────────────────────────────────────
export const PartMenuOpen: Story = {
  name: 'PartMenuOpen — a part’s ⋯: change player, empty, rename, or remove',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    // Two triggers share the label (a phone sheet and a desktop dropdown; only CSS hides one), so
    // take the first — either opens the same three items.
    await userEvent.click(canvas.getAllByRole('button', { name: 'Actions for the Guitar part' })[0]);

    await expect(await screen.findByText('Change player')).toBeVisible();
    await expect(screen.getByText('Empty this part')).toBeVisible();
    await expect(screen.getByText('Rename part')).toBeVisible();
    await expect(screen.getByText('Remove part')).toBeVisible();

    await userEvent.click(screen.getByText('Empty this part'));
    await expect(args.onAssignChair).toHaveBeenCalledWith('ch-guitar', null);
  },
};

export const OrderParts: Story = {
  name: 'OrderParts — a package block menu reorders its parts with arrows',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const evening = within(canvas.getByRole('region', { name: 'Evening' }));
    await userEvent.click(evening.getAllByRole('button', { name: 'Actions for Evening' })[0]);
    await userEvent.click(await screen.findByText('Order parts…'));

    const dialog = within(await screen.findByRole('dialog'));
    const list = dialog.getByRole('list');
    const roles = () =>
      within(list).getAllByRole('listitem').map((item) => item.querySelector('span')?.textContent);
    await expect(dialog.getByRole('heading', { name: 'Order parts — 5-piece' })).toBeVisible();
    await expect(roles()).toEqual(['Keys', 'Bass', 'Sax', 'Guitar', 'Drums']);
    await expect(dialog.queryByRole('button', { name: /drag/i })).not.toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Move Sax up' }));
    await expect(roles()).toEqual(['Keys', 'Sax', 'Bass', 'Guitar', 'Drums']);
    await expect(args.onOrderParts).not.toHaveBeenCalled();

    await userEvent.click(dialog.getByRole('button', { name: 'Save order' }));
    await expect(args.onOrderParts).toHaveBeenCalledWith('lu-five', [
      'ch-e-keys',
      'ch-e-sax',
      'ch-e-bass',
      'ch-guitar',
      'ch-drums',
    ]);
  },
};

// ── SharedLineupExpanded · artboard 3 ────────────────────────────────────────
export const SharedLineupExpanded: Story = {
  name: 'SharedLineupExpanded — "Show parts" lists the trio’s parts under the second package too',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const breakfast = within(canvas.getByRole('region', { name: 'Wedding breakfast' }));
    await userEvent.click(breakfast.getByRole('button', { name: 'Show parts' }));

    await expect(breakfast.getByText('Keys')).toBeVisible();
    await expect(breakfast.getByText('Bass')).toBeVisible();
    await expect(breakfast.getByText('Sax')).toBeVisible();
    await expect(breakfast.queryByText(/Same three parts/)).not.toBeInTheDocument();
    await userEvent.click(breakfast.getByRole('button', { name: 'Hide parts' }));
    await expect(breakfast.getByText(/Same three parts as Drinks/)).toBeVisible();
  },
};

// ── DecideLater · artboard 3 ─────────────────────────────────────────────────
export const DecideLater: Story = {
  name: 'DecideLater — packages with no lineup: the selector reads "Decide later", nothing to add parts to',
  args: { lineups: [], chairs: [], members: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('region')).toHaveLength(4);
    await expect(canvas.getAllByRole('combobox', { name: /Lineup for/ })).toHaveLength(4);
    // A part needs a lineup to join, so there is nothing to add one to yet.
    await expect(canvas.queryByRole('button', { name: 'Add a part' })).not.toBeInTheDocument();
    await expect(canvas.queryByText(/still to fill/)).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('combobox', { name: 'Lineup for Evening' }));
    const picker = within(await screen.findByRole('listbox'));
    await expect(picker.getByText('Your lineups')).toBeVisible();
    await expect(picker.getByText('My trio')).toBeVisible();
    await expect(picker.getByRole('option', { name: /Decide later/ })).toBeVisible();
  },
};

// ── PackagelessGig · artboard 3 ──────────────────────────────────────────────
export const PackagelessGig: Story = {
  name: 'PackagelessGig — a booking with no packages has one block, "The gig"',
  args: {
    packages: [],
    sets: [set('s1', null, '19:00', 1)],
    lineups: [{ id: 'lu-1', label: null, packageIds: [] }],
    chairs: [
      chair('c1', 'Vocals', 1, 'lu-1', 'm-you'),
      chair('c2', 'Guitar', 2, 'lu-1', 'm-ana'),
    ],
    members: [you, ana],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('region')).toHaveLength(1);
    await expect(canvas.getByRole('region', { name: 'The gig' })).toBeVisible();
    // An unnamed lineup reads as its size — never "Band".
    await expect(canvas.getByRole('button', { name: 'Lineup for The gig: Duo' })).toBeVisible();
    await expect(canvas.queryByText('Band')).not.toBeInTheDocument();
    await expect(canvas.queryByText(/whole gig|whole day/i)).not.toBeInTheDocument();
  },
};

export const PackagelessMultipleLineups: Story = {
  name: 'Packageless booking — multiple lineups and all their parts share one “The gig” block',
  args: {
    packages: [],
    sets: [set('s1', null, '19:00', 1)],
    lineups: [
      { id: 'lu-solo', label: 'Solo', packageIds: [] },
      { id: 'lu-trio', label: 'Trio', packageIds: [] },
    ],
    chairs: [
      chair('c1', 'Vocals', 1, 'lu-solo', 'm-you'),
      chair('c2', 'Keys', 1, 'lu-trio', 'm-ana'),
      chair('c3', 'Bass', 2, 'lu-trio', 'm-ben'),
    ],
    members: [you, ana, ben],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('region')).toHaveLength(1);
    const gig = within(canvas.getByRole('region', { name: 'The gig' }));
    await expect(gig.getByText('Vocals')).toBeVisible();
    await expect(gig.getByText('Keys')).toBeVisible();
    await expect(gig.getByText('Bass')).toBeVisible();
  },
};

// ── ParkedLineup · artboard 3 ────────────────────────────────────────────────
export const ParkedLineup: Story = {
  name: 'ParkedLineup — a parked lineup can be linked from a package picker',
  args: {
    lineups: [...weddingLineups, { id: 'lu-spare', label: 'Spare duo', packageIds: [] }],
    chairs: [
      ...weddingChairs,
      chair('ch-s1', 'Piano', 1, 'lu-spare', null),
      chair('ch-s2', 'Cello', 2, 'lu-spare', 'm-ben'),
    ],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const parked = within(canvas.getByRole('region', { name: 'Not playing anything yet' }));
    await expect(parked.getByText('Spare duo')).toBeVisible();
    await expect(parked.getByText('Cello')).toBeVisible();

    const evening = within(canvas.getByRole('region', { name: 'Evening' }));
    await userEvent.click(evening.getByRole('combobox', { name: 'Lineup for Evening' }));
    await userEvent.click(await screen.findByRole('option', { name: /Spare duo — not playing anything yet/ }));
    const dialog = within(await screen.findByRole('dialog'));
    await expect(dialog.getByText('Switch Evening to Spare duo?')).toBeVisible();

    // Cancelling writes nothing.
    await userEvent.click(dialog.getByRole('button', { name: 'Keep 5-piece' }));
    await expect(args.onSetPackageLineup).not.toHaveBeenCalled();
  },
};

// ── Structural edits · acceptance: every edit works from a block ─────────────
export const StructuralEdits: Story = {
  name: 'Every structural edit works from a block: add a part, remove a part, remove a lineup',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const evening = within(canvas.getByRole('region', { name: 'Evening' }));

    // Add a part — it asks for the role, and targets THIS block's lineup (no "which band?" select).
    await userEvent.click(evening.getByRole('button', { name: 'Add a part' }));
    await expect(args.onAddChair).not.toHaveBeenCalled();
    await userEvent.type(evening.getByLabelText('Part'), 'Trumpet');
    await userEvent.click(evening.getByRole('button', { name: 'Add part' }));
    await expect(args.onAddChair).toHaveBeenCalledWith('Trumpet', 'lu-five');

    // Remove a part.
    await userEvent.click(evening.getAllByRole('button', { name: 'Actions for the Drums part' })[0]);
    await userEvent.click(await screen.findByText('Remove part'));
    await expect(args.onRemoveChair).toHaveBeenCalledWith('ch-drums');
  },
};

export const AssignFromBlock: Story = {
  name: 'Assign — "Needs a player" opens the player picker and the chosen player fills that part',
  parameters: {
    msw: {
      handlers: [
        http.get('/api/contacts', () =>
          HttpResponse.json([
            contact({ id: 'c-sam', name: 'Sam Okafor', primaryRole: 'BAND_MEMBER', primaryBandRole: 'Drums' }),
          ]),
        ),
      ],
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const evening = within(canvas.getByRole('region', { name: 'Evening' }));
    await userEvent.click(evening.getByRole('button', { name: /Needs a player/ }));
    await userEvent.click(await screen.findByRole('option', { name: /Sam Okafor/ }));
    await expect(args.onAssignChair).toHaveBeenCalledWith('ch-drums', 'c-sam');
  },
};

// "waiting" is the Players card's "Waiting on" (INVITED). Someone added but never asked is "Still
// to sort" there, so the sheet must not claim the musician is waiting on them.
export const AddedIsNotWaiting: Story = {
  name: 'A player added but not yet invited is not "waiting"',
  args: {
    members: [you, ana, ben, { ...priya, status: 'ADDED' }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Priya Shah' })).toBeVisible();
    await expect(canvas.queryByText('waiting')).not.toBeInTheDocument();
  },
};

export const RemoveLineup: Story = {
  name: 'Remove lineup — from the block’s ⋯, behind a confirmation that names the other package it plays',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const drinks = within(canvas.getByRole('region', { name: 'Drinks' }));
    await userEvent.click(drinks.getAllByRole('button', { name: 'Actions for Drinks' })[0]);
    await userEvent.click(await screen.findByText('Remove lineup'));

    const dialog = within(await screen.findByRole('dialog'));
    await expect(dialog.getByText('Remove Trio?')).toBeVisible();
    await expect(dialog.getByText(/plays Wedding breakfast too/)).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: 'Confirm' }));
    await expect(args.onRemoveLineup).toHaveBeenCalledWith('lu-trio');
  },
};
