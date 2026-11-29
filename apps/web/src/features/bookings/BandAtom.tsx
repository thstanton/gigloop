import { useState } from 'react';
import { AddLineupDialog } from './AddLineupDialog';
import { BandBlock } from './BandBlock';
import { PackageLineupPicker } from './PackageLineupPicker';
import { bandBlocks, type BandBlock as BandBlockData } from './bandParts';
import { affectedPlayersForPackageChoice, lineupPickerOptions } from './lineupPickerData';
import type {
  BookingBandChair,
  BookingBandMember,
  BookingLineup,
  BookingPackageSummary,
  Contact,
  LineupTemplate,
  PerformanceSet,
} from '@/types/api';
import type { PackageLineupChoice } from './lineupPickerData';

// The Band atom, rebuilt by #1059 on ADR-0084 §2: **structure only** — who fills which part of the
// day. One block per package in itinerary order (BandBlock), each with its lineup and parts. The
// Lineups, Players and Parts to fill cards are gone: the people list is the Info tab's Players card,
// and no invitation, answer, fee, send or portal control belongs here.
//
// Presentational: no fetch, no mutation — the host (BandSheet, BandSection) wires every action via
// a callback. Package blocks choose one booking-owned Lineup, apply a template or decide later;
// package-less bookings retain the whole-gig template flow.

interface BandAtomProps {
  lineups: BookingLineup[];
  chairs: BookingBandChair[];
  members: BookingBandMember[];
  packages: BookingPackageSummary[];
  /** Only each package's first start time is read — shown beside the block's title. */
  sets: Pick<PerformanceSet, 'packageId' | 'startTime'>[];
  /** For part-fill proximity ranking (#886, ADR-0072 §4) — missing coordinates degrade silently. */
  venue: Contact | null;
  /** Type-ahead suggestions for the "Add a part" role field — existing roles + declared instruments. */
  instrumentVocabulary: string[];
  lineupTemplates: LineupTemplate[];
  lineupTemplatesLoading: boolean;
  onSetPackageLineup: (packageId: string, choice: PackageLineupChoice) => Promise<unknown>;
  isSettingPackageLineup: boolean;
  onApplyLineup: (lineupTemplateId: string, packageIds: string[]) => void;
  isApplyingLineup: boolean;
  onRenamePart: (chairId: string, role: string) => Promise<unknown>;
  renamingChairId: string | null;
  onOrderParts: (lineupId: string, orderedPartIds: string[]) => Promise<unknown>;
  orderingLineupId: string | null;
  onRemoveLineup: (lineupId: string) => void;
  removingLineupId: string | null;
  onAddChair: (role: string, lineupId: string | null) => void;
  isAddingChair: boolean;
  onRemoveChair: (chairId: string) => void;
  onAssignChair: (chairId: string, contactId: string | null) => void;
  assigningChairId: string | null;
}

export function BandAtom({
  lineups,
  chairs,
  members,
  packages,
  sets,
  venue,
  instrumentVocabulary,
  lineupTemplates,
  lineupTemplatesLoading,
  onSetPackageLineup,
  isSettingPackageLineup,
  onApplyLineup,
  isApplyingLineup,
  onRenamePart,
  renamingChairId,
  onOrderParts,
  orderingLineupId,
  onRemoveLineup,
  removingLineupId,
  onAddChair,
  isAddingChair,
  onRemoveChair,
  onAssignChair,
  assigningChairId,
}: BandAtomProps) {
  const [choosingLineupFor, setChoosingLineupFor] = useState<BandBlockData | null>(null);

  const blocks = bandBlocks(packages, sets, lineups, chairs);
  const bookingLineupOptions = lineupPickerOptions(lineups, packages, chairs);
  const templateOptions = lineupTemplates.map((template) => ({
    id: template.id,
    label: template.label,
    roles: template.slots.map((slot) => slot.role).join(', '),
  }));

  return (
    <div className="space-y-3.5">
      {blocks.map((block) => {
        const packageId = block.packageId;
        const lineupPicker =
          block.kind === 'package' && packageId ? (
            <PackageLineupPicker
              packageLabel={block.title}
              currentLineupId={block.lineup?.id ?? null}
              currentLineupLabel={block.lineupName ?? 'Decide later'}
              bookingLineups={bookingLineupOptions}
              lineupTemplates={templateOptions}
              lineupTemplatesLoading={lineupTemplatesLoading}
              affectedPlayersForChoice={(choice) =>
                affectedPlayersForPackageChoice(
                  packageId,
                  choice,
                  lineups,
                  chairs,
                  members,
                  packages,
                )
              }
              onChoose={(choice) => onSetPackageLineup(packageId, choice)}
              isSaving={isSettingPackageLineup}
            />
          ) : null;

        return (
          <BandBlock
            key={block.key}
            block={block}
            lineupPicker={lineupPicker}
            members={members}
            venue={venue}
            instrumentVocabulary={instrumentVocabulary}
            onRenamePart={onRenamePart}
            renamingChairId={renamingChairId}
            onOrderParts={onOrderParts}
            orderingLineupId={orderingLineupId}
            onChooseLineup={() => setChoosingLineupFor(block)}
            onRemoveLineup={onRemoveLineup}
            removingLineupId={removingLineupId}
            onAddPart={onAddChair}
            isAddingPart={isAddingChair}
            onAssignChair={onAssignChair}
            assigningChairId={assigningChairId}
            onRemoveChair={onRemoveChair}
          />
        );
      })}

      {choosingLineupFor && (
        <AddLineupDialog
          lineupTemplates={lineupTemplates}
          lineupTemplatesLoading={lineupTemplatesLoading}
          packages={[]}
          lineups={lineups}
          chairs={chairs}
          members={members}
          onApply={(id, packageIds) => { onApplyLineup(id, packageIds); setChoosingLineupFor(null); }}
          isApplying={isApplyingLineup}
          onClose={() => setChoosingLineupFor(null)}
        />
      )}

    </div>
  );
}
