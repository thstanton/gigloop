import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/common/FormField';
import { Input } from '@/components/ui/input';
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog';
import { useDatalistId } from '@/lib/hooks/useDatalistId';

interface RenamePartDialogProps {
  open: boolean;
  role: string;
  instrumentVocabulary: string[];
  isSaving: boolean;
  onSave: (role: string) => Promise<unknown>;
  onClose: () => void;
}

export function RenamePartDialog({
  open,
  role,
  instrumentVocabulary,
  isSaving,
  onSave,
  onClose,
}: RenamePartDialogProps) {
  const [value, setValue] = useState(role);
  const datalistId = useDatalistId();
  const trimmed = value.trim();

  async function save() {
    try {
      await onSave(trimmed);
      onClose();
    } catch {
      // The mutation hook surfaces the failure toast; keep the dialog open so the musician can retry.
    }
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !isSaving) onClose(); }}>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Rename part</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>Update the role for this part.</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <div className="mt-4">
          <FormField label="Part">
            <Input
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              list={datalistId}
              disabled={isSaving}
            />
          </FormField>
          <datalist id={datalistId}>
            {instrumentVocabulary.map((instrument) => (
              <option key={instrument} value={instrument} />
            ))}
          </datalist>
        </div>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button
            onClick={save}
            disabled={!trimmed || trimmed === role || isSaving}
          >
            {isSaving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
