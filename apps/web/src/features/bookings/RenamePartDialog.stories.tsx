import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { RenamePartDialog } from './RenamePartDialog';

const meta = {
  component: RenamePartDialog,
  tags: ['ai-generated'],
  args: {
    open: true,
    role: 'Bass',
    instrumentVocabulary: ['Bass', 'Keys', 'Saxophone', 'Vocals'],
    isSaving: false,
    onSave: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof RenamePartDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RenamePart: Story = {
  name: 'RenamePart — edit the role with the existing instrument suggestions',
  play: async ({ canvasElement, args }) => {
    const dialog = within(canvasElement);
    const input = dialog.getByRole('textbox', { name: 'Part' });
    await expect(dialog.getByRole('heading', { name: 'Rename part' })).toBeVisible();
    await expect(input).toHaveValue('Bass');
    await expect(input).toHaveAttribute('list');

    await userEvent.clear(input);
    await userEvent.type(input, 'Keys');
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await expect(args.onSave).toHaveBeenCalledWith('Keys');
  },
};
