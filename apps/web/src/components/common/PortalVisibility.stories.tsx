import type { Meta, StoryObj } from '@storybook/react';
import { Eye, EyeOff } from 'lucide-react';
import { expect, within } from 'storybook/test';
import { PortalVisibility } from './PortalVisibility';

/**
 * Story-only visual mock for the approved compact variant. Production sizing and the new
 * no-players verdict are deliberately not implemented in this checkpoint.
 */
function CompactIndicatorPreview({
  visible,
  label,
}: {
  visible: boolean;
  label: string;
}) {
  const Icon = visible ? Eye : EyeOff;
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${visible ? 'font-semibold text-primary' : 'text-muted'}`}>
      <Icon size={12} aria-hidden />
      {label}
    </span>
  );
}

const meta: Meta<typeof PortalVisibility> = {
  title: 'Common/PortalVisibility',
  component: PortalVisibility,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof PortalVisibility>;

export const Visible: Story = { args: { visible: true } };

export const HiddenUntilSent: Story = { args: { visible: false, reason: 'until_sent' } };

export const HiddenVoided: Story = { args: { visible: false, reason: 'voided' } };

export const HiddenNotShared: Story = { args: { visible: false, reason: 'not_shared' } };

/** ADR-0073 §7: the band-portal call-sheet row reuses this component with an overridden label. */
export const VisibleOnBandPortal: Story = {
  args: { visible: true, label: 'Visible on Band Portal' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Visible on Band Portal')).toBeInTheDocument();
  },
};

/** Primary use case: the visible badge and the muted hidden hint render the right copy. */
export const VisibleAndHidden: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <PortalVisibility visible={true} />
      <PortalVisibility visible={false} reason="until_sent" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Visible on Client Portal')).toBeInTheDocument();
    await expect(canvas.getByText('Not visible until sent')).toBeInTheDocument();
  },
};

/** Design checkpoint: compact client and band states, not wired to the production component yet. */
export const CompactStates: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <CompactIndicatorPreview visible label="Visible on Client Portal" />
      <CompactIndicatorPreview visible={false} label="Not visible to client" />
      <CompactIndicatorPreview visible label="Visible on Band Portal" />
      <CompactIndicatorPreview visible={false} label="Not visible to players" />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Visible on Client Portal')).toBeVisible();
    await expect(canvas.getByText('Not visible to client')).toBeVisible();
    await expect(canvas.getByText('Visible on Band Portal')).toBeVisible();
    await expect(canvas.getByText('Not visible to players')).toBeVisible();
  },
};

/** The band-portal verdict is withheld when no players are on the booking. */
export const NoPlayersYet: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <CompactIndicatorPreview visible label="Visible on Client Portal" />
      <CompactIndicatorPreview visible={false} label="Not visible — no players yet" />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Visible on Client Portal')).toBeVisible();
    await expect(canvas.getByText('Not visible — no players yet')).toBeVisible();
  },
};
