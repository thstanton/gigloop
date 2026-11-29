import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VenueFields } from './VenueFields';
import { churchLaneSuggestion, installPlacesMock, streetAddressComponents, uninstallPlacesMock } from '@/test/places-mock';

// The "Select existing" picker pulls in Clerk + TanStack Query; this spec only drives the
// "+ New" tab, so stub it to a marker.
vi.mock('./ContactPicker', () => ({ __esModule: true, default: () => <div data-testid="contact-picker" /> }));

beforeEach(() => {
  installPlacesMock([
    churchLaneSuggestion(),
    { label: 'The O2 Arena, London', place: { displayName: 'The O2 Arena', types: ['establishment'], addressComponents: streetAddressComponents() } },
  ]);
});

afterEach(() => {
  uninstallPlacesMock();
});

async function openNewTabAndPick(label: string) {
  const onChange = vi.fn();
  render(<VenueFields initialVenueId={null} onChange={onChange} />);
  await userEvent.click(screen.getByRole('tab', { name: /\+ new/i }));
  fireEvent.change(await screen.findByPlaceholderText(/search for a venue/i), { target: { value: 'Ch' } });
  fireEvent.pointerDown(await screen.findByText(label, {}, { timeout: 2000 }));
  return onChange;
}

describe('VenueFields — New venue', () => {
  it('keeps the Venue name inside "Add more venue details" until a place is picked', async () => {
    render(<VenueFields initialVenueId={null} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('tab', { name: /\+ new/i }));
    await screen.findByPlaceholderText(/search for a venue/i);

    expect(screen.queryByLabelText('Venue name')).not.toBeInTheDocument();
  });

  it('shows the picked venue’s name, editable, without expanding the details', async () => {
    await openNewTabAndPick('12 Church Lane, Bath');

    const name = await screen.findByLabelText('Venue name');
    expect(name).toBeVisible();
    expect(name).toHaveValue('12 Church Lane');
    // The details disclosure stayed shut — the name was lifted out of it, not revealed by it.
    expect(screen.getByRole('button', { name: /add more venue details/i })).toBeVisible();
    expect(screen.queryByText('Parking')).not.toBeInTheDocument();
  });

  it('renaming the picked venue keeps its map location', async () => {
    const onChange = await openNewTabAndPick('12 Church Lane, Bath');
    const name = await screen.findByLabelText('Venue name');

    fireEvent.change(name, { target: { value: 'The Smiths’ house' } });

    expect(onChange).toHaveBeenLastCalledWith({
      kind: 'new',
      venue: expect.objectContaining({
        name: 'The Smiths’ house',
        addressLine1: '12 Church Lane',
        placeId: '12 Church Lane, Bath-id',
        latitude: 51.5,
      }),
    });
  });

  it('a picked business keeps its Google name', async () => {
    await openNewTabAndPick('The O2 Arena, London');
    await waitFor(() => expect(screen.getByLabelText('Venue name')).toHaveValue('The O2 Arena'));
  });
});
