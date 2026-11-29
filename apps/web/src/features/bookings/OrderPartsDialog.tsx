import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog';

export interface OrderablePart {
  id: string;
  role: string;
}

interface OrderPartsDialogProps {
  open: boolean;
  lineupLabel: string;
  parts: OrderablePart[];
  isSaving: boolean;
  onSave: (orderedPartIds: string[]) => Promise<unknown>;
  onClose: () => void;
}

export function OrderPartsDialog({
  open,
  lineupLabel,
  parts,
  isSaving,
  onSave,
  onClose,
}: OrderPartsDialogProps) {
  const [orderedParts, setOrderedParts] = useState(parts);

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= orderedParts.length) return;
    setOrderedParts((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function save() {
    try {
      await onSave(orderedParts.map((part) => part.id));
      onClose();
    } catch {
      // The mutation hook surfaces the failure toast; keep the dialog open so the musician can retry.
    }
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !isSaving) onClose(); }}>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Order parts — {lineupLabel}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>Use the arrows to change the running order.</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ol className="mt-4 divide-y divide-border">
          {orderedParts.map((part, index) => (
            <li key={part.id} className="flex min-h-12 items-center justify-between gap-3 py-1">
              <span className="text-base text-foreground">{part.role}</span>
              <span className="flex items-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="min-h-11 min-w-11"
                  aria-label={`Move ${part.role} up`}
                  disabled={isSaving || index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="min-h-11 min-w-11"
                  aria-label={`Move ${part.role} down`}
                  disabled={isSaving || index === orderedParts.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown aria-hidden="true" />
                </Button>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button
            onClick={save}
            disabled={isSaving}
          >
            {isSaving ? 'Saving…' : 'Save order'}
          </Button>
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
