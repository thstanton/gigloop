import type { Meta, StoryObj } from '@storybook/react';
import { Eye, EyeOff } from 'lucide-react';
import { expect, within } from 'storybook/test';
import { PortalVisibility } from './PortalVisibility';

/** Story-only preview preserving the approved checkpoint while production behaviour is wired in. */
function CompactIndicatorPreview({ visible, label }: { visible: boolean; label: string }) {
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

/** The approved compact variant preserves separate labels and audience-specific hidden copy. */
export const CompactStates: Story = {
  render: () => (
    <div className="flex flex-col gap-2">
      <PortalVisibility visible label="Visible on Client Portal" size="compact" />
      <PortalVisibility visible={false} reason="not_shared" size="compact" />
      <PortalVisibility visible label="Visible on Band Portal" audience="BAND" size="compact" />
      <PortalVisibility visible={false} reason="not_shared" audience="BAND" size="compact" />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Visible on Client Portal')).toBeVisible();
    await expect(canvas.getByText('Not visible to client')).toBeVisible();
    await expect(canvas.getByText('Visible on Band Portal')).toBeVisible();
    await expect(canvas.getByText('Not visible to players')).toBeVisible();
    await expect(canvas.getByText('Visible on Band Portal')).toHaveClass('text-xs');
  },
};

/** Approved design checkpoint: the no-player gate is independent from client visibility. */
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

/** Production component rendering of the API's new no-player reason. */
export const NoPlayersYetFromApi: Story = {
  args: {
    visible: false,
    reason: 'no_players_yet',
    audience: 'BAND',
    label: 'Visible on Band Portal',
    size: 'compact',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Not visible — no players yet')).toBeVisible();
  },
};
