import { afterEach, describe, expect, it, vi } from 'vitest';

const API_BASE_URL = 'https://api.example.com/api';

describe('getPortalDownloadUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefixes an API-root-relative download path with the configured API base', async () => {
    vi.stubEnv('VITE_API_BASE_URL', API_BASE_URL);
    const { getPortalDownloadUrl } = await import('./portalApi');

    const url = getPortalDownloadUrl('/booking/portal-token/documents/document-id');

    expect(url).toBe(`${API_BASE_URL}/booking/portal-token/documents/document-id`);
    expect(url).not.toMatch(/^\/api\//);
  });

  it('builds the band calendar download URL against the configured API base', async () => {
    vi.stubEnv('VITE_API_BASE_URL', API_BASE_URL);
    const { getBandCalendarUrl } = await import('./portalApi');

    expect(getBandCalendarUrl('member-token')).toBe(`${API_BASE_URL}/band/member-token/calendar.ics`);
  });
});
