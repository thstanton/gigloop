import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { VenuePlaceSearch, type VenuePlaceValue } from './VenuePlaceSearch';
import { installPlacesMock, streetAddressComponents, uninstallPlacesMock } from '@/test/places-mock';

// No vi.mock for AddressAutocomplete: the real loadPlaces is used. window.google
// is set up before each test (installPlacesMock) so loadPlaces takes the fast path (no script tag injected).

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

// Controlled wrapper so the component receives updated value after each onChange.
function Controlled({ initial = emptyValue }: { initial?: VenuePlaceValue }) {
  const [value, setValue] = useState(initial);
  return <VenuePlaceSearch value={value} onChange={setValue} />;
}

beforeEach(() => {
  installPlacesMock();
});

afterEach(() => {
  uninstallPlacesMock();
});

async function pick(query: string, label: string) {
  const input = await screen.findByPlaceholderText(/search for a venue/i);
  fireEvent.change(input, { target: { value: query } });
  // Wait for the 300ms debounce + suggestions to render.
  fireEvent.pointerDown(await screen.findByText(label, {}, { timeout: 2000 }));
}

describe('VenuePlaceSearch', () => {
  it('renders the search input in empty state', async () => {
    render(<Controlled />);
    // Wait for loadPlaces().then() microtask to settle (session token creation).
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search for a venue/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/enter manually/i)).toBeInTheDocument();
  });

  it('shows address fields when value already has address data', () => {
    render(
      <Controlled
        initial={{
          ...emptyValue,
          name: 'Royal Albert Hall',
          addressLine1: 'Kensington Gore',
          city: 'London',
          postcode: 'SW7 2AP',
          placeId: 'abc',
          latitude: 51.5009,
          longitude: -0.1774,
        }}
      />,
    );
    expect(screen.getByDisplayValue('Royal Albert Hall')).toBeVisible();
    expect(screen.getByDisplayValue('Kensington Gore')).toBeVisible();
    expect(screen.getByDisplayValue('London')).toBeVisible();
    expect(screen.getByDisplayValue('SW7 2AP')).toBeVisible();
  });

  it('switches to manual entry and back to search', async () => {
    render(<Controlled />);
    await waitFor(() => {
      expect(screen.getByText(/enter manually/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/enter manually/i));
    expect(screen.getByPlaceholderText(/O2 Arena/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/123 High Street/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/← search instead/i));
    expect(screen.getByPlaceholderText(/search for a venue/i)).toBeInTheDocument();
  });

  it('names an establishment after its Google display name', async () => {
    installPlacesMock([
      {
        label: 'The O2 Arena, London',
        place: {
          displayName: 'The O2 Arena',
          types: ['establishment', 'point_of_interest'],
          addressComponents: streetAddressComponents(),
        },
      },
    ]);
    render(<Controlled />);
    await pick('O2', 'The O2 Arena, London');

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search for a venue/i)).toHaveValue('The O2 Arena');
      expect(screen.getByDisplayValue('10 Main Street')).toBeVisible();
    });
  });

  it('names a plain street address after its first address line, never blank', async () => {
    installPlacesMock([
      {
        label: '10 Main Street, London',
        place: {
          // Differs from the parsed line 1, so the test proves line 1 is what's used.
          displayName: '10 Main St, London',
          types: ['street_address', 'geocode'],
          addressComponents: streetAddressComponents(),
        },
      },
    ]);
    render(<Controlled />);
    await pick('10 Main', '10 Main Street, London');

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search for a venue/i)).toHaveValue('10 Main Street');
    });
    // The address still fills in alongside the name (line 1 now shows in both the name and
    // Address line 1 boxes, so check the fields only the address carries).
    expect(screen.getAllByDisplayValue('10 Main Street')).toHaveLength(2);
    expect(screen.getByDisplayValue('EC1A 1BB')).toBeVisible();
  });

  it('names a premise (a house or farm) after its first address line', async () => {
    installPlacesMock([
      {
        label: 'Rose Farm, Little Wittering',
        place: {
          displayName: 'Rose Farm House',
          types: ['premise'],
          addressComponents: [
            { types: ['premise'], longText: 'Rose Farm', shortText: 'Rose Farm' },
            { types: ['postal_town'], longText: 'Chichester', shortText: 'Chichester' },
            { types: ['postal_code'], longText: 'PO20 1AA', shortText: 'PO20 1AA' },
          ],
        },
      },
    ]);
    render(<Controlled />);
    await pick('Rose', 'Rose Farm, Little Wittering');

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search for a venue/i)).toHaveValue('Rose Farm');
    });
  });

  it('falls back to the display name when the place has no street line (a town)', async () => {
    installPlacesMock([
      {
        label: 'Bath, UK',
        place: {
          displayName: 'Bath',
          types: ['locality', 'political'],
          addressComponents: [
            { types: ['postal_town'], longText: 'Bath', shortText: 'Bath' },
            { types: ['country'], longText: 'United Kingdom', shortText: 'GB' },
          ],
        },
      },
    ]);
    render(<Controlled />);
    await pick('Ba', 'Bath, UK');

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/search for a venue/i)).toHaveValue('Bath');
    });
  });
});
