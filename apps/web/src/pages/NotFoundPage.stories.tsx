import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router-dom';
import { expect } from 'storybook/test';
import NotFoundPage from './NotFoundPage';

const meta = {
  component: NotFoundPage,
  decorators: [(Story) => <MemoryRouter><Story /></MemoryRouter>],
} satisfies Meta<typeof NotFoundPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Admin: Story = {
  args: { variant: 'admin' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Back to dashboard' })).toHaveAttribute('href', '/admin');
  },
};

export const Portal: Story = {
  args: { variant: 'portal' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: "This page isn't available" })).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
