import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { RenamePartDialog } from './RenamePartDialog';

const meta = {
  component: RenamePartDialog,
  tags: ['ai-generated'],
  args: {
    open: true,
    role: 'Bass',
    instrumentVocabulary: ['Bass', 'Keys', 'Saxophone', 'Vocals'],
    isSaving: false,
    onSave: fn(async () => undefined),
    onClose: fn(),
  },
} satisfies Meta<typeof RenamePartDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DialogInput: Story = {
  name: 'The rename dialog accepts a role with existing instrument suggestions',
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole('dialog'));
    const input = dialog.getByRole('combobox', { name: 'Part' });
    await expect(dialog.getByRole('heading', { name: 'Rename part' })).toBeVisible();
    await expect(input).toHaveValue('Bass');
    await expect(input).toHaveAttribute('list');

    await userEvent.clear(input);
    await userEvent.type(input, 'Keys');
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await expect(args.onSave).toHaveBeenCalledWith('Keys');
  },
};
