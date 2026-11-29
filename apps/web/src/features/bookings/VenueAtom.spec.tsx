import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VenueAtom } from './VenueAtom';
import { installPlacesMock, uninstallPlacesMock } from '@/test/places-mock';

// The "Select existing" picker pulls in Clerk + TanStack Query; this spec only drives "+ New".
vi.mock('./ContactPicker', () => ({ __esModule: true, default: () => <div data-testid="contact-picker" /> }));

beforeEach(() => {
  installPlacesMock([
    {
      label: 'Rose Farm, Chichester',
      place: {
        displayName: 'Rose Farm House',
        types: ['premise'],
        addressComponents: [
          { types: ['premise'], longText: 'Rose Farm', shortText: 'Rose Farm' },
          { types: ['postal_town'], longText: 'Chichester', shortText: 'Chichester' },
        ],
      },
    },
  ]);
});

afterEach(() => {
  uninstallPlacesMock();
});

describe('VenueAtom — picking a new venue', () => {
  it('can save straight after picking a non-business place', async () => {
    const onSave = vi.fn();
    render(<VenueAtom venue={null} onSave={onSave} isSaving={false} saved={false} saveError={null} />);
    await userEvent.click(screen.getByRole('tab', { name: /\+ new/i }));
    fireEvent.change(await screen.findByPlaceholderText(/search for a venue/i), { target: { value: 'Rose' } });
    fireEvent.pointerDown(await screen.findByText('Rose Farm, Chichester', {}, { timeout: 2000 }));

    const save = screen.getByRole('button', { name: /^save$/i });
    await waitFor(() => expect(save).toBeEnabled());
    expect(screen.queryByText(/give the venue a name/i)).not.toBeInTheDocument();

    await userEvent.click(save);
    expect(onSave).toHaveBeenCalledWith({
      kind: 'new',
      venue: expect.objectContaining({ name: 'Rose Farm', addressLine1: 'Rose Farm', city: 'Chichester' }),
    });
  });

  it('clearing the picked venue’s name disables Save and says why', async () => {
    render(<VenueAtom venue={null} onSave={vi.fn()} isSaving={false} saved={false} saveError={null} />);
    await userEvent.click(screen.getByRole('tab', { name: /\+ new/i }));
    fireEvent.change(await screen.findByPlaceholderText(/search for a venue/i), { target: { value: 'Rose' } });
    fireEvent.pointerDown(await screen.findByText('Rose Farm, Chichester', {}, { timeout: 2000 }));

    const name = await screen.findByLabelText('Venue name');
    await waitFor(() => expect(name).toHaveValue('Rose Farm'));
    fireEvent.change(name, { target: { value: '' } });

    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(screen.getByText('Give the venue a name')).toBeVisible();
  });
});
