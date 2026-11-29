import { BuilderSection } from '@/features/bookings/BuilderSection';
import { BandAtom } from '@/features/bookings/BandAtom';
import { useBandMutations } from '@/features/bookings/useBandMutations';
import { useLineupTemplates } from '@/lib/hooks/useLineupTemplates';
import { useRoleVocabulary } from '@/lib/hooks/useRoleVocabulary';
import type { BookingDetail } from '@/types/api';

// #991 — the same BandAtom the Band sheet (BandSheet.tsx) wraps, composed as a Builder section
// instead of a Sheet. Byte-for-byte the same atom, no mode flag: this file only supplies the
// BuilderSection chrome and re-wires the identical query/mutation hooks BandSheet already uses, so
// the two homes can't diverge by construction (ADR-0081 §8 — reverses ADR-0072 §6's exclusion).
export function BandSection({
  booking,
  bookingId,
  refCallback,
}: {
  booking: BookingDetail;
  bookingId: string;
  refCallback?: React.RefCallback<HTMLElement>;
}) {
  const { data: lineupTemplates = [], isLoading: lineupTemplatesLoading } = useLineupTemplates();
  const instrumentVocabulary = useRoleVocabulary();

  const {
    applyLineup,
    setPackageLineup,
    updateChair,
    orderParts,
    removeLineup,
    addChair,
    removeChair,
    assignChair,
  } = useBandMutations(bookingId);

  return (
    <>
      <BuilderSection id="band" title="Band" refCallback={refCallback}>
        <BandAtom
          lineups={booking.band.lineups}
          chairs={booking.band.chairs}
          members={booking.band.members}
          packages={booking.packages}
          sets={booking.sets}
          venue={booking.venue}
          instrumentVocabulary={instrumentVocabulary}
          lineupTemplates={lineupTemplates}
          lineupTemplatesLoading={lineupTemplatesLoading}
          onSetPackageLineup={(packageId, choice) => setPackageLineup.mutateAsync({ packageId, choice })}
          isSettingPackageLineup={setPackageLineup.isPending}
          onApplyLineup={(lineupTemplateId, packageIds) => applyLineup.mutate({ lineupTemplateId, packageIds })}
          isApplyingLineup={applyLineup.isPending}
          onRenamePart={(chairId, role) => updateChair.mutateAsync({ chairId, updates: { role } })}
          renamingChairId={updateChair.isPending ? (updateChair.variables?.chairId ?? null) : null}
          onOrderParts={(lineupId, orderedPartIds) => orderParts.mutateAsync({ lineupId, orderedPartIds })}
          orderingLineupId={orderParts.isPending ? (orderParts.variables?.lineupId ?? null) : null}
          onRemoveLineup={(lineupId) => removeLineup.mutate(lineupId)}
          removingLineupId={removeLineup.isPending ? (removeLineup.variables ?? null) : null}
          onAddChair={(role, lineupId) => addChair.mutate({ role, lineupId })}
          isAddingChair={addChair.isPending}
          onRemoveChair={(chairId) => removeChair.mutate(chairId)}
          onAssignChair={(chairId, contactId) => assignChair.mutate({ chairId, contactId })}
          assigningChairId={assignChair.isPending ? (assignChair.variables?.chairId ?? null) : null}
        />
      </BuilderSection>
    </>
  );
}
