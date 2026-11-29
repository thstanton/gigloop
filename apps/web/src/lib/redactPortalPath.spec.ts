import { describe, it, expect } from 'vitest';
import type { Event } from '@sentry/react';
import { redactPortalPath, scrubPortalTokens } from './redactPortalPath';

describe('redactPortalPath', () => {
  it.each([
    ['/booking/tok123/whatever', '/booking/:token/whatever'],
    ['/band/tok123', '/band/:token'],
    ['https://app.example/booking/tok123/music?x=1', 'https://app.example/booking/:token/music?x=1'],
    ['/admin/bookings/abc', '/admin/bookings/abc'],
  ])('%s -> %s', (input, expected) => {
    expect(redactPortalPath(input)).toBe(expected);
  });
});

describe('scrubPortalTokens', () => {
  it('removes portal tokens from the request URL, referer and breadcrumbs of a Sentry event', () => {
    const event: Event = {
      request: { url: 'https://app.example/booking/tok123/x', headers: { Referer: 'https://mail.example/band/tok456' } },
      breadcrumbs: [
        { category: 'navigation', data: { from: '/booking/tok123', to: '/booking/tok123/x' } },
        { category: 'fetch', message: 'GET /booking/tok123/music', data: { url: 'https://api.example/booking/tok123', status_code: 404 } },
      ],
    };

    const scrubbed = JSON.stringify(scrubPortalTokens(event));

    expect(scrubbed).not.toContain('tok123');
    expect(scrubbed).not.toContain('tok456');
    expect(scrubbed).toContain('https://app.example/booking/:token/x');
    expect(scrubbed).toContain('"status_code":404');
  });
});
