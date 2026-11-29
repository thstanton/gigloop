import { useState } from 'react';
import { Plus } from 'lucide-react';
import { RowActions, type RowAction } from '@/components/common/RowActions';
import { cn } from '@/lib/utils';
import { PlayerPicker } from './PlayerPicker';
import { RenamePartDialog } from './RenamePartDialog';
import type { Contact } from '@/types/api';

// #1059 (ADR-0084 §2, design contract artboard 3) — the **part** shape, reworked from #983's: role
// in a fixed muted column, then who plays it, then a `⋯`. A filled part and an empty one are the
// SAME row, which is how the vacancy/member symmetry stays answered.
//
// Who plays it is one of three things: the player's name as a `text-primary` button (opens the
// player picker to change them), a plain "You", or the amber "+ Needs a player" button (opens the
// same picker to fill it). All three are the picker's own trigger, so "Change player" in the `⋯`
// opens the picker anchored to the name rather than a second, detached one.

export interface PartRowPlayer {
  contactId: string;
  name: string;
  isSelf: boolean;
  /** Asked, not yet answered — shown as a muted "waiting" after the name. */
  waiting: boolean;
}

interface PartRowProps {
  role: string;
  /** Null when nobody plays the part. */
  player: PartRowPlayer | null;
  /** For proximity ranking in the picker (#886) — missing coordinates degrade silently. */
  venue: Contact | null;
  onAssign: (contactId: string) => void;
  onRename: (role: string) => Promise<unknown>;
  onEmpty: () => void;
  onRemove: () => void;
  /** True while this part's assign is in flight. */
  isAssigning?: boolean;
  isRenaming?: boolean;
  instrumentVocabulary: string[];
}

export function PartRow({
  role,
  player,
  venue,
  onAssign,
  onRename,
  onEmpty,
  onRemove,
  isAssigning = false,
  isRenaming = false,
  instrumentVocabulary,
}: PartRowProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);

  // Items carry no icon: RowActions promotes a first item's icon to a desktop shortcut button.
  const actions: RowAction[] = player
    ? [
        { label: 'Change player', onClick: () => setPickerOpen(true) },
        { label: 'Empty this part', onClick: onEmpty },
        { label: 'Rename part', onClick: () => setRenameOpen(true), isPending: isRenaming },
        { label: 'Remove part', variant: 'destructive', onClick: onRemove },
      ]
    : [
        { label: 'Rename part', onClick: () => setRenameOpen(true), isPending: isRenaming },
        { label: 'Remove part', variant: 'destructive', onClick: onRemove },
      ];

  return (
    <div className="grid min-h-12 grid-cols-[72px_1fr_44px] items-center border-t border-border">
      <span className="text-sm text-muted">{role}</span>
      <span className="min-w-0">
        <PlayerPicker
          value={player?.contactId ?? null}
          onChange={(contactId) => contactId && onAssign(contactId)}
          placeholder={player ? 'Change player' : 'Fill this part'}
          partRole={role}
          venue={venue}
          disabled={isAssigning}
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          renderTrigger={({ disabled }) =>
            player ? (
              <button
                type="button"
                disabled={disabled}
                className={cn(
                  'min-h-11 max-w-full truncate text-left text-base disabled:opacity-50',
                  player.isSelf ? 'text-foreground' : 'font-medium text-primary',
                )}
              >
                {player.isSelf ? 'You' : player.name}
              </button>
            ) : (
              <button
                type="button"
                disabled={disabled}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-warning-border bg-warning-surface px-3 text-sm font-semibold text-warning-foreground disabled:opacity-50"
              >
                <Plus size={14} aria-hidden="true" />
                Needs a player
              </button>
            )
          }
        />
        {player?.waiting && <span className="ml-1.5 text-sm text-muted">waiting</span>}
      </span>
      <span className="flex justify-end">
        <RowActions
          actions={actions}
          label={role}
          ellipsis
          triggerLabel={`Actions for the ${role} part`}
        />
      </span>
      {renameOpen && (
        <RenamePartDialog
          open
          role={role}
          instrumentVocabulary={instrumentVocabulary}
          isSaving={isRenaming}
          onSave={onRename}
          onClose={() => setRenameOpen(false)}
        />
      )}
    </div>
  );
}
