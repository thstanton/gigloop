import * as Sentry from '@sentry/react';
import { scrubPortalTokens } from './lib/redactPortalPath';

if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.VITE_ENVIRONMENT ?? 'prod',
    beforeSend: scrubPortalTokens,
  });
}
