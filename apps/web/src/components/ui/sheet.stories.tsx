import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from './button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from './sheet';

const meta = {
  component: SheetContent,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  render: () => (
    <Sheet open>
      <SheetContent side="right" className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Scrollable side sheet</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-[calc(100vh+12rem)] flex-col justify-between">
          <p>Content taller than the viewport</p>
          <Button>Last control</Button>
        </div>
      </SheetContent>
    </Sheet>
  ),
} satisfies Meta<typeof SheetContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TallSideSheetScrolls: Story = {
  name: 'Tall side sheet scrolls to its last control',
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole('dialog');
    const lastControl = within(dialog).getByRole('button', { name: 'Last control' });

    lastControl.scrollIntoView({ block: 'end' });

    if (dialog.scrollHeight > dialog.clientHeight) {
      expect(dialog.scrollTop).toBeGreaterThan(0);
    } else {
      // Happy DOM has no layout engine, so its scroll dimensions are zero.
      expect(dialog).toHaveClass('overflow-y-auto');
    }
    await expect(lastControl).toBeVisible();
  },
};
