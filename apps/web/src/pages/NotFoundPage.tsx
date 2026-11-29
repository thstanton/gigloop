import { Link } from 'react-router-dom';
import { FileQuestion, Link2Off } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import type { RouteVariant } from '@/lib/appearance';

interface NotFoundPageProps {
  variant: RouteVariant;
}

// Presentational: the router's catch-all container (routing.tsx) picks the variant and reports
// dead portal links. The portal variant is client-facing, so it carries no admin navigation.
export default function NotFoundPage({ variant }: NotFoundPageProps) {
  if (variant === 'portal') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <EmptyState
          icon={<Link2Off className="h-10 w-10" />}
          heading="This page isn't available"
          description="Check the link in your email, or contact the musician who sent it."
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <EmptyState
        icon={<FileQuestion className="h-10 w-10" />}
        heading="Page not found"
        description="This page doesn't exist or has moved."
        action={
          <Button asChild>
            <Link to="/admin">Back to dashboard</Link>
          </Button>
        }
      />
    </div>
  );
}
