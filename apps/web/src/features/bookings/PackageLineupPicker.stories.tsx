import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { PackageLineupPicker, type AffectedPlayer, type BookingLineupOption, type LineupTemplateOption } from './PackageLineupPicker';

const bookingLineups: BookingLineupOption[] = [
  {
    id: 'lu-evening',
    label: '5-piece',
    packageLabel: 'Evening',
    roles: 'Keys, Bass, Sax, Guitar, Drums',
    alsoPlays: [],
  },
  {
    id: 'lu-trio',
    label: 'Trio',
    packageLabel: 'Drinks',
    roles: 'Keys, Bass, Sax',
    alsoPlays: ['Wedding breakfast'],
  },
];

const lineupTemplates: LineupTemplateOption[] = [
  { id: 'lt-five', label: 'My five-piece', roles: 'Keys, Bass, Sax, Guitar, Drums' },
];

const confirmedPlayers: AffectedPlayer[] = [
  { id: 'm-ana', name: 'Ana', confirmed: true, remainingPackageLabels: ['Drinks', 'Wedding breakfast'], willLeaveGig: false },
  { id: 'm-ben', name: 'Ben', confirmed: true, remainingPackageLabels: ['Drinks', 'Wedding breakfast'], willLeaveGig: false },
];

const meta = {
  component: PackageLineupPicker,
  tags: ['ai-generated'],
  args: {
    packageLabel: 'Evening',
    currentLineupId: 'lu-evening',
    currentLineupLabel: '5-piece',
    bookingLineups,
    lineupTemplates,
    lineupTemplatesLoading: false,
    affectedPlayersForChoice: fn(() => confirmedPlayers),
    onChoose: fn(async () => undefined),
    isSaving: false,
  },
} satisfies Meta<typeof PackageLineupPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PickerOpen: Story = {
  name: 'PickerOpen — existing lineups, saved lineups, create new, and decide later are grouped',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: 'Lineup for Evening' }));
    const picker = within(await screen.findByRole('listbox'));

    await expect(picker.getByText('Already on this gig')).toBeVisible();
    await expect(picker.getByRole('option', { name: /Same as Evening — 5-piece/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(picker.getByText('Same as Drinks — Trio')).toBeVisible();
    await expect(picker.getByText('Keys, Bass, Sax · also plays Wedding breakfast')).toBeVisible();
    await expect(picker.getByText('Your lineups')).toBeVisible();
    await expect(picker.getByText('My five-piece')).toBeVisible();
    await expect(picker.getByText('+ New lineup for this gig')).toBeVisible();
    await expect(picker.getByText('Evening has no lineup yet')).toBeVisible();
  },
};

export const SwitchWarning: Story = {
  name: 'SwitchWarning — confirms before changing the package lineup and names who still plays',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: 'Lineup for Evening' }));
    await userEvent.click(await screen.findByRole('option', { name: /Same as Drinks — Trio/ }));

    const dialog = within(await screen.findByRole('dialog'));
    await expect(dialog.getByText('Switch Evening to Trio?')).toBeVisible();
    await expect(dialog.getByText('Ana and Ben are confirmed — they still play Drinks and Wedding breakfast.')).toBeVisible();
    await expect(args.onChoose).not.toHaveBeenCalled();

    await userEvent.click(dialog.getByRole('button', { name: 'Switch to Trio' }));
    await expect(args.onChoose).toHaveBeenCalledWith({ kind: 'booking-lineup', id: 'lu-trio' });
  },
};

export const SwitchWarningPlayerLeaves: Story = {
  name: 'SwitchWarningPlayerLeaves — warns when a player has no other part on the gig',
  args: {
    affectedPlayersForChoice: fn(() => [
      { id: 'm-priya', name: 'Priya', confirmed: true, remainingPackageLabels: [], willLeaveGig: true },
    ]),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: 'Lineup for Evening' }));
    await userEvent.click(await screen.findByRole('option', { name: 'My five-piece' }));

    const dialog = within(await screen.findByRole('dialog'));
    await expect(dialog.getByText('Switch Evening to My five-piece?')).toBeVisible();
    await expect(dialog.getByText('Priya has no other part, so they come off this gig.')).toBeVisible();
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
};

export const DecideLater: Story = {
  name: 'DecideLater — a package can be left without a lineup',
  args: {
    currentLineupId: 'lu-evening',
    currentLineupLabel: '5-piece',
    affectedPlayersForChoice: fn(() => []),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: 'Lineup for Evening' }));
    await userEvent.click(await screen.findByRole('option', { name: /Evening has no lineup yet/ }));
    await expect(args.onChoose).toHaveBeenCalledWith({ kind: 'decide-later' });
  },
};
