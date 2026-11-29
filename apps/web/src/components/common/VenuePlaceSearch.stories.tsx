import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor } from 'storybook/test';
import { VenuePlaceSearch, type VenuePlaceValue } from './VenuePlaceSearch';
import { churchLaneSuggestion, installPlacesMock, uninstallPlacesMock } from '@/test/places-mock';

const emptyValue: VenuePlaceValue = {
  name: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  county: '',
  postcode: '',
  country: 'GB',
  latitude: null,
  longitude: null,
  placeId: null,
};

const meta = {
  title: 'Common/VenuePlaceSearch',
  component: VenuePlaceSearch,
  tags: ['autodocs'],
  args: {
    value: emptyValue,
    onChange: () => {},
  },
  // A working Places mock for every story in the file — loadPlaces() caches its first result, so
  // it must be in place before any story mounts the search (see src/test/places-mock.ts).
  beforeEach: () => {
    installPlacesMock([
      churchLaneSuggestion(),
    ]);
    return uninstallPlacesMock;
  },
} satisfies Meta<typeof VenuePlaceSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const WithSelection: Story = {
  args: {
    value: {
      name: 'Royal Albert Hall',
      addressLine1: 'Kensington Gore',
      addressLine2: '',
      city: 'London',
      county: 'Greater London',
      postcode: 'SW7 2AP',
      country: 'GB',
      latitude: 51.5009,
      longitude: -0.1774,
      placeId: 'ChIJmfGh3_kEdkgRqcAOdnMVbXQ',
    },
  },
  play: async ({ canvas }) => {
    // After selection, venue name appears in the search input and address fields are shown.
    await expect(canvas.getByDisplayValue('Royal Albert Hall')).toBeVisible();
    await expect(canvas.getByDisplayValue('Kensington Gore')).toBeVisible();
    await expect(canvas.getByDisplayValue('London')).toBeVisible();
    await expect(canvas.getByDisplayValue('SW7 2AP')).toBeVisible();
  },
};

export const PickPlainAddress: Story = {
  name: 'Picking a non-business place names the venue after its address line',
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <VenuePlaceSearch value={value} onChange={setValue} />;
  },
  play: async ({ canvas }) => {
    const search = await canvas.findByPlaceholderText(/search for a venue/i);
    fireEvent.change(search, { target: { value: 'Church' } });
    fireEvent.pointerDown(await canvas.findByText('12 Church Lane, Bath', {}, { timeout: 2000 }));

    // The search box *is* the venue name: a private house is never left blank (#1095).
    await waitFor(() => expect(search).toHaveValue('12 Church Lane'));
    await expect(canvas.getByDisplayValue('BA1 1AA')).toBeVisible();
  },
};
