import type { Breadcrumb, Event } from '@sentry/react';

// Portal URLs carry the booking's portalToken (or a band member's token), which is a bearer
// credential. Anything sent off-device (e.g. to Sentry) uses this redacted form instead.
// Matches both app paths and the portal API's `/booking/:token…` / `/band/:token…` URLs.
export function redactPortalPath(path: string): string {
  return path.replace(/\/(booking|band)\/[^/?#]+/g, '/$1/:token');
}

function redactStrings(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, typeof value === 'string' ? redactPortalPath(value) : value]),
  );
}

function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  return {
    ...breadcrumb,
    ...(breadcrumb.message && { message: redactPortalPath(breadcrumb.message) }),
    ...(breadcrumb.data && { data: redactStrings(breadcrumb.data) }),
  };
}

// Sentry's beforeSend: the SDK attaches the page URL, referer and navigation/fetch breadcrumbs
// to every event, so tokens are scrubbed there, not only in what we pass explicitly.
export function scrubPortalTokens<T extends Event>(event: T): T {
  const { request, breadcrumbs } = event;
  return {
    ...event,
    ...(request && {
      request: {
        ...request,
        ...(request.url && { url: redactPortalPath(request.url) }),
        ...(request.headers && { headers: redactStrings(request.headers) as Record<string, string> }),
      },
    }),
    ...(breadcrumbs && { breadcrumbs: breadcrumbs.map(scrubBreadcrumb) }),
  };
}
