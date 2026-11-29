import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, type RouteObject } from 'react-router-dom';
import { withAppErrorHandling } from './routing';

const captureException = vi.fn();
const captureMessage = vi.fn();
vi.mock('@sentry/react', () => ({
  captureException: (...args: unknown[]) => captureException(...args),
  captureMessage: (...args: unknown[]) => captureMessage(...args),
}));

function Bomb(): never {
  throw new Error('Test explosion');
}

const appRoutes: RouteObject[] = [
  { path: '/admin', element: <p>Dashboard</p> },
  { path: '/admin/boom', element: <Bomb /> },
  { path: '/booking/:token', element: <p>Portal</p> },
  {
    path: '/admin/gone',
    loader: () => {
      throw data(null, { status: 404 });
    },
    element: <p>Never rendered</p>,
  },
];

function renderAt(path: string) {
  const router = createMemoryRouter(withAppErrorHandling(appRoutes), { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
}

beforeEach(() => {
  captureException.mockClear();
  captureMessage.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('withAppErrorHandling', () => {
  it('renders the error fallback and reports to Sentry when a route element throws', async () => {
    renderAt('/admin/boom');

    expect(await screen.findByText('Something went wrong')).toBeVisible();
    expect(screen.queryByText(/Unexpected Application Error/)).toBeNull();
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(expect.objectContaining({ message: 'Test explosion' }));
  });

  it('renders the admin not-found page, unreported, for an unknown admin URL', async () => {
    renderAt('/admin/nope');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toHaveAttribute('href', '/admin');
    expect(captureMessage).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it('renders the not-found page, not the error fallback, for a thrown 404 response', async () => {
    renderAt('/admin/gone');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible();
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(captureException).not.toHaveBeenCalled();
  });

  it('renders the portal not-found page and reports the redacted path for an unknown portal URL', async () => {
    renderAt('/booking/secret-token-123/whatever');

    expect(await screen.findByRole('heading', { name: "This page isn't available" })).toBeVisible();
    expect(screen.queryByRole('link')).toBeNull();
    expect(captureMessage).toHaveBeenCalledTimes(1);
    expect(captureMessage).toHaveBeenCalledWith(
      'Portal page not found',
      expect.objectContaining({ level: 'warning', extra: { path: '/booking/:token/whatever' } }),
    );
    expect(JSON.stringify(captureMessage.mock.calls)).not.toContain('secret-token-123');
  });
});
