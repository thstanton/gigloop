import { Eye, EyeOff } from 'lucide-react';
import { BAND_PORTAL_VISIBILITY_REASON_COPY, PORTAL_VISIBILITY_REASON_COPY } from '@/lib/constants';
import type { PortalAudience, PortalVisibilityVerdict } from '@/types/api';

export interface PortalVisibilityProps extends PortalVisibilityVerdict {
  /** Visible-state label; defaults to the client portal wording. */
  label?: string;
  /** Keeps band copy distinct from client copy for shared hidden reasons. */
  audience?: PortalAudience;
  /** Compact form for dense surfaces such as individual Details rows. */
  size?: 'default' | 'compact';
}

/**
 * The admin portal-visibility indicator (ADR-0054). A passive mirror of what the selected audience
 * can currently see — it never changes visibility. Deliberately asymmetric: the visible state is a
 * prominent green label; the hidden state is a subordinate muted hint naming the gate. Icon +
 * coloured text only — no chip/enclosure and no new palette hue (a chip would mimic the status pill
 * and collapse the two axes; the Eye/EyeOff icon is the axis differentiator).
 */
export function PortalVisibility({
  visible,
  reason,
  label = 'Visible on Client Portal',
  audience = 'CLIENT',
  size = 'default',
}: PortalVisibilityProps) {
  const compact = size === 'compact';
  const layoutClass = compact ? 'gap-1 text-xs' : 'gap-1.5 text-sm';
  const iconSize = compact ? 12 : 14;
  if (visible) {
    return (
      <span className={`inline-flex items-center ${layoutClass} font-semibold text-primary`}>
        <Eye size={iconSize} aria-hidden />
        {label}
      </span>
    );
  }

  let copy = 'Not visible';
  if (reason) {
    if (audience === 'BAND') {
      copy = BAND_PORTAL_VISIBILITY_REASON_COPY[reason];
    } else {
      copy = PORTAL_VISIBILITY_REASON_COPY[reason];
    }
  }
  return (
    <span className={`inline-flex items-center ${layoutClass} text-muted`}>
      <EyeOff size={iconSize} aria-hidden />
      {copy}
    </span>
  );
}
