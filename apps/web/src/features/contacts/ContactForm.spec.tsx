import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ContactForm from './ContactForm';
import { churchLaneSuggestion, installPlacesMock, uninstallPlacesMock } from '@/test/places-mock';

// A venue contact's "Find venue" search writes its pick into the form's Name field (#1095).
beforeEach(() => {
  installPlacesMock([
    churchLaneSuggestion(),
  ]);
});

afterEach(() => {
  uninstallPlacesMock();
});

describe('ContactForm — venue contact', () => {
  it('picking a non-business place names the venue after its address line, so it can be saved', async () => {
    const onSubmit = vi.fn();
    render(<ContactForm contextRole="VENUE" onSubmit={onSubmit} isPending={false} isError={false} />);

    fireEvent.change(await screen.findByPlaceholderText(/search for a venue/i), { target: { value: 'Church' } });
    fireEvent.pointerDown(await screen.findByText('12 Church Lane, Bath', {}, { timeout: 2000 }));

    const name = screen.getByLabelText(/^name/i);
    await waitFor(() => expect(name).toHaveValue('12 Church Lane'));

    await userEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: '12 Church Lane',
      addressLine1: '12 Church Lane',
      postcode: 'BA1 1AA',
      primaryRole: 'VENUE',
    });
    expect(screen.queryByText(/name is required/i)).not.toBeInTheDocument();
  });
});
