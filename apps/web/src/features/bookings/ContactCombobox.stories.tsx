import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ContactCombobox from './ContactCombobox';
import { contact } from '@/test/factories';

const contacts = [
  contact({ id: 'c-sophie', name: 'Sophie Hartley', email: 'sophie@example.com' }),
  contact({ id: 'c-jordan', name: 'Jordan Lee' }),
];

const meta = {
  component: ContactCombobox,
  tags: ['ai-generated'],
  args: {
    contacts,
    roleVocabulary: [],
    value: null,
    onChange: fn(),
    onCreate: fn(async () => contact({ id: 'c-created', name: 'New contact' })),
    createPending: false,
    createError: false,
    placeholder: 'Select contact...',
    arrange: (options) => options,
    disableCreate: true,
  },
} satisfies Meta<typeof ContactCombobox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SearchAndSelect: Story = {
  name: 'Presentational combobox filters supplied contacts and reports the selected id',
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox'));
    await userEvent.type(within(document.body).getByPlaceholderText(/Search or create new/i), 'Sophie');
    await userEvent.click(within(document.body).getByRole('option', { name: /Sophie Hartley/i }));
    await expect(args.onChange).toHaveBeenCalledWith('c-sophie');
  },
};
