import { useState } from 'react';
import { AddLineupDialog } from './AddLineupDialog';
import { BandBlock } from './BandBlock';
import { LineupSegmentsDialog } from './LineupSegmentsDialog';
import { bandBlocks, type BandBlock as BandBlockData } from './bandParts';
import type {
  BookingBandChair,
  BookingBandMember,
  BookingLineup,
  BookingPackageSummary,
  Contact,
  LineupTemplate,
  PerformanceSet,
} from '@/types/api';

// The Band atom, rebuilt by #1059 on ADR-0084 §2: **structure only** — who fills which part of the
// day. One block per package in itinerary order (BandBlock), each with its lineup and parts. The
// Lineups, Players and Parts to fill cards are gone: the people list is the Info tab's Players card,
// and no invitation, answer, fee, send or portal control belongs here.
//
// Presentational: no fetch, no mutation — the host (BandSheet, BandSection) wires every action via
// a callback. Until A6 (#1060) a block's lineup selector reuses today's add-a-lineup dialog, scoped
// to that block's package, and a parked lineup's "Choose what they play" opens the segments dialog.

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
  onApplyLineup: (lineupTemplateId: string, packageIds: string[]) => void;
  isApplyingLineup: boolean;
  onSetLineupSegments: (lineupId: string, packageIds: string[]) => void;
  isSettingLineupSegments: boolean;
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
  onApplyLineup,
  isApplyingLineup,
  onSetLineupSegments,
  isSettingLineupSegments,
  onRemoveLineup,
  removingLineupId,
  onAddChair,
  isAddingChair,
  onRemoveChair,
  onAssignChair,
  assigningChairId,
}: BandAtomProps) {
  const [choosingLineupFor, setChoosingLineupFor] = useState<BandBlockData | null>(null);
  const [choosingPlaysFor, setChoosingPlaysFor] = useState<string | null>(null);

  const blocks = bandBlocks(packages, sets, lineups, chairs);
  const playsLineup = lineups.find((l) => l.id === choosingPlaysFor) ?? null;

  // Scoped to the block: a package block offers only its own package, so the dialog's "what do they
  // play" step has one answer and its displacement warning speaks only about this package.
  const scopedPackages = choosingLineupFor?.packageId
    ? packages.filter((p) => p.id === choosingLineupFor.packageId)
    : [];

  return (
    <div className="space-y-3.5">
      {blocks.map((block) => (
        <BandBlock
          key={block.key}
          block={block}
          members={members}
          venue={venue}
          instrumentVocabulary={instrumentVocabulary}
          onChooseLineup={() => setChoosingLineupFor(block)}
          onChoosePlays={setChoosingPlaysFor}
          onRemoveLineup={onRemoveLineup}
          removingLineupId={removingLineupId}
          onAddPart={onAddChair}
          isAddingPart={isAddingChair}
          onAssignChair={onAssignChair}
          assigningChairId={assigningChairId}
          onRemoveChair={onRemoveChair}
        />
      ))}

      {choosingLineupFor && (
        <AddLineupDialog
          lineupTemplates={lineupTemplates}
          lineupTemplatesLoading={lineupTemplatesLoading}
          packages={scopedPackages}
          lineups={lineups}
          chairs={chairs}
          members={members}
          onApply={(id, packageIds) => { onApplyLineup(id, packageIds); setChoosingLineupFor(null); }}
          isApplying={isApplyingLineup}
          onClose={() => setChoosingLineupFor(null)}
        />
      )}

      {playsLineup && (
        <LineupSegmentsDialog
          lineup={playsLineup}
          chairs={chairs}
          members={members}
          packages={packages}
          onSave={(packageIds) => { onSetLineupSegments(playsLineup.id, packageIds); setChoosingPlaysFor(null); }}
          isSaving={isSettingLineupSegments}
          onClose={() => setChoosingPlaysFor(null)}
        />
      )}
    </div>
  );
}
