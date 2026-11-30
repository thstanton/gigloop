import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { BandResponseBar } from './BandResponseBar';

const meta = {
  title: 'Portal/BandResponseBar',
  component: BandResponseBar,
  tags: ['ai-generated'],
  args: {
    responseMessage: 'Can you play this gig?',
    canRespond: true,
    onConfirm: fn(),
    onDecline: fn(),
    pendingResponse: null,
  },
} satisfies Meta<typeof BandResponseBar>;

export default meta;
type Story = StoryObj<typeof meta>;

// Primary happy path (ADR-0024): an unanswered dep confirms.
export const Unanswered: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Can you play this gig?')).toBeVisible();
    const confirm = canvas.getByRole('button', { name: "Yes, I'm in" });
    const decline = canvas.getByRole('button', { name: "I can't make it" });
    await expect(confirm).toBeEnabled();
    await expect(decline).toBeEnabled();

    await userEvent.click(confirm);
    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
    await expect(args.onDecline).not.toHaveBeenCalled();
  },
};

export const Confirming: Story = {
  args: { pendingResponse: 'CONFIRMED' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Confirming…' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: "I can't make it" })).toBeDisabled();
  },
};

export const Confirmed: Story = {
  args: { responseMessage: "You're confirmed for this gig.", canRespond: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You're confirmed for this gig.")).toBeVisible();
    await expect(canvas.queryByRole('button', { name: "Yes, I'm in" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: "I can't make it" })).not.toBeInTheDocument();
  },
};

export const Declined: Story = {
  args: { responseMessage: "You said you can't make this one.", canRespond: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("You said you can't make this one.")).toBeVisible();
    await expect(canvas.queryByRole('button', { name: "I can't make it" })).not.toBeInTheDocument();
  },
};

// #980 — admin preview mode: the bar renders exactly as a dep would see it, but both actions are
// inert (clicking must not call the mutation handlers).
export const Preview: Story = {
  args: { isPreview: true },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Can you play this gig?')).toBeVisible();
    const confirm = canvas.getByRole('button', { name: "Yes, I'm in" });
    const decline = canvas.getByRole('button', { name: "I can't make it" });
    await expect(confirm).toBeDisabled();
    await expect(decline).toBeDisabled();
    await expect(canvas.getByText('Preview only — response disabled')).toBeVisible();
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await expect(args.onDecline).not.toHaveBeenCalled();
  },
};
