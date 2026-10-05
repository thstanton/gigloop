import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent } from 'storybook/test';
import { PartRow } from './PartRow';

// #1059's part row (design contract, artboard 3): role in a fixed muted column, then the player as
// a primary-coloured button, a plain "You", or the amber "Needs a player" — and a `⋯`. A filled part
// and an empty one are the same row.

const meta = {
  component: PartRow,
  tags: ['ai-generated'],
  args: {
    role: 'Bass',
    player: { contactId: 'c-ana', name: 'Ana Rossi', isSelf: false, waiting: false },
    venue: null,
    onAssign: fn(),
    onEmpty: fn(),
    onRemove: fn(),
  },
} satisfies Meta<typeof PartRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Filled: Story = {
  name: 'A filled part — the player is a button that opens the picker',
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Bass')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Ana Rossi' })).toBeVisible();
  },
};

export const Waiting: Story = {
  name: 'A player who has been asked but not answered shows a muted "waiting"',
  args: { player: { contactId: 'c-priya', name: 'Priya Shah', isSelf: false, waiting: true } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('waiting')).toBeVisible();
  },
};

export const You: Story = {
  name: 'You — plain text, never a status or a "waiting"',
  args: { player: { contactId: 'c-you', name: 'Tim Stanton', isSelf: true, waiting: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('You')).toBeVisible();
    await expect(canvas.queryByText('Tim Stanton')).not.toBeInTheDocument();
    await expect(canvas.queryByText('waiting')).not.toBeInTheDocument();
  },
};

export const NeedsAPlayer: Story = {
  name: 'An empty part is the amber "Needs a player" — and its ⋯ can only remove the part',
  args: { player: null },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('button', { name: /Needs a player/ })).toBeVisible();
    // Two triggers share the label (phone sheet / desktop dropdown); either opens the same items.
    await userEvent.click(canvas.getAllByRole('button', { name: 'Actions for the Bass part' })[0]);
    await expect(screen.queryByText('Empty this part')).not.toBeInTheDocument();
    await userEvent.click(await screen.findByText('Remove part'));
    await expect(args.onRemove).toHaveBeenCalled();
  },
};
