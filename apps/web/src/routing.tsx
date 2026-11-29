import { useEffect, useRef } from 'react';
import { isRouteErrorResponse, useLocation, useRouteError, type RouteObject } from 'react-router-dom';
import * as Sentry from '@sentry/react';
import { ErrorFallback } from '@/components/ErrorBoundary';
import { variantForPathname } from '@/lib/appearance';
import { redactPortalPath } from '@/lib/redactPortalPath';
import NotFoundPage from '@/pages/NotFoundPage';

// A dead portal URL is a broken link we sent to a client, so it is reported. Admin not-founds
// are usually typos and are not.
function NotFoundRoute() {
  const { pathname } = useLocation();
  const variant = variantForPathname(pathname);
  const reported = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (variant !== 'portal' || reported.current === pathname) return;
    reported.current = pathname;
    Sentry.captureMessage('Portal page not found', {
      level: 'warning',
      extra: { path: redactPortalPath(pathname) },
    });
  }, [variant, pathname]);

  return <NotFoundPage variant={variant} />;
}

// A data router catches errors thrown while rendering a route element with its own default
// error element (the "Hey developer" screen), so they never reach the RootErrorBoundary around
// <RouterProvider>. This errorElement is the boundary for every route.
function RouteErrorElement() {
  const error = useRouteError();
  const { pathname } = useLocation();
  const reported = useRef<unknown>(undefined);
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  useEffect(() => {
    if (notFound || reported.current === error) return;
    reported.current = error;
    Sentry.captureException(error);
  }, [error, notFound]);

  if (notFound) return <NotFoundRoute />;

  return (
    <ErrorFallback
      variant={variantForPathname(pathname)}
      error={error instanceof Error ? error : null}
      onRetry={() => window.location.reload()}
    />
  );
}

// Wraps the app's routes in one pathless root route so a single errorElement covers them all,
// and adds the catch-all so no URL falls through to the router's developer 404 screen.
export function withAppErrorHandling(routes: RouteObject[]): RouteObject[] {
  return [{ errorElement: <RouteErrorElement />, children: [...routes, { path: '*', element: <NotFoundRoute /> }] }];
}
