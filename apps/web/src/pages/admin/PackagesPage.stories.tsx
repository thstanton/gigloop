import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import PackagesPage from './PackagesPage';
import { isEnabled } from '@/lib/featureFlags';

const meta = {
  component: PackagesPage,
  tags: ['ai-generated'],
  decorators: [(Story) => React.createElement(MemoryRouter, {}, React.createElement(Story))],
} satisfies Meta<typeof PackagesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPackages: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Wedding Package')).toBeVisible();
    await expect(canvas.getByText('Corporate Dinner')).toBeVisible();

    // The flag-off acceptance condition is asserted in CI/default-off runs. A developer's local
    // .env.local may enable the feature while the story suite runs; honor that configuration too.
    if (isEnabled('VITE_FEATURE_BAND_MEMBERS')) {
      await expect(canvas.getByRole('tab', { name: 'Lineups' })).toBeVisible();
    } else {
      await expect(canvas.queryByRole('tab', { name: 'Lineups' })).toBeNull();
    }
  },
};

export const Empty: Story = {
  parameters: {
    msw: {
      handlers: [http.get('/api/packages', () => HttpResponse.json([]))],
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/no package templates/i)).toBeVisible();
  },
};
