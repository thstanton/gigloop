import { Component, type ErrorInfo, type ReactNode } from 'react';
import * as Sentry from '@sentry/react';
import { variantForPathname, type RouteVariant } from '@/lib/appearance';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  variant?: RouteVariant;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export { variantForPathname };

interface ErrorFallbackProps {
  variant?: RouteVariant;
  error: Error | null;
  onRetry: () => void;
}

// Shared by this boundary and the router's errorElement (routing.tsx). Portal visitors are clients,
// so they never see the raw error message.
export function ErrorFallback({ variant, error, onRetry }: ErrorFallbackProps) {
  const isPortal = variant === 'portal';
  return (
    <div className="px-4 md:px-6 py-12 max-w-md">
      <p className="text-sm font-medium text-foreground mb-1">Something went wrong</p>
      <p className="text-sm text-muted mb-4">
        {isPortal ? 'Please try again, or contact us if the problem continues.' : (error?.message ?? 'An unexpected error occurred.')}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="text-sm text-primary hover:text-primary/80 transition-colors"
      >
        Try again
      </button>
    </div>
  );
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
    Sentry.captureException(error, { contexts: { react: { componentStack: info.componentStack } } });
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <ErrorFallback
          variant={this.props.variant}
          error={this.state.error}
          onRetry={() => this.setState({ hasError: false, error: null })}
        />
      );
    }

    return this.props.children;
  }
}
