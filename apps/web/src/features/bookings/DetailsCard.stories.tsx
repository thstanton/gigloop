import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Eye, EyeOff } from 'lucide-react';
import { expect } from 'storybook/test';
import { MemoryRouter } from 'react-router-dom';
import { Card } from '@/components/common/Card';
import DetailsCard from './DetailsCard';
import type { BookingLogisticsEntry, PortalVisibilityVerdict } from '@/types/api';

/** Visual contract approved for #1070; production wiring is demonstrated separately below. */
function CompactIndicatorPreview({ visible, children }: { visible: boolean; children: string }) {
  const Icon = visible ? Eye : EyeOff;
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${visible ? 'font-semibold text-primary' : 'text-muted'}`}>
      <Icon size={12} aria-hidden />
      {children}
    </span>
  );
}

const entry = (value: string, icon?: string): BookingLogisticsEntry => ({
  value,
  ...(icon && { icon }),
  shareWithBand: false,
  shareWithClient: false,
});

const allFields: Record<string, BookingLogisticsEntry> = {
  dressCode: entry('Black tie'),
  performanceSpace: entry('Grand ballroom, raised stage'),
  foodProvided: entry('Full dinner provided'),
  greenRoom: entry('Room 12 beside the stage'),
  equipmentRequired: entry('PA system and two XLR inputs'),
};

const allFieldsWithCustomIcons: Record<string, BookingLogisticsEntry> = {
  dressCode: entry('Black tie', 'shirt'),
  performanceSpace: entry('Grand ballroom, raised stage', 'mic-2'),
  foodProvided: entry('Full dinner provided', 'utensils'),
  greenRoom: entry('Room 12 beside the stage', 'sofa'),
  equipmentRequired: entry('PA system and two XLR inputs', 'volume-2'),
};

const partialFields: Record<string, BookingLogisticsEntry> = {
  dressCode: entry('Smart casual'),
  foodProvided: entry('Buffet during break'),
};

const meta = {
  component: DetailsCard,
  tags: ['ai-generated'],
  decorators: [(Story) => React.createElement(MemoryRouter, {}, React.createElement(Story))],
  parameters: { viewport: { defaultViewport: 'mobile1' } },
} satisfies Meta<typeof DetailsCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllFields: Story = {
  args: { logistics: allFields },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText('Dress code')).toBeVisible();
    await expect(canvas.getByText('Black tie')).toBeVisible();
    await expect(canvas.getByText('Performance space')).toBeVisible();
    await expect(canvas.getByText('Food provided')).toBeVisible();
    await expect(canvas.getByText('Green room')).toBeVisible();
    await expect(canvas.getByText('Equipment required')).toBeVisible();
    const svgs = canvasElement.querySelectorAll('svg');
    await expect(svgs.length).toBeGreaterThanOrEqual(5);
  },
};

export const WithCustomIcons: Story = {
  args: { logistics: allFieldsWithCustomIcons },
};

export const Partial: Story = {
  args: { logistics: partialFields },
};

export const WithCustomFields: Story = {
  args: {
    logistics: {
      dressCode: entry('Black tie'),
      customField1: { value: 'Stage width 6m', label: 'Stage dimensions', shareWithBand: true, shareWithClient: false },
      customField2: { value: 'Parking bay 12', label: 'Parking', icon: 'briefcase', shareWithBand: false, shareWithClient: false },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Dress code')).toBeVisible();
    await expect(canvas.getByText('Stage dimensions')).toBeVisible();
    await expect(canvas.getByText('Stage width 6m')).toBeVisible();
    await expect(canvas.getByText('Parking')).toBeVisible();
  },
};

export const Empty: Story = {
  args: { logistics: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No details yet')).toBeVisible();
    await expect(canvas.getByText('Add dress code, performance space, and on-the-day details.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Add details' })).toBeVisible();
  },
};

const withBandFields: Record<string, BookingLogisticsEntry> = {
  dressCode: entry('Black tie'),
  travelPlan: entry('Emily by train, Mike collects Phil'),
  outfits: entry('Black suits, no ties'),
};

export const BandFieldsHiddenByDefault: Story = {
  name: 'Travel plan and Outfits stay hidden with the flag off, even with saved values (#888)',
  args: { logistics: withBandFields },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Dress code')).toBeVisible();
    await expect(canvas.queryByText('Travel plan')).toBeNull();
    await expect(canvas.queryByText('Outfits')).toBeNull();
  },
};

export const BandFieldsVisibleWhenEnabled: Story = {
  name: 'Travel plan and Outfits render once the flag is on (#888)',
  args: { logistics: withBandFields, bandMembersEnabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Travel plan')).toBeVisible();
    await expect(canvas.getByText('Emily by train, Mike collects Phil')).toBeVisible();
    await expect(canvas.getByText('Outfits')).toBeVisible();
    await expect(canvas.getByText('Black suits, no ties')).toBeVisible();
  },
};

/** Band-only detail indicators: one field excluded from the projection and one included. */
export const WithBandIndicators: Story = {
  args: { logistics: withBandFields, bandMembersEnabled: true },
  render: () => (
    <Card title="Details">
      <div>
        <div className="py-3 flex items-start gap-2.5 border-b border-border">
          <div className="flex-1 min-w-0">
            <p className="text-sm text-muted">Dress code</p>
            <p className="text-sm text-foreground">Black tie</p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <CompactIndicatorPreview visible={false}>Not visible to players</CompactIndicatorPreview>
            </div>
          </div>
        </div>
        <div className="py-3 flex items-start gap-2.5">
          <div className="flex-1 min-w-0">
            <p className="text-sm text-muted">Outfits</p>
            <p className="text-sm text-foreground">Black suits, no ties</p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <CompactIndicatorPreview visible>Visible on Band Portal</CompactIndicatorPreview>
            </div>
          </div>
        </div>
      </div>
    </Card>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Black tie')).toBeVisible();
    await expect(canvas.getByText('Dress code')).toBeVisible();
    await expect(canvas.getByText('Not visible to players')).toBeVisible();
    await expect(canvas.getByText('Black suits, no ties')).toBeVisible();
    await expect(canvas.getByText('Outfits')).toBeVisible();
    await expect(canvas.getByText('Visible on Band Portal')).toBeVisible();
  },
};

/** Production DetailsCard consumes only the band verdicts returned by the API. */
export const BandVisibilityFromApi: Story = {
  args: {
    logistics: {
      dressCode: entry('Black tie'),
      outfits: entry('Black suits, no ties'),
    },
    bandMembersEnabled: true,
    bandPortalVisibility: {
      dressCode: { visible: false, reason: 'not_shared' },
      outfits: { visible: true },
    } satisfies Record<string, PortalVisibilityVerdict>,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Black tie')).toBeVisible();
    await expect(canvas.getByText('Not visible to players')).toBeVisible();
    await expect(canvas.getByText('Black suits, no ties')).toBeVisible();
    await expect(canvas.getByText('Visible on Band Portal')).toBeVisible();
  },
};

/** When the organiser is alone, the API's no-player reason is shown on every populated row. */
export const NoPlayersYetFromApi: Story = {
  args: {
    logistics: {
      dressCode: entry('Black tie'),
      outfits: entry('Black suits, no ties'),
    },
    bandMembersEnabled: true,
    bandPortalVisibility: {
      dressCode: { visible: false, reason: 'no_players_yet' },
      outfits: { visible: false, reason: 'no_players_yet' },
    } satisfies Record<string, PortalVisibilityVerdict>,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText('Not visible — no players yet')).toHaveLength(2);
  },
};
