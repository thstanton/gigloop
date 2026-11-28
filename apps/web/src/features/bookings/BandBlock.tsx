import { useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { GhostButton } from '@/components/common/GhostButton';
import { RowActions } from '@/components/common/RowActions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDatalistId } from '@/lib/hooks/useDatalistId';
import { PartRow, type PartRowPlayer } from './PartRow';
import { countWord, type BandBlock as BandBlockData } from './bandParts';
import type { BookingBandChair, BookingBandMember, Contact } from '@/types/api';

// #1059 (ADR-0084 §2, design contract artboard 3): one block of the Band sheet — the structure of
// one part of the day. Header (package label, its first start time, the lineup's `⋯`), the lineup
// selector, then one PartRow per part and "+ Add a part". A lineup that also plays an earlier
// package is not repeated: the later block says so in one line and offers "Show parts".
//
// Structure only. No invitation, answer, fee, send or portal control lives here — those are the
// Players card's (ADR-0084 §2).

interface BandBlockProps {
  block: BandBlockData;
  members: BookingBandMember[];
  venue: Contact | null;
  instrumentVocabulary: string[];
  /** The lineup selector. Until A6 (#1060) this opens today's add-a-lineup dialog for the block. */
  onChooseLineup: () => void;
  /** A parked lineup's action: opens "what they play". */
  onChoosePlays: (lineupId: string) => void;
  onRemoveLineup: (lineupId: string) => void;
  removingLineupId: string | null;
  onAddPart: (role: string, lineupId: string | null) => void;
  isAddingPart: boolean;
  onAssignChair: (chairId: string, contactId: string | null) => void;
  assigningChairId: string | null;
  onRemoveChair: (chairId: string) => void;
}

function playerOf(chair: BookingBandChair, members: BookingBandMember[]): PartRowPlayer | null {
  const member = members.find((m) => m.id === chair.memberId);
  if (!member) return null;
  return {
    contactId: member.contactId,
    name: member.contact.name,
    isSelf: member.isSelf,
    // Asked and not answered — the Players card's "Waiting on". ADDED is "Still to sort": nobody
    // has asked them yet. Your own row is confirmed on seating (ADR-0084 §7).
    waiting: !member.isSelf && member.status === 'INVITED',
  };
}

/** "Keys: You · Bass: Ana Rossi · Sax: needs a player" — the one-line stand-in for a repeated lineup. */
function whoLabel(player: PartRowPlayer | null): string {
  if (!player) return 'needs a player';
  return player.isSelf ? 'You' : player.name;
}

function partsSummary(parts: BookingBandChair[], members: BookingBandMember[]): string {
  return parts.map((c) => `${c.role}: ${whoLabel(playerOf(c, members))}`).join(' · ');
}

function AddPart({
  instrumentVocabulary,
  onAdd,
  isAdding,
}: {
  instrumentVocabulary: string[];
  onAdd: (role: string) => void;
  isAdding: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [role, setRole] = useState('');
  const datalistId = useDatalistId();

  if (!adding) {
    return (
      <div className="border-t border-border">
        <GhostButton variant="primary" icon={<Plus size={14} />} className="min-h-11" onClick={() => setAdding(true)}>
          Add a part
        </GhostButton>
      </div>
    );
  }

  function submit() {
    const trimmed = role.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setRole('');
    setAdding(false);
  }

  return (
    <div className="space-y-2 border-t border-border py-3">
      <Input
        autoFocus
        value={role}
        onChange={(e) => setRole(e.target.value)}
        placeholder="Saxophone"
        aria-label="Part"
        list={datalistId}
        disabled={isAdding}
      />
      <datalist id={datalistId}>
        {instrumentVocabulary.map((r) => <option key={r} value={r} />)}
      </datalist>
      <div className="flex gap-2">
        <Button size="sm" onClick={submit} disabled={!role.trim() || isAdding}>
          {isAdding ? 'Adding…' : 'Add part'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => { setAdding(false); setRole(''); }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function BandBlock({
  block,
  members,
  venue,
  instrumentVocabulary,
  onChooseLineup,
  onChoosePlays,
  onRemoveLineup,
  removingLineupId,
  onAddPart,
  isAddingPart,
  onAssignChair,
  assigningChairId,
  onRemoveChair,
}: BandBlockProps) {
  const [showParts, setShowParts] = useState(false);
  const { lineup, lineupName, parts, toFill, sameAs, alsoPlays } = block;
  const repeated = sameAs !== null && !showParts;

  return (
    <section className="rounded-lg border border-border bg-background px-3.5 pt-3.5" aria-label={block.title}>
      <div className="flex items-center gap-2">
        <h3 className="text-base font-bold text-foreground">{block.title}</h3>
        {block.startTime && <span className="text-sm text-muted">{block.startTime}</span>}
        {lineup && (
          <span className="ml-auto">
            <RowActions
              ellipsis
              label={block.title}
              triggerLabel={`Actions for ${block.title}`}
              actions={[
                {
                  label: 'Remove lineup',
                  variant: 'destructive',
                  isPending: removingLineupId === lineup.id,
                  confirmation: {
                    title: `Remove ${lineupName}?`,
                    description:
                      (alsoPlays.length > 0
                        ? `It plays ${alsoPlays.join(' and ')} too, so it goes from there as well. `
                        : '') +
                      'Their parts go with them. Anyone playing only in this lineup comes off the gig; ' +
                      'anyone who also plays in another lineup keeps that part, their invitation and their confirmation.',
                  },
                  onClick: () => onRemoveLineup(lineup.id),
                },
              ]}
            />
          </span>
        )}
      </div>

      <div className="my-1.5 flex flex-wrap items-center gap-2">
        {block.kind === 'parked' ? (
          <>
            <span className="text-base font-semibold text-foreground">{lineupName}</span>
            {lineup && (
              <GhostButton variant="primary" onClick={() => onChoosePlays(lineup.id)}>
                Choose what they play
              </GhostButton>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={onChooseLineup}
            aria-label={`Lineup for ${block.title}: ${lineupName ?? 'Decide later'}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-input bg-background pl-3 pr-2.5 text-sm font-semibold text-foreground hover:bg-accent"
          >
            {lineupName ?? 'Decide later'}
            <ChevronDown size={14} aria-hidden="true" className="text-muted" />
          </button>
        )}
        {alsoPlays.length > 0 && <Badge variant="outline">also plays {alsoPlays.join(' and ')}</Badge>}
        {toFill > 0 && (
          <span className="text-sm font-semibold text-warning">{toFill} still to fill</span>
        )}
      </div>

      {repeated ? (
        <p className="border-t border-border py-2 pb-3 text-sm text-muted">
          Same {countWord(parts.length)} {parts.length === 1 ? 'part' : 'parts'} as {sameAs} —{' '}
          {partsSummary(parts, members)}.{' '}
          <button
            type="button"
            onClick={() => setShowParts(true)}
            className="font-semibold text-primary hover:underline"
          >
            Show parts
          </button>
        </p>
      ) : (
        <>
          {parts.map((chair) => (
            <PartRow
              key={chair.id}
              role={chair.role}
              player={playerOf(chair, members)}
              venue={venue}
              onAssign={(contactId) => onAssignChair(chair.id, contactId)}
              onEmpty={() => onAssignChair(chair.id, null)}
              onRemove={() => onRemoveChair(chair.id)}
              isAssigning={assigningChairId === chair.id}
            />
          ))}
          {sameAs !== null && (
            <div className="border-t border-border">
              <button
                type="button"
                onClick={() => setShowParts(false)}
                className="min-h-11 text-sm font-semibold text-primary hover:underline"
              >
                Hide parts
              </button>
            </div>
          )}
          {/* A part needs a lineup to join. "Decide later" has none, and a part added without one
              would start a fresh unnamed lineup parked in "Not playing anything yet". */}
          {(lineup || block.kind === 'gig') && (
            <AddPart
              instrumentVocabulary={instrumentVocabulary}
              onAdd={(role) => onAddPart(role, lineup?.id ?? null)}
              isAdding={isAddingPart}
            />
          )}
        </>
      )}
    </section>
  );
}
