import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { OrderPartsDialog } from './OrderPartsDialog';

const meta = {
  component: OrderPartsDialog,
  tags: ['ai-generated'],
  args: {
    open: true,
    lineupLabel: 'Evening 5-piece',
    parts: [
      { id: 'part-vocals', role: 'Vocals' },
      { id: 'part-bass', role: 'Bass' },
      { id: 'part-drums', role: 'Drums' },
    ],
    isSaving: false,
    onSave: fn(async () => undefined),
    onClose: fn(),
  },
} satisfies Meta<typeof OrderPartsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OrderParts: Story = {
  name: 'OrderParts — use arrows to move parts without a drag handle',
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole('dialog'));
    const partsList = dialog.getByRole('list');
    await expect(dialog.getByRole('heading', { name: 'Order parts — Evening 5-piece' })).toBeVisible();
    await expect(within(partsList).getAllByRole('listitem').map((item) => item.querySelector('span')?.textContent))
      .toEqual(['Vocals', 'Bass', 'Drums']);
    await expect(dialog.getByRole('button', { name: 'Move Vocals up' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Move Drums down' })).toBeDisabled();
    await expect(dialog.queryByRole('button', { name: /drag/i })).not.toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Move Bass up' }));
    await expect(within(partsList).getAllByRole('listitem').map((item) => item.querySelector('span')?.textContent))
      .toEqual(['Bass', 'Vocals', 'Drums']);
    await expect(args.onSave).not.toHaveBeenCalled();

    await userEvent.click(dialog.getByRole('button', { name: 'Save order' }));
    await expect(args.onSave).toHaveBeenCalledWith(['part-bass', 'part-vocals', 'part-drums']);
  },
};
