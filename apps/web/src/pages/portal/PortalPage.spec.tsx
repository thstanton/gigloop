import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PortalData } from '../../types/api';

const API_BASE_URL = 'https://api.example.com/api';
const portalData: PortalData = {
  booking: {
    id: 'booking-id',
    date: '2026-08-15T18:00:00Z',
    fee: null,
    title: 'Summer Wedding',
    status: 'CONFIRMED',
    customerName: 'Sarah Johnson',
    customerGreetingName: null,
    venueName: null,
    sets: [],
    formats: [],
    contractSignedAt: null,
  },
  publicProfile: {
    businessName: 'Jazz Trio',
    displayName: null,
    bio: null,
    email: null,
    phone: null,
    logoUrl: null,
    brandColour: '#1a1a1a',
    photo: null,
    portalTheme: null,
    portalHeroImage: null,
    showContactPhoto: false,
    showContactEmail: false,
    showContactPhone: false,
  },
  signedContractUrl: null,
  documents: [
    {
      id: 'document-id',
      type: 'INVOICE',
      label: 'Invoice.pdf',
      url: '/booking/portal-token/documents/document-id',
      createdAt: '2026-08-15T18:00:00Z',
    },
  ],
  hasMusicForm: false,
  hasMusicFormResponse: false,
  contractStatus: null,
  depositInvoiceDueDate: null,
};

async function renderPortalPage() {
  vi.stubEnv('VITE_API_BASE_URL', API_BASE_URL);
  const portalApi = await import('../../lib/portalApi');
  vi.spyOn(portalApi, 'getPortalData').mockResolvedValue(portalData);
  const { default: PortalPage } = await import('./PortalPage');
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/booking/portal-token']}>
        <Routes>
          <Route path="/booking/:token" element={<PortalPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PortalPage document links', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('uses the configured API base instead of a frontend-relative /api link', async () => {
    await renderPortalPage();

    const documentLink = await screen.findByRole('link', { name: 'Invoice.pdf' });
    expect(documentLink).toHaveAttribute(
      'href',
      `${API_BASE_URL}/booking/portal-token/documents/document-id`,
    );
    expect(documentLink.getAttribute('href')).not.toMatch(/^\/api\//);
  });
});
